import { expect, it, vi } from 'vitest';
import { curveToTones, playCurve } from './sonify';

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

it.each([0, 0.02, 0.06, 0.09, 1, 5.03])('stays quiet when stopped after %s s', (seconds) => {
  const set: number[] = [];
  // Like Firefox, this fake never updates `value` while automation runs.
  const gain = {
    value: 1,
    setValueAtTime: (v: number) => void set.push(v),
    linearRampToValueAtTime: (v: number) => void set.push(v),
    cancelScheduledValues: () => {},
  };
  const context = {
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain, connect: () => {} }),
    createOscillator: () => ({ frequency: { linearRampToValueAtTime: () => {} }, connect: (x: unknown) => x, start: () => {}, stop: () => {} }),
  };
  vi.stubGlobal('AudioContext', function () { return context; });
  const stop = playCurve(points, 5, () => {});
  expect(gain.value).toBe(0);
  context.currentTime = seconds;
  stop();
  expect(Math.max(...set)).toBeLessThanOrEqual(0.1);
  expect(set.at(-1)).toBe(0);
  vi.unstubAllGlobals();
});
