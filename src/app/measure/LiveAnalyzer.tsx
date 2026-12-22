import { useEffect, useRef, useState } from 'react';
import { LIVE_HZ, startLive } from '../../audio/live';
import type { Microphone } from '../../audio/microphone';
import { pitchTicks } from '../chart';
import { SelectField } from '../fields';
import { DataTable, LineChart } from './LineChart';

const SMOOTHING = { Fast: 0.2, Medium: 1, Slow: 3 } as const;
const WORDS_EVERY_MS = 2000;
const pitch = (hz: number) => `${hz.toFixed(0)} Hz`;

export function LiveAnalyzer({ mic, busy }: { mic: Microphone | null; busy: boolean }) {
  const [on, setOn] = useState(false);
  const [smoothing, setSmoothing] = useState<keyof typeof SMOOTHING>('Medium');
  const [levels, setLevels] = useState<number[] | null>(null);
  /** A slower copy for the words and the table, so they can be read. */
  const [settled, setSettled] = useState<number[] | null>(null);
  const settledAt = useRef(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (busy || !mic) setOn(false);
  }, [busy, mic]);

  useEffect(() => {
    if (!on || !mic) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    settledAt.current = 0;
    try {
      return startLive(mic, { smoothingS: SMOOTHING[smoothing], everyMs: calm ? 500 : 100 }, (now) => {
        setLevels(now);
        if (Date.now() - settledAt.current < WORDS_EVERY_MS) return;
        settledAt.current = Date.now();
        setSettled(now);
      });
    } catch {
      setOn(false);
      setFailed(true);
    }
  }, [on, mic, smoothing]);

  const loudest = settled && settled.indexOf(Math.max(...settled));
  return (
    <>
      <h2 id="live-title">Live view</h2>
      <p>This shows the room and the music together, so it can’t tell you what to EQ. Use it to spot feedback or hum, and measure seats for advice.</p>
      <div className="row live-controls">
        <button type="button" disabled={!mic || busy} onClick={() => { setFailed(false); setLevels(null); setSettled(null); setOn(!on); }}>
          {on ? 'Stop live view' : 'Start live view'}
        </button>
        <SelectField label="Smoothing" value={smoothing} onChange={(v) => setSmoothing(v as keyof typeof SMOOTHING)}>
          {Object.keys(SMOOTHING).map((name) => <option key={name}>{name}</option>)}
        </SelectField>
      </div>
      {!mic && <p className="field-hint">Turn on the microphone first.</p>}
      {failed && <p role="alert">This browser couldn’t start the live view with this microphone. Try another microphone.</p>}
      {on && levels && settled && (
        <LineChart
          title="What the microphone hears now"
          summary={`The loudest pitch is around ${pitch(LIVE_HZ[loudest!])}. This line updates every 2 seconds.`}
          picture="Live level from 20 Hz to 20 kHz."
          x={{ from: LIVE_HZ[0], to: LIVE_HZ.at(-1)!, log: true, unit: 'Hz', ticks: pitchTicks }}
          y={{ from: -120, to: 0, unit: 'dB', ticks: [0, -30, -60, -90, -120].map((at) => ({ at, text: String(at) })) }}
          series={[{ points: LIVE_HZ.map((x, i) => ({ x, y: levels[i] })), className: 'curve' }]}
          tip={(hz, db) => [`${db.toFixed(0)} dB`, pitch(hz)]}
          table={<DataTable head={['Pitch', 'Level']} rows={LIVE_HZ.map((hz, i) => [pitch(hz), `${settled[i].toFixed(0)} dB`])} />}
        />
      )}
    </>
  );
}
