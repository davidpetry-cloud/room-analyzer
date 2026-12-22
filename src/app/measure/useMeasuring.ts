import { useEffect, useRef, useState } from 'react';
import { decayTimes } from '../../acoustics/decay';
import type { Venue } from '../../acoustics/types';
import type { Measurements } from '../../advice/measured';
import { analyzePairInWorker, analyzeSeatInWorker, sampleInWorker } from '../../audio/analysis';
import { listMicrophones, openMicrophone, type Microphone } from '../../audio/microphone';
import { playAndRecord, playCheck, type RunResult } from '../../audio/session';
import { parseCalibration, type Calibration } from '../../measure/calibration';
import { pairTimeline, seatTimeline, type Timeline } from '../../measure/signals';
import { LEVELS_DBFS, type Output, type Side } from '../../measure/types';
import type { Failure } from '../../measure/analyze';
import { MESSAGES } from './messages';

export type Message = { kind: 'info' | 'error'; text: string };
export type Running = { what: string; share: number; working: boolean };
export type Update = (change: (m: Measurements) => Measurements) => void;

const LARGEST_FILE = 1_000_000;

/** Replaces the item with the same id, or adds it. */
const put = <T extends { id: string }>(list: T[], item: T): T[] =>
  list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item];

/** Real and simulated results are never averaged together. */
const realOnly = (m: Measurements): Measurements => ({
  seats: m.seats.filter((s) => s.source === 'measured'),
  pairs: m.pairs.filter((p) => p.source === 'measured'),
});

