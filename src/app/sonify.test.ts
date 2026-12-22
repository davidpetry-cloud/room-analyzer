import { expect, it } from 'vitest';
import { curveToTones } from './sonify';

const points = [{ hz: 20, db: -20 }, { hz: 50, db: 10 }, { hz: 80, db: -5 }];

it('turns level into pitch, from 220 to 880 Hz', () => {
  const tones = curveToTones(points, 5);
  expect(tones.map((t) => Math.round(t.pitchHz))).toEqual([220, 880, 440]);
  expect(tones[0]!.t).toBe(0);
  expect(tones.at(-1)!.t).toBe(5);
});

it('holds one pitch for a flat curve', () => {
  expect(curveToTones([{ hz: 20, db: 0 }, { hz: 30, db: 0 }], 1).map((t) => t.pitchHz)).toEqual([440, 440]);
});

it('copes with a single point and none', () => {
  expect(curveToTones([{ hz: 20, db: 0 }], 1)).toEqual([{ t: 0, pitchHz: 440 }]);
  expect(curveToTones([], 1)).toEqual([]);
});
