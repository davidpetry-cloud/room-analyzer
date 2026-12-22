import { describe, expect, it } from 'vitest';
import { BANDS } from '../acoustics/decay';
import { measuredDecay } from './decay';
import { seededNoise, simulatedImpulse } from './simulate';

const FS = 48000;
const room = (decayS: number, noise = 0) => {
  const hiss = seededNoise(9);
  return simulatedImpulse({ delayMs: 20, decayS, seed: 4 }, FS, Math.max(2, 1.5 * decayS)).map((v) => v + noise * hiss());
};

describe('measured decay', () => {
  it.each([0.4, 1.2, 2.5])('recovers a %s s decay', (seconds) => {
    const result = measuredDecay(room(seconds), 960, FS);
    for (const band of BANDS) {
      expect(result[band]?.method).toBe('T30');
      expect(Math.abs(result[band]!.seconds / seconds - 1)).toBeLessThan(band < 500 ? 0.2 : 0.1);
    }
  });

  it('falls back to T20 when the room is noisier', () => {
    const result = measuredDecay(room(1.2, 3.5e-4), 960, FS);
    expect(result[1000]?.method).toBe('T20');
    expect(Math.abs(result[1000]!.seconds / 1.2 - 1)).toBeLessThan(0.15);
  });

  it('gives no number when there is too little signal', () => {
    const result = measuredDecay(room(1.2, 1e-3), 960, FS);
    expect(result[1000]).toBeNull();
    expect(result[4000]).toBeNull();
  });

  it('gives no number for silence', () => {
    expect(measuredDecay(new Float64Array(FS), 0, FS)[1000]).toBeNull();
  });
});
