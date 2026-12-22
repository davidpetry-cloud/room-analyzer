import { describe, expect, it } from 'vitest';
import { analyzePair, analyzeSeat } from './analyze';
import { pairTimeline, seatTimeline } from './signals';
import { seededNoise, simulateRecording, type SimRoom } from './simulate';
import type { Recording } from './types';

const FS = 48000;
const room = (delayMs: number, seed: number): SimRoom => ({ delayMs, decayS: 0.8, seed });
const seatLine = seatTimeline(FS, 'both', -22, 2);
const pairLine = pairTimeline(FS, -22);
const heardSeat = (driftPpm = 0) => simulateRecording(seatLine, { left: room(40, 1), right: room(40, 2) }, { noise: 1e-4, driftPpm, seed: 3 });
const heardPair = (driftPpm = 0) => simulateRecording(pairLine, { left: room(40, 1), right: room(49.9, 2) }, { noise: 1e-4, driftPpm, seed: 3 });
const seat = (r: Recording) => analyzeSeat(r, seatLine, { id: 'a', name: 'A', source: 'measured', output: 'both', processed: false });
const pair = (r: Recording) => analyzePair(r, pairLine, { id: 'a', name: 'A', source: 'measured' });

/** The sound jumps: `by` samples go missing, or that many extra ones appear. */
function jump({ samples, sampleRate }: Recording, atS: number, by: number): Recording {
  const at = Math.round(atS * sampleRate);
  const hiss = seededNoise(9);
  const out = Float32Array.from(samples, (v, i) => {
    if (i < at) return v;
    if (i < at + by) return 1e-4 * hiss();
    return samples[i - by] ?? 1e-4 * hiss();
  });
  return { samples: out, sampleRate };
}
/** The computer plays one tiny block twice, then skips one later, so the timing ends up right again. */
function repeatBlock({ samples, sampleRate }: Recording, atS: number, size = 128): Recording {
  const out = samples.slice();
  const at = Math.round(atS * sampleRate);
  out.copyWithin(at, at - size, at);
  return { samples: out, sampleRate };
}
const s = (mark: number) => mark / FS;

describe('a stutter while measuring a seat', () => {
  it.each([128, -128, 512, 2000])('refuses a jump of %s samples in the middle of the sweep', (by) => {
    expect(seat(jump(heardSeat(), s(seatLine.marks.sweep) + 3, by))).toEqual({ ok: false, reason: 'drift' });
  });

  it('refuses a block played twice', () => {
    expect(seat(repeatBlock(heardSeat(), s(seatLine.marks.sweep) + 2.5))).toEqual({ ok: false, reason: 'lost' });
  });

  it.each([0, 100, -100])('accepts ordinary clocks that differ by %s ppm', (ppm) => {
    expect(seat(heardSeat(ppm)).ok).toBe(true);
  });

  it('still measures a subwoofer, which plays no treble', () => {
    const r = heardSeat();
    const samples = r.samples.slice();
    const k = 1 - Math.exp((-2 * Math.PI * 100) / FS);
    for (let pass = 0; pass < 4; pass++) for (let i = 0, y = 0; i < samples.length; i++) samples[i] = y += k * (samples[i] - y);
    const hiss = seededNoise(5);
    const real = { samples: samples.map((v) => v + 1e-5 * hiss()), sampleRate: FS };
    expect(seat(real).ok).toBe(true);
    expect(seat(jump(real, s(seatLine.marks.sweep) + 1.2, 128))).toEqual({ ok: false, reason: 'drift' });
  });
});

describe('a stutter while comparing two speakers', () => {
  // 13 and 106 samples are what Firefox did on a busy computer.
  it.each([
    [13, 'left'], [106, 'left'], [128, 'left'], [-128, 'left'], [13, 'right'], [-106, 'right'], [128, 'right'],
  ])('refuses a jump of %s samples during the %s sweep', (by, side) => {
    expect(pair(jump(heardPair(), s(pairLine.marks[side]) + 3, by))).toEqual({ ok: false, reason: 'drift' });
  });

  it('refuses the same jump in both sweeps, which looks like steady drift', () => {
    const once = jump(heardPair(), s(pairLine.marks.left) + 3, 128);
    expect(pair(jump(once, s(pairLine.marks.right) + 3, 128))).toEqual({ ok: false, reason: 'drift' });
  });

  it('refuses a block played twice', () => {
    expect(pair(repeatBlock(heardPair(), s(pairLine.marks.right) + 2.5))).toEqual({ ok: false, reason: 'lost' });
  });

  it.each([0, 100, -200])('still corrects steady drift of %s ppm', (ppm) => {
    const result = pair(heardPair(ppm));
    if (!result.ok) throw new Error(result.reason);
    expect(Math.abs(result.pair.timing.offsetMs - 9.9)).toBeLessThan(0.05);
  });
});

it('does not mistake a steady hum of nothing for a repeated block', () => {
  // Some microphones sit slightly off zero, so quiet moments are one unchanging value.
  const r = heardSeat();
  const samples = r.samples.slice();
  samples.fill(0.0001, 0, FS / 2);
  expect(seat({ samples, sampleRate: FS }).ok).toBe(true);
});
