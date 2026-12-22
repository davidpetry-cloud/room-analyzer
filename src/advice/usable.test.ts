import { expect, it, vi } from 'vitest';
import { demoVenue } from '../data/demoVenue';
import { analyzeSeat, type SeatResult } from '../measure/analyze';
import { seatTimeline } from '../measure/signals';
import { seededNoise, simulateRecording, type SimRoom } from '../measure/simulate';
import { measuredFindings } from './measured';

vi.setConfig({ testTimeout: 20_000 });
const FS = 48000;
const t = seatTimeline(FS, 'both', -22, 3);

/** Two passes of a standard second-order filter: 24 dB per octave. */
function filtered(x: Float32Array, kind: 'high' | 'low', hz: number): Float32Array {
  const w = (2 * Math.PI * hz) / FS;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const side = kind === 'high' ? (1 + cos) / 2 : (1 - cos) / 2;
  const middle = kind === 'high' ? -(1 + cos) : 1 - cos;
  for (let pass = 0; pass < 2; pass++) {
    const y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const out = (side * x[i] + middle * x1 + side * x2 + 2 * cos * y1 - (1 - alpha) * y2) / (1 + alpha);
      [x2, x1, y2, y1] = [x1, x[i], y1, out];
      y[i] = out;
    }
    x = y;
  }
  return x;
}
/** Simulating a room is the slow part, so cases that share a room share its recording. */
const recorded = new Map<string, Float32Array>();
function recording(n: number, room: Partial<SimRoom> = {}): Float32Array {
  const key = JSON.stringify([n, room]);
  const make = (seed: number): SimRoom => ({ delayMs: 20 + 5 * n, decayS: 0.9, seed, ...room });
  const known = recorded.get(key) ?? simulateRecording(t, { left: make(2 * n), right: make(2 * n + 1) }, { noise: 0, driftPpm: 0, seed: 1 }).samples;
  recorded.set(key, known);
  return known;
}
type Setup = { high?: number; low?: number; hum?: { hz: number; belowDb: number }; room?: Partial<SimRoom> };
function seats({ high, low, hum, room }: Setup): SeatResult[] {
  return [1, 2, 3].map((n) => {
    let x = recording(n, room);
    if (high) x = filtered(x, 'high', high);
    if (low) x = filtered(x, 'low', low);
    const part = x.subarray(t.marks.sweep, t.marks.sweep + 6 * FS);
    const loud = Math.sqrt(part.reduce((s, v) => s + v * v, 0) / part.length);
    const hiss = seededNoise(70 + n);
    const level = hum ? loud * Math.SQRT2 * 10 ** (-hum.belowDb / 20) : 0;
    const samples = x.map((v, i) => v + 3e-5 * hiss() + level * Math.sin((2 * Math.PI * (hum?.hz ?? 0) * i) / FS + n));
    const result = analyzeSeat({ samples, sampleRate: FS }, t, { id: `s${n}`, name: `Seat ${n}`, source: 'measured', output: 'both', processed: false });
    if (!result.ok) throw new Error(result.reason);
    return result.seat;
  });
}
const advice = (setup: Setup) => measuredFindings({ seats: seats(setup), pairs: [] }, demoVenue);
const near = (title: string, from: number, to: number) => {
  const hz = Number(/(\d+) Hz/.exec(title)?.[1]);
  return hz >= from && hz <= to;
};

it.each([20, 30, 40, 50])('does not mistake hum %s dB below the sweep for a ringing room', (belowDb) => {
  const { findings } = advice({ high: 100, hum: { hz: 50, belowDb } });
  expect(findings.filter((f) => near(f.title, 40, 60)).map((f) => f.title)).toEqual([]);
});

it('does not call a normal bass roll-off a weak spot', () => {
  const { findings, notes } = advice({ high: 80 });
  expect(findings.filter((f) => near(f.title, 0, 50)).map((f) => f.title)).toEqual([]);
  expect(notes.join(' ')).toMatch(/cover about \d+ Hz to/);
});

it('does not blame the speakers for what the microphone can’t hear', () => {
  const { findings } = advice({ low: 7000 });
  expect(findings.filter((f) => near(f.title, 9000, 20000)).map((f) => f.title)).toEqual([]);
});

it('still finds a real boom through full-range speakers', () => {
  const { findings } = advice({ room: { modes: [{ hz: 42.9, gainDb: 12, decayS: 2.5 }] }, hum: { hz: 50, belowDb: 50 } });
  expect(findings.filter((f) => near(f.title, 40, 46)).map((f) => f.verdict)).toEqual(['Treatment', 'EQ']);
});
