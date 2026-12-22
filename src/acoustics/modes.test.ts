import { describe, expect, it } from 'vitest';
import { modePressure, nullPositions, roomModes, speedOfSound } from './modes';

const room = { lengthM: 15, widthM: 10, heightM: 4 };

describe('speedOfSound', () => {
  it('matches the reference value at 20 °C', () => {
    expect(speedOfSound(20)).toBeCloseTo(343.21, 2);
  });
});

describe('roomModes', () => {
  const modes = roomModes(room, 343.2, 60.04);
  const find = (n: number[]) => modes.find((m) => m.n.join() === n.join())!;

  it('finds every mode up to the limit, lowest first', () => {
    expect(modes).toHaveLength(30);
    expect(modes.map((m) => m.hz)).toEqual(modes.map((m) => m.hz).sort((a, b) => a - b));
  });

  it('puts the height mode at 42.9 Hz', () => {
    expect(find([0, 0, 1]).hz).toBeCloseTo(42.9, 1);
    expect(find([0, 0, 1]).kind).toBe('axial');
  });

  it('stacks length mode 3 and width mode 2', () => {
    expect(find([3, 0, 0]).hz).toBeCloseTo(34.32, 2);
    expect(find([0, 2, 0]).hz).toBeCloseTo(34.32, 2);
  });

  it('labels tangential and oblique modes', () => {
    expect(find([1, 1, 0]).kind).toBe('tangential');
    expect(find([1, 1, 1]).kind).toBe('oblique');
  });

  it('makes the height mode 10.2 dB quieter at standing ear height than at the floor', () => {
    const p = modePressure(find([0, 0, 1]), room, { x: 5, y: 5, z: 1.6 });
    expect(20 * Math.log10(p)).toBeCloseTo(-10.2, 1);
    expect(modePressure(find([0, 0, 1]), room, { x: 5, y: 5, z: 0 })).toBe(1);
  });
});

describe('nullPositions', () => {
  it('lists where a mode is quietest', () => {
    expect(nullPositions(15, 3)).toEqual([2.5, 7.5, 12.5]);
    expect(nullPositions(4, 1)).toEqual([2]);
  });
});
