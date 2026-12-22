import { expect, it } from 'vitest';
import { peakGainDb } from './eq';

const cut = { hz: 120, gainDb: -6, q: 8 };

it.each([[110, -2.07], [120, -6], [130, -2.3]])('cuts 120 Hz by 6 dB: at %i Hz the gain is %f dB', (hz, db) => {
  expect(peakGainDb(cut, hz, 48000)).toBeCloseTo(db, 2);
});

it('leaves an octave away almost untouched', () => {
  expect(Math.abs(peakGainDb(cut, 60, 48000))).toBeLessThan(0.05);
  expect(Math.abs(peakGainDb(cut, 240, 48000))).toBeLessThan(0.05);
});
