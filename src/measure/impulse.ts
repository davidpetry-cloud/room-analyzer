import { combineSpectra, powerOfTwo } from './fft';
import { SWEEP } from './types';

/**
 * The room's response to a single click, worked out from a recorded sweep. Index 0 is the moment playback started.
 * Pitches the sweep never played are left out, because they would only add noise.
 */
export function deconvolve(recorded: ArrayLike<number>, played: ArrayLike<number>, sampleRate: number): Float64Array {
  const size = powerOfTwo(recorded.length + played.length);
  const lowest = (SWEEP.fromHz * size) / sampleRate;
  const highest = (SWEEP.toHz * size) / sampleRate;
  return combineSpectra(recorded, played, size, (rr, ri, pr, pi, bin, out) => {
    const power = pr * pr + pi * pi;
    if (bin < lowest || bin > highest || power === 0) {
      out[0] = 0;
      out[1] = 0;
      return;
    }
    out[0] = (rr * pr + ri * pi) / power;
    out[1] = (ri * pr - rr * pi) / power;
  });
}

/** Position of a local peak between samples, from a parabola through its neighbors. */
export function refinePeak(x: ArrayLike<number>, i: number): number {
  if (i <= 0 || i >= x.length - 1) return i;
  const before = Math.abs(x[i - 1]);
  const at = Math.abs(x[i]);
  const after = Math.abs(x[i + 1]);
  const bend = before - 2 * at + after;
  return bend === 0 ? i : i + (0.5 * (before - after)) / bend;
}

const WITHIN_10_DB = 10 ** (-10 / 20);

/** When the direct sound arrives, in samples. A louder echo can follow it, so this isn't simply the highest peak. */
export function firstArrival(impulse: ArrayLike<number>): number {
  let loudest = 0;
  for (let i = 0; i < impulse.length; i++) loudest = Math.max(loudest, Math.abs(impulse[i]));
  let i = 0;
  while (i < impulse.length - 1 && Math.abs(impulse[i]) < loudest * WITHIN_10_DB) i++;
  while (i < impulse.length - 1 && Math.abs(impulse[i + 1]) > Math.abs(impulse[i])) i++;
  return refinePeak(impulse, i);
}

const REACH = 16;
const WINDOW_COS = Float64Array.from({ length: 2 * REACH }, (_, k) => Math.cos((Math.PI * (k - REACH + 1)) / REACH));
const WINDOW_SIN = Float64Array.from({ length: 2 * REACH }, (_, k) => Math.sin((Math.PI * (k - REACH + 1)) / REACH));

/** Reads a signal between samples, using its 32 nearest neighbors. */
export function sampleAt(x: ArrayLike<number>, position: number): number {
  const whole = Math.floor(position);
  const part = position - whole;
  if (part < 1e-12) return x[whole] ?? 0;
  const s = Math.sin(Math.PI * part) / Math.PI;
  const wc = Math.cos((Math.PI * part) / REACH);
  const ws = Math.sin((Math.PI * part) / REACH);
  let sum = 0;
  for (let k = 0; k < 2 * REACH; k++) {
    const j = k - REACH + 1;
    const index = whole + j;
    if (index < 0 || index >= x.length) continue;
    const sinc = (j % 2 === 0 ? s : -s) / (part - j);
    sum += x[index] * sinc * (0.5 + 0.5 * (wc * WINDOW_COS[k] + ws * WINDOW_SIN[k]));
  }
  return sum;
}

/** Plays a signal back `ratio` times faster, without changing anything else. */
export function resample(x: ArrayLike<number>, ratio: number): Float64Array {
  return Float64Array.from({ length: Math.floor((x.length - 1) / ratio) + 1 }, (_, i) => sampleAt(x, i * ratio));
}
