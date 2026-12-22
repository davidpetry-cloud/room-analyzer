import { describe, expect, it } from 'vitest';
import { applyCalibration, parseCalibration } from './calibration';
import { GRID } from './curves';

const read = (text: string) => {
  const result = parseCalibration('mic.txt', text);
  if (!result.ok) throw new Error(result.reason);
  return result.calibration;
};

describe('calibration files', () => {
  it('reads tab, space, comma and semicolon files with comments', () => {
    const text = '* measured by the lab\r\n"Sens Factor =-1.2dB, SERNO: 1"\r\n20\t-1.5\r\n\r\n1000, 0.0\r\n20000; 2.5 0\r\n';
    expect(read(text)).toEqual({
      name: 'mic.txt',
      points: [{ hz: 20, db: -1.5 }, { hz: 1000, db: 0 }, { hz: 20000, db: 2.5 }],
    });
  });

  it('reads files that use decimal commas', () => {
    expect(read('20,5;-1,25\n1000\t0,5').points).toEqual([{ hz: 20.5, db: -1.25 }, { hz: 1000, db: 0.5 }]);
  });

  it('puts pitches in order', () => {
    expect(read('1000 1\n20 2').points.map((p) => p.hz)).toEqual([20, 1000]);
  });

  it.each(['', 'hello', '20 1', '20 -99\n1000 0'])('rejects %j', (text) => {
    expect(parseCalibration('mic.txt', text).ok).toBe(false);
  });

  it('subtracts the microphone response', () => {
    const flat: number[] = GRID.map(() => 0);
    const out = applyCalibration(flat, { name: 'x', points: [{ hz: 100, db: 0 }, { hz: 10000, db: 4 }] });
    const at = (hz: number) => out[Math.round(24 * Math.log2(hz / 20))];
    expect(at(20)).toBeCloseTo(0, 6);
    expect(at(1000)).toBeCloseTo(-2, 1);
    expect(at(19000)).toBeCloseTo(-4, 6);
  });
});
