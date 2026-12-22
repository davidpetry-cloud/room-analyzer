import { describe, expect, it } from 'vitest';
import { analyzePair, analyzeSeat } from './analyze';
import { GRID } from './curves';
import { pairTimeline, seatTimeline } from './signals';
import { seededNoise, simulateRecording, type SimRoom } from './simulate';
import type { Recording } from './types';

const FS = 48000;
const t = seatTimeline(FS, 'both', -22, 3);
const who = { id: 'a', name: 'Front row', source: 'measured' } as const;
const seat = { ...who, output: 'both', processed: false } as const;
const room = (seed: number): SimRoom => ({ delayMs: 40, decayS: 0.8, seed });

/** Bursts a few times a second with most energy in the voice range, over a quiet room. */
function talking(length: number, from: number, seed: number): Recording {
  const hiss = seededNoise(seed);
  let low = 0;
  let slow = 0;
  const samples = Float32Array.from({ length }, (_, i) => {
    const raw = hiss();
    low += 0.15 * (raw - low);
    slow += 0.02 * (raw - slow);
    const s = (i - from) / FS;
    const burst = s < 0 ? 0 : Math.max(0, Math.sin(2 * Math.PI * (2.3 + 0.2 * seed) * s)) ** 2;
    return 1e-4 * raw + 0.05 * burst * (low - slow);
  });
  return { samples, sampleRate: FS };
}

describe('recordings that don’t contain the sweep', () => {
  it.each([1, 2, 3, 4])('refuses people talking while the speakers are off (%s)', (seed) => {
    expect(analyzeSeat(talking(t.left.length, t.marks.sweep, seed), t, seat)).toEqual({ ok: false, reason: 'unheard' });
  });

  it('refuses a microphone that only opens its gate onto noise', () => {
    const hiss = seededNoise(3);
    const samples = Float32Array.from({ length: t.left.length }, (_, i) => (i < t.marks.sweep ? 0 : 3e-5 * hiss()));
    expect(analyzeSeat({ samples, sampleRate: FS }, t, seat)).toEqual({ ok: false, reason: 'unheard' });
  });

  it('does not ask for more level when nothing was heard', () => {
    const hiss = seededNoise(4);
    const samples = Float32Array.from({ length: t.left.length }, () => 1e-5 * hiss());
    expect(analyzeSeat({ samples, sampleRate: FS }, t, seat)).toEqual({ ok: false, reason: 'unheard' });
  });

  it('refuses a microphone muted halfway through', () => {
    const r = simulateRecording(t, { left: room(1), right: room(2) }, { noise: 1e-4, driftPpm: 0, seed: 2 });
    r.samples.fill(0, t.marks.sweep + 3 * FS);
    expect(analyzeSeat(r, t, seat)).toEqual({ ok: false, reason: 'silent' });
  });

  it.each([0.03, 0.3])('says sound was lost, not muted, when the computer stutters for %s s', (seconds) => {
    const r = simulateRecording(t, { left: room(1), right: room(2) }, { noise: 1e-4, driftPpm: 0, seed: 2 });
    const from = t.marks.sweep + 3 * FS;
    r.samples.fill(0, from, from + seconds * FS);
    expect(analyzeSeat(r, t, seat)).toEqual({ ok: false, reason: 'lost' });
  });

  it('refuses timing when one side is only people talking', () => {
    const pt = pairTimeline(FS, -22);
    const r = simulateRecording({ ...pt, right: new Float32Array(pt.right.length) }, { left: room(1), right: room(2) }, { noise: 1e-4, driftPpm: 0, seed: 2 });
    const voice = talking(pt.marks.chirp2 - pt.marks.right, 0, 5).samples;
    voice.forEach((v, i) => (r.samples[pt.marks.right + i] += v));
    expect(analyzePair(r, pt, who)).toEqual({ ok: false, reason: 'oneSide' });
  });

  it('does not ask for more level when a timing recording heard nothing', () => {
    const pt = pairTimeline(FS, -22);
    const hiss = seededNoise(4);
    const samples = Float32Array.from({ length: pt.left.length }, () => 1e-5 * hiss());
    expect(analyzePair({ samples, sampleRate: FS }, pt, who)).toEqual({ ok: false, reason: 'noChirp' });
  });
});

describe('how clearly each pitch was heard', () => {
  const at = (hz: number) => GRID.findIndex((g) => g >= hz);
  it('is high everywhere in a quiet room', () => {
    const r = simulateRecording(t, { left: room(1), right: room(2) }, { noise: 1e-4, driftPpm: 40, seed: 2 });
    const result = analyzeSeat(r, t, seat);
    if (!result.ok) throw new Error(result.reason);
    expect(result.seat.clearDb).toHaveLength(GRID.length);
    expect([...result.seat.clearDb].sort((a, b) => a - b)[24]).toBeGreaterThan(20);
  });
  it('drops where a steady hum covers the sweep', () => {
    const r = simulateRecording(t, { left: room(1), right: room(2) }, { noise: 1e-4, driftPpm: 0, seed: 2 });
    r.samples.forEach((v, i) => (r.samples[i] = v + 0.02 * Math.sin((2 * Math.PI * 50 * i) / FS)));
    const result = analyzeSeat(r, t, seat);
    if (!result.ok) throw new Error(result.reason);
    expect(result.seat.clearDb[at(50) - 1]).toBeLessThan(10);
    expect(result.seat.clearDb[at(400)]).toBeGreaterThan(15);
  });
});
