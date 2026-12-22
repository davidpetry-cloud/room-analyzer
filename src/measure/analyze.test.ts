import { describe, expect, it } from 'vitest';
import { BANDS } from '../acoustics/decay';
import { analyzePair, analyzeSeat } from './analyze';
import { pairTimeline, seatTimeline } from './signals';
import { simulateRecording, type SimRoom } from './simulate';

const FS = 48000;
const room = (delayMs = 40, seed = 1): SimRoom => ({ delayMs, decayS: 0.8, seed });
const t = seatTimeline(FS, 'left', -22, 2);
const who = { id: 'a', name: 'Front row', source: 'measured' } as const;
const seat = { ...who, output: 'left', processed: false } as const;
const record = (noise: number) => simulateRecording(t, { left: room(), right: room() }, { noise, driftPpm: 0, seed: 2 });
/** Noise that puts the sweep this many dB above it. */
const noiseFor = (db: number) => {
  const { samples } = record(0);
  const part = samples.subarray(t.marks.sweep, t.marks.sweep + 6 * FS);
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length) / 10 ** (db / 20);
};

describe('seat analysis', () => {
  it('turns a recording into rounded results', () => {
    const result = analyzeSeat(record(1e-4), t, seat);
    if (!result.ok) throw new Error(result.reason);
    const s = result.seat;
    expect(s).toMatchObject({ id: 'a', name: 'Front row', output: 'left', source: 'measured', calibrated: false });
    expect(s.levelDb).toHaveLength(240);
    expect(s.phaseDeg).toHaveLength(240);
    expect(s.impulse).toHaveLength(400);
    expect(Math.max(...s.impulse.map(Math.abs))).toBe(1);
    expect(s.impulse.findIndex((v) => Math.abs(v) === 1)).toBe(10);
    for (const band of BANDS) expect(s.decay[band]!.seconds).toBeGreaterThan(0.6);
    const numbers = JSON.stringify(s).match(/-?\d+\.?\d*(e-?\d+)?/g)!;
    expect(numbers.every((n) => /^-?\d+(\.\d{1,2})?$/.test(n))).toBe(true);
  });

  it('applies a calibration file', () => {
    const calibration = { name: 'mic.txt', points: [{ hz: 20, db: 0 }, { hz: 1000, db: 0 }, { hz: 1001, db: 6 }, { hz: 20000, db: 6 }] };
    const plain = analyzeSeat(record(1e-4), t, seat);
    const fixed = analyzeSeat(record(1e-4), t, { ...seat, calibration });
    if (!plain.ok || !fixed.ok) throw new Error('failed');
    expect(fixed.seat.calibrated).toBe(true);
    expect(fixed.seat.levelDb[200] - fixed.seat.levelDb[50] - (plain.seat.levelDb[200] - plain.seat.levelDb[50])).toBeCloseTo(-6, 1);
  });

  it('refuses silence', () => {
    expect(analyzeSeat({ samples: new Float32Array(t.left.length), sampleRate: FS }, t, seat)).toEqual({ ok: false, reason: 'silent' });
  });

  it('refuses clipping, but not a single stray peak', () => {
    const r = record(1e-4);
    r.samples.set([1, 1], 100000);
    expect(analyzeSeat(r, t, seat).ok).toBe(true);
    r.samples.set([-1, -1, -1], 100000);
    expect(analyzeSeat(r, t, seat)).toEqual({ ok: false, reason: 'clipped' });
  });

  it('refuses a sweep that barely beats the noise', () => {
    expect(analyzeSeat(record(noiseFor(11)), t, seat)).toEqual({ ok: false, reason: 'noisy' });
    const clear = analyzeSeat(record(noiseFor(23)), t, seat);
    expect(clear.ok && Math.abs(clear.seat.signalToNoiseDb - 23) < 1).toBe(true);
  });
});

describe('pair analysis', () => {
  const pt = pairTimeline(FS, -22);
  const pair = () => simulateRecording(pt, { left: room(40, 1), right: room(49.9, 2) }, { noise: 3e-4, driftPpm: 50, seed: 2 });

  it('gives the offset for a named seat', () => {
    const result = analyzePair(pair(), pt, who);
    if (!result.ok) throw new Error(result.reason);
    expect(result.pair).toMatchObject({ id: 'a', name: 'Front row', source: 'measured', timing: { offsetMs: 9.9, identical: false } });
  });

  it('checks the recording before the timing', () => {
    const r = pair();
    r.samples.set([1, 1, 1], pt.marks.left + 1000);
    expect(analyzePair(r, pt, who)).toEqual({ ok: false, reason: 'clipped' });
  });

  it('says when only one side was heard', () => {
    const r = pair();
    const quiet = r.samples.slice(0, FS / 2);
    for (let i = pt.marks.right; i < pt.marks.chirp2; i++) r.samples[i] = quiet[i % quiet.length];
    expect(analyzePair(r, pt, who)).toEqual({ ok: false, reason: 'oneSide' });
  });
});
