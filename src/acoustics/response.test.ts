import { expect, it } from 'vitest';
import { lowResponse } from './response';

const room = { lengthM: 15, widthM: 10, heightM: 4 };
const a = { x: 2, y: 3.5, z: 0.3 };
const b = { x: 9.5, y: 5, z: 1.6 };

it('is the same when speaker and listener swap places', () => {
  const there = lowResponse(room, 343.2, 1.2, a, b, 89);
  const back = lowResponse(room, 343.2, 1.2, b, a, 89);
  there.forEach((p, i) => expect(p.db).toBeCloseTo(back[i]!.db, 6));
});

it('is centered so its average power is 0 dB', () => {
  const points = lowResponse(room, 343.2, 1.2, a, b, 89);
  expect(points[0]!.hz).toBe(20);
  expect(points.at(-1)!.hz).toBe(89);
  const power = points.reduce((sum, p) => sum + 10 ** (p.db / 10), 0) / points.length;
  expect(power).toBeCloseTo(1, 6);
});

it('peaks at a well separated standing wave', () => {
  const corner = { x: 0, y: 0, z: 0 };
  const points = lowResponse({ lengthM: 4, widthM: 3.1, heightM: 2.4 }, 343.2, 1.2, corner, corner, 80);
  const peaks = points.filter((p, i) => i > 0 && i < points.length - 1 && p.db > points[i - 1]!.db && p.db > points[i + 1]!.db);
  expect(peaks.some((p) => Math.abs(p.hz - 42.9) <= 0.5)).toBe(true);
});
