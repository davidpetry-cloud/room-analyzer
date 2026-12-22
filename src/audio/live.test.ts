import { expect, it } from 'vitest';
import { bandLevels, LIVE_HZ } from './live';

it('puts a steady tone in the right band', () => {
  const size = 32768;
  for (const hz of [40, 1000, 8000]) {
    const bins = new Float32Array(size / 2).fill(-120);
    bins[Math.round((hz * size) / 48000)] = -20;
    const bands = bandLevels(bins, 48000);
    const loudest = bands.indexOf(Math.max(...bands));
    expect(Math.abs(Math.log2(LIVE_HZ[loudest] / hz))).toBeLessThanOrEqual(1 / 6 + 0.02);
    expect(bands[loudest]).toBeCloseTo(-20, 0);
  }
});
it('copes with silence', () => {
  expect(bandLevels(new Float32Array(16384).fill(-Infinity), 48000).every((v) => v === -120)).toBe(true);
});
