import type { Band } from '../acoustics/types';
import { applyCalibration, type Calibration } from './calibration';
import { levels, phase, waterfall, type Waterfall } from './curves';
import { measuredDecay, type MeasuredDecay } from './decay';
import { clearness, sweepWasHeard } from './heard';
import { deconvolve, firstArrival } from './impulse';
import { checkQuality, type QualityIssue } from './quality';
import { sweep, type Timeline } from './signals';
import { steady } from './steady';
import { pairTiming, type PairTiming } from './timing';
import { SWEEP, type Output, type Recording } from './types';

export type Source = 'measured' | 'simulated';
export type Label = { id: string; name: string; source: Source };

export const IMPULSE_POINTS = 400;
export const IMPULSE_STEP_MS = 0.5;
export const IMPULSE_LEAD_MS = 5;

export type SeatResult = Label & {
  /** Meters from the upstage wall and the house left wall, when the user gave them. */
  position?: { x: number; y: number };
  output: Output;
  calibrated: boolean;
  /** The computer was changing the microphone's sound, for example with noise suppression. */
  processed: boolean;
  signalToNoiseDb: number;
  /** On GRID, with the middle value at 0 dB. */
  levelDb: number[];
  /** On GRID: how far each pitch stood above noise, talking and hum. */
  clearDb: number[];
  phaseDeg: (number | null)[];
  /** 200 ms from just before the direct sound: the strongest value in each half millisecond. */
  impulse: number[];
  waterfall: Waterfall;
  decay: Record<Band, MeasuredDecay>;
};
export type PairResult = Label & { timing: Extract<PairTiming, { ok: true }> };
export type FailureReason = QualityIssue | Extract<PairTiming, { ok: false }>['reason'];
export type Failure = { ok: false; reason: FailureReason };

const round = (v: number) => Math.round(v * 100) / 100 + 0;

function impulsePicture(impulse: Float64Array, arrival: number, sampleRate: number): number[] {
  const from = arrival - (IMPULSE_LEAD_MS / 1000) * sampleRate;
  const step = (IMPULSE_STEP_MS / 1000) * sampleRate;
  const picture = Array.from({ length: IMPULSE_POINTS }, (_, k) => {
    let strongest = 0;
    for (let i = Math.max(0, Math.round(from + k * step)); i < Math.min(impulse.length, Math.round(from + (k + 1) * step)); i++) {
      if (Math.abs(impulse[i]) > Math.abs(strongest)) strongest = impulse[i];
    }
    return strongest;
  });
  const largest = Math.max(...picture.map(Math.abs)) || 1;
  return picture.map((v) => round(v / largest));
}

export function analyzeSeat(
  recording: Recording,
  timeline: Timeline,
  { calibration, ...label }: Label & { output: Output; processed: boolean; calibration?: Calibration | undefined },
): { ok: true; seat: SeatResult } | Failure {
  const quality = checkQuality(recording, timeline, ['sweep']);
  if (!quality.ok && quality.reason !== 'noisy') return quality;

  const { samples, sampleRate } = recording;
  const played = sweep(sampleRate, SWEEP);
  const heard = samples.subarray(timeline.marks.sweep, timeline.marks.after);
  const lined = deconvolve(heard, played, sampleRate);
  const kept = heard.length - played.length;
  const clearDb = clearness(lined, kept, played.length, sampleRate);
  // Checked before noise, because going louder is bad advice when nothing was heard.
  if (!sweepWasHeard(clearDb)) return { ok: false, reason: 'unheard' };
  if (!quality.ok) return quality;
  if (!steady(recording, timeline)) return { ok: false, reason: 'drift' };
  const impulse = lined.slice(0, kept);
  const arrival = firstArrival(impulse);
  const raw = levels(impulse, sampleRate);
  const fall = waterfall(impulse, arrival, sampleRate);
  const decay = measuredDecay(impulse, arrival, sampleRate);
  return {
    ok: true,
    seat: {
      ...label,
      calibrated: calibration !== undefined,
      signalToNoiseDb: round(quality.signalToNoiseDb),
      levelDb: (calibration ? applyCalibration(raw, calibration) : raw).map(round),
      clearDb: clearDb.map(round),
      phaseDeg: phase(impulse, arrival, sampleRate, raw).map((v) => (v === null ? null : round(v))),
      impulse: impulsePicture(impulse, arrival, sampleRate),
      waterfall: { ...fall, db: fall.db.map((slice) => slice.map(round)) },
      decay: Object.fromEntries(
        Object.entries(decay).map(([band, d]) => [band, d && { ...d, seconds: round(d.seconds) }]),
      ) as Record<Band, MeasuredDecay>,
    },
  };
}

export function analyzePair(recording: Recording, timeline: Timeline, label: Label): { ok: true; pair: PairResult } | Failure {
  const quality = checkQuality(recording, timeline, ['left', 'right']);
  if (!quality.ok && quality.reason !== 'noisy') return quality;
  const timing = pairTiming(recording, timeline);
  if (!quality.ok) return !timing.ok && timing.reason === 'noChirp' ? timing : quality;
  if (!timing.ok) return timing;
  return {
    ok: true,
    pair: { ...label, timing: { ...timing, offsetMs: round(timing.offsetMs), driftPpm: round(timing.driftPpm) } },
  };
}
