import { describe, expect, it } from 'vitest';
import { convolve, fft } from './fft';
import { deconvolve, firstArrival, resample } from './impulse';
import { seatTimeline, sweep } from './signals';
import { seededNoise, simulateRecording, type SimRoom } from './simulate';
import { SWEEP } from './types';

const FS = 48000;
const bare: SimRoom = { delayMs: 20, decayS: 0, seed: 1 };

function arrivalS(room: SimRoom, noise: number) {
  const t = seatTimeline(FS, 'left', -10, 2);
  const { samples } = simulateRecording(t, { left: room, right: room }, { noise, driftPpm: 0, seed: 5 });
  return firstArrival(deconvolve(samples.subarray(t.marks.sweep), sweep(FS, SWEEP), FS)) / FS;
}

describe('fft', () => {
  it('inverts itself', () => {
    const noise = seededNoise(3);
    const x = Float64Array.from({ length: 1024 }, noise);
    const re = x.slice();
    const im = new Float64Array(1024);
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 1024; i++) {
      expect(Math.abs(re[i] - x[i])).toBeLessThan(1e-9);
      expect(Math.abs(im[i])).toBeLessThan(1e-9);
    }
  });

  it('puts a cosine in the right bin', () => {
    const re = Float64Array.from({ length: 64 }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / 64));
    fft(re, new Float64Array(64));
    expect(re[5]).toBeCloseTo(32, 9);
    expect(re[6]).toBeCloseTo(0, 9);
  });
});

describe('convolve', () => {
  it('matches adding up every combination, across block edges', () => {
    const noise = seededNoise(4);
    const sound = Float64Array.from({ length: 500 }, noise);
    const response = Float64Array.from({ length: 37 }, noise);
    const slow = new Float64Array(537);
    sound.forEach((a, i) => response.forEach((b, j) => (slow[i + j] += a * b)));
    const result = convolve(sound, response);
    expect(result).toHaveLength(537);
    result.forEach((v, i) => expect(Math.abs(v - slow[i])).toBeLessThan(1e-9));
  });
});

describe('impulse response', () => {
  it('recovers a pure delay', () => {
    expect(Math.abs(arrivalS(bare, 0) - 0.02)).toBeLessThan(0.00002);
  });

  it('finds the direct sound before a louder echo', () => {
    expect(Math.abs(arrivalS({ ...bare, echo: { ms: 8, gainDb: 3 } }, 3e-3) - 0.02)).toBeLessThan(0.00005);
  });

  it('undoes a small speed change', () => {
    const tone = Float64Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 1000 * i) / FS));
    const back = resample(resample(tone, 1.0001), 1 / 1.0001);
    let worst = 0;
    for (let i = 100; i < 47000; i++) worst = Math.max(worst, Math.abs(back[i] - tone[i]));
    expect(worst).toBeLessThan(1e-3);
  });
});
