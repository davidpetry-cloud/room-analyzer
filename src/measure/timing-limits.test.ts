import { describe, expect, it } from 'vitest';
import { pairTimeline } from './signals';
import { seededNoise, simulateRecording, type SimRoom } from './simulate';
import { pairTiming } from './timing';
import type { Recording } from './types';

const FS = 48000;
const t = pairTimeline(FS, -10);
const room = (delayMs: number, seed: number): SimRoom => ({ delayMs, decayS: 1.2, seed });
const record = (left: SimRoom, right: SimRoom, driftPpm = 0, noise = 1e-3) =>
  simulateRecording(t, { left, right }, { noise, driftPpm, seed: 3 });
const timed = (r: Recording) => {
  const result = pairTiming(r, t);
  if (!result.ok) throw new Error(result.reason);
  return result;
};

describe('timing two speakers, when something is off', () => {
  it('notices when both sides are the same speaker', () => {
    const result = timed(record(room(135, 1), room(135, 1), 100));
    expect(Math.abs(result.offsetMs)).toBeLessThan(0.02);
    expect(result.identical).toBe(true);
  });

  it('does not call two aligned speakers identical', () => {
    expect(timed(record(room(135, 1), room(135, 2))).identical).toBe(false);
  });

  it('refuses to time a subwoofer', () => {
    const r = record(room(135, 1), room(145, 2), 0, 1e-4);
    const samples = r.samples.slice();
    const k = 1 - Math.exp((-2 * Math.PI * 100) / FS);
    // Four gentle low-pass steps at 100 Hz, on the right side's sweep only.
    for (let pass = 0; pass < 4; pass++) {
      for (let i = t.marks.right, y = 0; i < t.marks.chirp2; i++) samples[i] = y += k * (samples[i] - y);
    }
    expect(pairTiming({ ...r, samples }, t)).toEqual({ ok: false, reason: 'subwoofer' });
  });

  it('still times a full-range speaker in a very boomy room', () => {
    const boomy = (delayMs: number, seed: number): SimRoom => ({ ...room(delayMs, seed), modes: [{ hz: 42.9, gainDb: 24, decayS: 2 }] });
    expect(Math.abs(timed(record(boomy(135, 1), boomy(144.9, 2))).offsetMs - 9.9)).toBeLessThan(0.05);
  });

  it('reports a missing chirp', () => {
    const hiss = seededNoise(8);
    const samples = Float32Array.from({ length: t.left.length }, () => 0.01 * hiss());
    expect(pairTiming({ samples, sampleRate: FS }, t)).toEqual({ ok: false, reason: 'noChirp' });
    expect(pairTiming({ samples: new Float32Array(t.left.length), sampleRate: FS }, t)).toEqual({ ok: false, reason: 'noChirp' });
  });

  it('rejects impossible drift', () => {
    expect(pairTiming(record(room(135, 1), room(145, 2), 800), t)).toEqual({ ok: false, reason: 'drift' });
  });
});
