import { CHIRP, SWEEP, type Output, type SweepShape } from './types';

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

type Part = { mark: string; side: Output; sound: Float64Array };

function build(sampleRate: number, levelDb: number, leadS: number, gapS: number, parts: Part[]): Timeline {
  const lead = Math.round(leadS * sampleRate);
  const gap = Math.round(gapS * sampleRate);
  const length = parts.reduce((sum, p) => sum + p.sound.length + gap, lead);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const marks: Record<string, number> = {};
  const gain = 10 ** (levelDb / 20);
  let at = lead;
  for (const { mark, side, sound } of parts) {
    marks[mark] = at;
    const scaled = sound.map((v) => v * gain);
    if (side !== 'right') left.set(scaled, at);
    if (side !== 'left') right.set(scaled, at);
    at += sound.length + gap;
  }
  return { left, right, sampleRate, marks };
}

/** A second of silence to hear the room's own noise, a sweep, then time for the room to go quiet. */
export function seatTimeline(sampleRate: number, output: Output, levelDb: number, tailS: number): Timeline {
  return build(sampleRate, levelDb, 1, tailS, [{ mark: 'sweep', side: output, sound: sweep(sampleRate, SWEEP) }]);
}

/** One sweep per side, between two chirps from the left speaker that reveal clock drift. */
export function pairTimeline(sampleRate: number, levelDb: number): Timeline {
  const long = sweep(sampleRate, SWEEP);
  const chirp = sweep(sampleRate, CHIRP);
  return build(sampleRate, levelDb, 0.5, 2, [
    { mark: 'chirp1', side: 'left', sound: chirp },
    { mark: 'left', side: 'left', sound: long },
    { mark: 'right', side: 'right', sound: long },
    { mark: 'chirp2', side: 'left', sound: chirp },
  ]);
}
