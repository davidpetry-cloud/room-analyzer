import { CHIRP, MARKER, SWEEP, type Output, type SweepShape } from './types';

/** Marks are sample positions where each sound starts. */
export type Timeline = { left: Float32Array; right: Float32Array; sampleRate: number; marks: Record<string, number> };

/** Rises by the same number of octaves every second. Peak level 1, with soft ends. */
export function sweep(sampleRate: number, { fromHz, toHz, seconds }: SweepShape): Float64Array {
  const rate = seconds / Math.log(toHz / fromHz);
  const fadeIn = Math.min(0.05, seconds / 10);
  const fadeOut = fadeIn / 5;
  const ramp = (share: number) => (share >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * share));
  return Float64Array.from({ length: Math.round(sampleRate * seconds) }, (_, i) => {
    const t = i / sampleRate;
    const fade = ramp(t / fadeIn) * ramp((seconds - t) / fadeOut);
    return fade * Math.sin(2 * Math.PI * fromHz * rate * (Math.exp(t / rate) - 1));
  });
}

type Part = { mark: string; side: Output; sound: Float64Array; gapS: number };

function build(sampleRate: number, levelDb: number, leadS: number, parts: Part[]): Timeline {
  const lead = Math.round(leadS * sampleRate);
  const length = parts.reduce((sum, p) => sum + p.sound.length + Math.round(p.gapS * sampleRate), lead);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const marks: Record<string, number> = {};
  const gain = 10 ** (levelDb / 20);
  let at = lead;
  for (const { mark, side, sound, gapS } of parts) {
    marks[mark] = at;
    const scaled = sound.map((v) => v * gain);
    if (side !== 'right') left.set(scaled, at);
    if (side !== 'left') right.set(scaled, at);
    at += sound.length + Math.round(gapS * sampleRate);
  }
  return { left, right, sampleRate, marks };
}

/** Sound can take this long to get through the computer, so each part leaves room for it. */
const LATENCY_S = 1;

/**
 * A second of silence to hear the room's own noise, then a sweep and time for the room to go quiet.
 * The markers on either side reveal a stutter during the sweep.
 */
export function seatTimeline(sampleRate: number, output: Output, levelDb: number, tailS: number): Timeline {
  const marker = sweep(sampleRate, MARKER);
  return build(sampleRate, levelDb, 1, [
    { mark: 'before', side: output, sound: marker, gapS: LATENCY_S },
    { mark: 'sweep', side: output, sound: sweep(sampleRate, SWEEP), gapS: tailS + LATENCY_S },
    { mark: 'after', side: output, sound: marker, gapS: 0.5 },
  ]);
}

/** One sweep per side, between three chirps from the left speaker that reveal clock drift and stutters. */
export function pairTimeline(sampleRate: number, levelDb: number): Timeline {
  const long = sweep(sampleRate, SWEEP);
  const chirp = sweep(sampleRate, CHIRP);
  return build(sampleRate, levelDb, 0.5, [
    { mark: 'chirp1', side: 'left', sound: chirp, gapS: 2 },
    { mark: 'left', side: 'left', sound: long, gapS: 2 },
    { mark: 'middle', side: 'left', sound: chirp, gapS: 2 },
    { mark: 'right', side: 'right', sound: long, gapS: 2 },
    { mark: 'chirp2', side: 'left', sound: chirp, gapS: 2 },
  ]);
}
