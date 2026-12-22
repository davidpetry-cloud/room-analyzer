import { describe, expect, it } from 'vitest';
import { pairTimeline } from './signals';
import { simulateRecording, type SimRoom } from './simulate';
import { pairTiming } from './timing';
import type { Recording } from './types';

const FS = 48000;
const t = pairTimeline(FS, -10);
const room = (delayMs: number, seed: number): SimRoom => ({ delayMs, decayS: 1.2, seed });
const record = (left: SimRoom, right: SimRoom, driftPpm = 0, noise = 1e-3) =>
  simulateRecording(t, { left, right }, { noise, driftPpm, seed: 3 });
const timed = (r: Recording) => {
  const result = pairTiming(r, t);
  if (!result.ok) throw new Error(result.reason);
  return result;
};

describe('timing between two speakers', () => {
  it.each([[0, 9.9], [100, 9.9], [-200, 9.9], [100, 0.35], [100, -4.2]])('at %s ppm drift recovers %s ms', (ppm, ms) => {
    const result = timed(record(room(135, 1), room(135 + ms, 2), ppm));
    expect(Math.abs(result.offsetMs - ms)).toBeLessThan(0.05);
    expect(Math.abs(result.driftPpm - ppm)).toBeLessThan(5);
    expect(result.identical).toBe(false);
  });

  it.each([40, 400])('does not depend on a %s ms playback delay', (late) => {
    expect(Math.abs(timed(record(room(late, 1), room(late + 9.9, 2))).offsetMs - 9.9)).toBeLessThan(0.05);
  });
});