export function useMeasuring(venue: Venue, onChange: Update, onSample: (sample: Measurements) => void) {
  const [mic, setMic] = useState<Microphone | null>(null);
  /** The microphone being opened in place of the current one. */
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const request = useRef(0);
  const [microphones, setMicrophones] = useState<{ id: string; label: string }[]>([]);
  const [level, setLevel] = useState(0);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const open = useRef<Microphone | null>(null);
  /** Stops the current run. Also marks it as canceled, so a late result is dropped. */
  const cancel = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel.current?.();
    window.addEventListener('keydown', onKey);
    return () => {
      alive.current = false;
      window.removeEventListener('keydown', onKey);
      cancel.current?.();
      open.current?.stop();
      open.current = null;
    };
  }, []);

  const fail = (text: string) => setMessage({ kind: 'error', text });

  const turnOff = () => {
    request.current++;
    open.current?.stop();
    open.current = null;
    setMic(null);
    setSwitchingTo(null);
  };
  /** Returns false when this microphone couldn't be opened. */
  const turnOn = async (id?: string): Promise<boolean> => {
    open.current?.stop();
    open.current = null;
    // The old one stays listed while the new one opens, so the list keeps its place and focus.
    setSwitchingTo(id ?? null);
    setMessage(null);
    const asked = ++request.current;
    const result = await openMicrophone(id);
    // Permission can be given after the person has moved on. Never leave a microphone on that nobody can see.
    if (!alive.current || asked !== request.current) {
      if (result.ok) result.mic.stop();
      return true;
    }
    if (!result.ok) {
      turnOff();
      fail(MESSAGES[result.reason]);
      return false;
    }
    open.current = result.mic;
    setMic(result.mic);
    setSwitchingTo(null);
    result.mic.stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (open.current !== result.mic) return;
      open.current = null;
      setMic(null);
      if (!cancel.current) fail('The microphone was disconnected. Plug it back in, then turn it on again.');
    });
    const list = await listMicrophones().catch(() => []);
    if (alive.current) setMicrophones(list);
    return true;
  };

  const loadCalibration = async (file: File) => {
    const read = file.size > LARGEST_FILE
      ? ({ ok: false, reason: 'It is too large to be a calibration file.' } as const)
      : parseCalibration(file.name, await file.text().catch(() => ''));
    if (!read.ok) return fail(`${file.name} can’t be used. ${read.reason}`);
    setCalibration(read.calibration);
    setMessage({ kind: 'info', text: `${file.name} is loaded. It applies to seats you measure from now on.` });
  };

  async function run<T>(
    what: string,
    build: (sampleRate: number) => Timeline,
    stereo: boolean,
    analyze: (r: Extract<RunResult, { ok: true }>) => Promise<({ ok: true } & T) | Failure>,
    save: (result: T) => void,
    done: string,
  ): Promise<boolean> {
    if (!mic || switchingTo !== null || cancel.current) return false;
    let canceled = false;
    setMessage(null);
    setRunning({ what, share: 0, working: false });
    const playing = playAndRecord(mic, build, (share) => !canceled && setRunning((r) => r && { ...r, share }), stereo);
    const stopped = new Promise<{ ok: false; reason: 'stopped' }>((resolve) => {
      cancel.current = () => {
        canceled = true;
        playing.stop();
        resolve({ ok: false, reason: 'stopped' });
      };
    });
    const work = async () => {
      const recorded = await playing.result;
      if (!recorded.ok || canceled) return recorded.ok ? stopped : recorded;
      setRunning({ what, share: 1, working: true });
      return analyze(recorded);
    };
    const result = await Promise.race([work(), stopped]).catch(() => ({ ok: false, reason: 'lost' }) as const);
    cancel.current = null;
    if (!alive.current) return false;
    setRunning(null);
    if (result.ok) {
      save(result);
      setMessage({ kind: 'info', text: done });
    } else {
      setMessage({ kind: result.reason === 'stopped' ? 'info' : 'error', text: MESSAGES[result.reason] });
    }
    return result.ok;
  }

  const measureSeat = ({ position, ...seat }: { id: string; name: string; output: Output; position?: { x: number; y: number } }) => {
    // Long enough for the room to go quiet, going by the prediction.
    const tailS = Math.min(6, Math.max(2, 1.5 * Math.max(...Object.values(decayTimes(venue)))));
    return run(
      `Measuring ${seat.name}`,
      (sampleRate) => seatTimeline(sampleRate, seat.output, LEVELS_DBFS[level], tailS),
      false,
      ({ recording, timeline }) =>
        analyzeSeatInWorker(recording, timeline, { ...seat, source: 'measured', processed: Object.values(mic!.processing).includes('on'), ...(calibration ? { calibration } : {}) }),
      ({ seat: result }) =>
        onChange((m) => {
          const real = realOnly(m);
          // Repeating a seat keeps where it is, including a change made while it was measured.
          const place = real.seats.find((s) => s.id === seat.id)?.position ?? position;
          return { ...real, seats: put(real.seats, place ? { ...result, position: place } : result) };
        }),
      `${seat.name} is measured.`,
    );
  };
  const measurePair = (seat: { id: string; name: string }) =>
    run(
      `Comparing left and right at ${seat.name}`,
      (sampleRate) => pairTimeline(sampleRate, LEVELS_DBFS[level]),
      true,
      ({ recording, timeline }) => analyzePairInWorker(recording, timeline, { ...seat, source: 'measured' }),
      ({ pair }) => onChange((m) => ({ ...realOnly(m), pairs: put(realOnly(m).pairs, pair) })),
      `Timing at ${seat.name} is measured.`,
    );

  const loadSample = async () => {
    if (cancel.current) return;
    let canceled = false;
    cancel.current = () => {
      canceled = true;
      cancel.current = null;
      if (!alive.current) return;
      setRunning(null);
      setMessage({ kind: 'info', text: 'Stopped. Nothing was changed.' });
    };
    setMessage(null);
    setRunning({ what: 'Preparing sample measurements', share: 1, working: true });
    const sample = await sampleInWorker().catch(() => null);
    if (canceled) return;
    cancel.current = null;
    setRunning(null);
    if (sample) onSample(sample);
    else fail('The sample measurements couldn’t be prepared. Reload the page, then try again.');
  };

  const [checking, setChecking] = useState(false);
  const playSide = async (side: Side) => {
    if (cancel.current || checking) return;
    setChecking(true);
    await playCheck(side, LEVELS_DBFS[level]).catch(() => fail('This browser couldn’t play the test sound. Check that your speakers are connected.'));
    if (alive.current) setChecking(false);
  };

  return {
    checking, playSide, loadSample, clearMessage: () => setMessage(null),
    /** Null while switching, because nothing can be recorded then. */
    mic: switchingTo === null ? mic : null,
    shownMic: mic, switchingTo, microphones, level, calibration, running, message,
    setLevel, turnOn, turnOff, loadCalibration, clearCalibration: () => setCalibration(null), measureSeat, measurePair,
    stop: () => cancel.current?.(),
  };
}
export type Measuring = ReturnType<typeof useMeasuring>;
