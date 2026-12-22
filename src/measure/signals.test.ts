import { describe, expect, it } from 'vitest';
import { pairTimeline, seatTimeline, sweep } from './signals';
import { SWEEP } from './types';

const FS = 48000;
const loudest = (x: ArrayLike<number>) => Array.from(x).reduce((max, v) => Math.max(max, Math.abs(v)), 0);

describe('sweep', () => {
  const x = sweep(FS, SWEEP);

  it('starts and ends silent', () => {
    expect(Math.abs(x[0])).toBeLessThan(1e-3);
    expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
    expect(loudest(x)).toBeGreaterThan(0.99);
    expect(loudest(x)).toBeLessThanOrEqual(1);
  });

  it('reaches 632.5 Hz halfway', () => {
    const crossings: number[] = [];
    for (let i = FS * 3 - 480; i < FS * 3 + 480; i++) if (x[i - 1] < 0 && x[i] >= 0) crossings.push(i);
    const hz = ((crossings.length - 1) * FS) / (crossings.at(-1)! - crossings[0]);
    expect(Math.abs(hz / 632.5 - 1)).toBeLessThan(0.05);
  });
});

describe('timelines', () => {
  it('plays only on the chosen side', () => {
    expect(loudest(seatTimeline(FS, 'left', -40, 2).right)).toBe(0);
    expect(loudest(seatTimeline(FS, 'right', -40, 2).left)).toBe(0);
    const both = seatTimeline(FS, 'both', -40, 2);
    expect(both.left).toEqual(both.right);
    expect(loudest(both.left)).toBeGreaterThan(0);
  });

  it('never exceeds the chosen level', () => {
    for (const t of [seatTimeline(FS, 'both', -40, 2), pairTimeline(FS, -40)]) {
      expect(loudest(t.left)).toBeLessThanOrEqual(0.01);
      expect(loudest(t.right)).toBeLessThanOrEqual(0.01);
    }
  });

  it('leaves silence before a seat measurement and a tail after its sweep, between two markers', () => {
    const t = seatTimeline(FS, 'left', -40, 3);
    expect(t.marks).toEqual({ before: FS, sweep: FS * 2.5, after: FS * (2.5 + 6 + 4) });
    expect(loudest(t.left.subarray(0, FS))).toBe(0);
    expect(loudest(t.left.subarray(FS * 8.5, t.marks.after))).toBe(0);
    expect(t.left.subarray(t.marks.after, t.marks.after + FS / 2)).toEqual(t.left.subarray(FS, FS * 1.5));
    expect(t.left.length).toBe(FS * 13.5);
  });

  it('plays the reference side, then the other, with chirps before, between and after', () => {
    const { marks, left, right } = pairTimeline(FS, -40);
    expect(marks).toEqual({ chirp1: 24000, left: 24000 + 12000 + 96000, middle: 516000, right: 624000, chirp2: 1008000 });
    expect(loudest(right.subarray(0, marks.right))).toBe(0);
    expect(loudest(left.subarray(marks.right, marks.chirp2))).toBe(0);
    expect(left.length).toBe(1008000 + 12000 + 96000);
  });
});
