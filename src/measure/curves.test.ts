import { describe, expect, it } from 'vitest';
import { averageLevels, GRID, levels, phase, waterfall } from './curves';
import { simulatedImpulse } from './simulate';

const FS = 48000;
const nearest = (list: readonly number[], hz: number) =>
  list.reduce((best, v, i) => (Math.abs(Math.log(v / hz)) < Math.abs(Math.log(list[best] / hz)) ? i : best), 0);

/** RBJ peaking filter, applied sample by sample. */
function peaking(x: Float64Array, hz: number, gainDb: number, q: number): Float64Array {
  const a = 10 ** (gainDb / 40);
  const w = (2 * Math.PI * hz) / FS;
  const alpha = Math.sin(w) / (2 * q);
  const mid = -2 * Math.cos(w);
  const a0 = 1 + alpha / a;
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    y[i] =
      ((1 + alpha * a) * x[i] + mid * (x[i - 1] ?? 0) + (1 - alpha * a) * (x[i - 2] ?? 0) -
        mid * (y[i - 1] ?? 0) - (1 - alpha / a) * (y[i - 2] ?? 0)) / a0;
  }
  return y;
}
const click = simulatedImpulse({ delayMs: 20, decayS: 0, seed: 1 }, FS, 1.5);

describe('levels', () => {
  it('uses 240 points from 20 Hz to just under 20 kHz', () => {
    expect(GRID).toHaveLength(240);
    expect(GRID[0]).toBe(20);
    expect(GRID[239]).toBeLessThan(20000);
  });

  it('shows a known peak and dip', () => {
    const db = levels(peaking(peaking(click, 120, 6, 8), 2000, -8, 4), FS);
    const at = (hz: number) => db[nearest(GRID, hz)];
    expect(Math.abs(at(120) - 6)).toBeLessThan(0.5);
    expect(Math.abs(at(110) - 2.07)).toBeLessThan(0.5);
    expect(Math.abs(at(2000) + 8)).toBeLessThan(1.2);
    expect(Math.abs(at(500))).toBeLessThan(0.3);
  });

  it('averages seats by power', () => {
    const [first] = averageLevels([Array(240).fill(0), Array(240).fill(10)]);
    expect(first).toBeCloseTo(10 * Math.log10(5.5), 6);
  });
});

describe('phase', () => {
  it('reads flat phase after removing travel time', () => {
    const result = phase(click, 960, FS, levels(click, FS));
    GRID.forEach((hz, i) => {
      if (hz >= 50 && hz <= 10000) expect(Math.abs(result[i]!)).toBeLessThan(5);
    });
  });

  it('shows an inverted speaker as half a turn', () => {
    const inverted = click.map((v) => -v);
    expect(Math.abs(phase(inverted, 960, FS, levels(inverted, FS))[nearest(GRID, 1000)]!)).toBeGreaterThan(175);
  });

  it('hides phase where there is too little signal', () => {
    const db = levels(click, FS).map((v, i) => (GRID[i] < 100 ? v - 21 : v));
    const result = phase(click, 960, FS, db);
    expect(result[nearest(GRID, 60)]).toBeNull();
    expect(result[nearest(GRID, 1000)]).not.toBeNull();
  });
});

describe('waterfall', () => {
  it('shows a boom ringing on', () => {
    const room = { delayMs: 20, decayS: 0.4, modes: [{ hz: 42.9, gainDb: 12, decayS: 2 }], seed: 2 };
    const { hz, db, stepMs } = waterfall(simulatedImpulse(room, FS, 3), 960, FS);
    expect(stepMs).toBe(50);
    expect(db).toHaveLength(16);
    expect(hz).toHaveLength(60);
    const boom = nearest(hz, 42.9);
    const speech = nearest(hz, 1000);
    expect(Math.max(...db[0])).toBeCloseTo(0, 6);
    expect(Math.abs(db[0][boom] - db[10][boom] - 15)).toBeLessThan(2);
    expect(db[0][speech] - db[10][speech]).toBeGreaterThan(30);
  });
});
