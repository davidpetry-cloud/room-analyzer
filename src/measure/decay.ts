import { mapBands } from '../acoustics/decay';
import type { Band } from '../acoustics/types';
import { fft, powerOfTwo } from './fft';

/** Null means there wasn't enough signal above the noise to say. */
export type MeasuredDecay = { seconds: number; method: 'T30' | 'T20' } | null;

const BLOCK_S = 0.02;
/** Range needed above the noise, from the design. T30 fits -5 to -35 dB and T20 fits -5 to -25 dB. */
const T30_RANGE_DB = 45;
const T20_RANGE_DB = 35;

/** Keeps one octave, with soft edges that meet the neighboring bands. */
function octaveBand(spectrumRe: Float64Array, spectrumIm: Float64Array, sampleRate: number, centerHz: number, length: number): Float64Array {
  const size = spectrumRe.length;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let k = 1; k < size; k++) {
    const hz = (Math.min(k, size - k) * sampleRate) / size;
    const octaves = Math.abs(Math.log2(hz / centerHz));
    if (octaves >= 0.6) continue;
    const gain = octaves <= 0.4 ? 1 : Math.cos((Math.PI / 2) * ((octaves - 0.4) / 0.2));
    re[k] = spectrumRe[k] * gain;
    im[k] = spectrumIm[k] * gain;
  }
  fft(re, im, true);
  return re.subarray(0, length);
}

function decayOf(x: Float64Array, sampleRate: number): MeasuredDecay {
  const block = Math.round(BLOCK_S * sampleRate);
  const blocks: number[] = [];
  for (let from = 0; from + block <= x.length; from += block) {
    let energy = 0;
    for (let i = from; i < from + block; i++) energy += x[i] ** 2;
    blocks.push(energy / block);
  }
  const last = blocks.slice(Math.floor(blocks.length * 0.85));
  const noise = last.reduce((sum, v) => sum + v, 0) / last.length;
  const peak = Math.max(...blocks);
  if (!(peak > 0)) return null;
  const range = 10 * Math.log10(peak / Math.max(noise, 1e-30));
  if (range < T20_RANGE_DB) return null;

  // Stop where the decay sinks into the noise, then add up the energy that was still to come at each moment.
  const peakAt = blocks.indexOf(peak);
  const buried = blocks.findIndex((v, i) => i > peakAt && v < 2 * noise);
  const end = (buried < 0 ? blocks.length : buried) * block;
  const left = new Float64Array(end);
  for (let i = end - 1, sum = 0; i >= 0; i--) {
    sum += x[i] ** 2 - noise;
    left[i] = sum;
  }

  const lowest = range >= T30_RANGE_DB ? -35 : -25;
  let n = 0, st = 0, sd = 0, stt = 0, std = 0;
  for (let i = 0; i < end; i += 16) {
    const db = 10 * Math.log10(left[i] / left[0]);
    if (Number.isNaN(db) || db < lowest) break;
    if (db > -5) continue;
    const t = i / sampleRate;
    n++;
    st += t;
    sd += db;
    stt += t * t;
    std += t * db;
  }
  const slope = (n * std - st * sd) / (n * stt - st * st);
  if (n < 3 || !(slope < 0)) return null;
  return { seconds: -60 / slope, method: lowest === -35 ? 'T30' : 'T20' };
}

/** Time to fall by 60 dB in each octave band, from the moment the direct sound arrives. */
export function measuredDecay(impulse: Float64Array, arrival: number, sampleRate: number): Record<Band, MeasuredDecay> {
  const x = impulse.subarray(Math.max(0, Math.floor(arrival)));
  const size = powerOfTwo(2 * x.length);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(x);
  fft(re, im);
  const result = {} as Record<Band, MeasuredDecay>;
  mapBands((band) => {
    result[band] = decayOf(octaveBand(re, im, sampleRate, band, x.length), sampleRate);
    return 0;
  });
  return result;
}
