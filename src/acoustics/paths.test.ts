import { expect, it } from 'vitest';
import { combNulls, delayMs, firstReflections, wallCancellationHz } from './paths';

const room = { lengthM: 15, widthM: 10, heightM: 4 };

it('takes 2.914 ms to travel one meter at 20 °C', () => {
  expect(delayMs(0, 1, 343.2146)).toBeCloseTo(2.914, 3);
});

it('finds the first cancellations for a 1 ms offset', () => {
  expect(combNulls(1, 3)).toEqual([500, 1500, 2500]);
});

it('finds the cancellation caused by a wall 1 m behind a speaker', () => {
  expect(wallCancellationHz(1, 343.2)).toBeCloseTo(85.8, 1);
});

it('times and levels the first reflection from each surface', () => {
  const reflections = firstReflections(room, 343.2, { x: 3, y: 1.5, z: 2.5 }, { x: 9.5, y: 5, z: 1.6 });
  expect(reflections).toHaveLength(6);
  const back = reflections.find((r) => r.surface === 'backWall')!;
  expect(back.extraMs).toBeCloseTo(30.4, 1);
  expect(back.relativeDb).toBeCloseTo(-7.6, 1);
});
