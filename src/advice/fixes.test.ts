import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { fixesFor } from './fixes';
import { analyze, type Problem } from './problems';

const { knownDecayS: _, ...estimated } = demoVenue;
const venues: Record<string, Venue> = {
  sample: demoVenue,
  estimated,
  long: { ...demoVenue, knownDecayS: 2, room: { ...demoVenue.room, lengthM: 30 }, audience: { ...demoVenue.audience, x1: 29 } },
  early: { ...demoVenue, speakers: demoVenue.speakers.map((s) => (s.id === 'main-r' ? { ...s, pos: { ...s.pos, x: 6 } } : s)) },
  tiny: { ...demoVenue, knownDecayS: 0.3, room: { lengthM: 3, widthM: 2.5, heightM: 2.2 }, speakers: [], instruments: [] },
};
const everything = Object.values(venues).flatMap((venue) => {
  const analysis = analyze(venue);
  return analysis.problems.map((problem) => ({ venue, analysis, problem, fixes: fixesFor(problem, venue, analysis) }));
});
const of = (kind: Problem['kind']) => everything.filter((e) => e.problem.kind === kind);

describe('fixes for the 42.9 Hz boom', () => {
  const analysis = analyze(demoVenue);
  const boom = analysis.problems.find((p) => Math.abs((p.hz ?? 0) - 42.9) < 0.1)!;
  const [placement, materials, angles, eq] = fixesFor(boom, demoVenue, analysis);

  it('come in a fixed order', () => {
    expect([placement, materials, angles, eq].map((f) => f!.kind)).toEqual(['placement', 'materials', 'angles', 'eq']);
  });

  it('asks for tuned traps, not foam, and warns about overhead work', () => {
    expect(materials!.action).toMatch(/tuned/i);
    expect(materials!.safety).toContain('Have a qualified rigger install anything overhead.');
    expect(materials!.safety).toContain('Check that materials meet local fire rules for public venues.');
  });

  it('says angles won’t remove it', () => {
    expect(angles!.recommended).toBe(false);
  });

  it('limits the EQ cut', () => {
    expect(eq!.eq!.q).toBe(10);
    expect(eq!.eq!.gainDb).toBeLessThanOrEqual(-3);
    expect(eq!.eq!.gainDb).toBeGreaterThanOrEqual(-12);
  });
});

it('gives quiet spots for the subwoofers in the chosen units', () => {
  const analysis = analyze(demoVenue);
  const wave = analysis.problems.find((p) => p.modes?.[0]?.n.join() === '4,0,0')!;
  expect(fixesFor(wave, demoVenue, analysis, 'm')[0]!.action).toContain('1.88 m');
  expect(fixesFor(wave, demoVenue, analysis, 'ft')[0]!.action).toContain('6.2 ft');
});

describe('across every problem', () => {
  it('covers every kind of problem', () => {
    expect(new Set(everything.map((e) => e.problem.kind)).size).toBe(6);
    everything.forEach((e) => expect(e.fixes.length).toBeGreaterThan(0));
  });

  it('never boosts, and never offers EQ for decay or cancellation', () => {
    everything.flatMap((e) => e.fixes).forEach((f) => expect(f.eq?.gainDb ?? -1).toBeLessThan(0));
    [...of('longDecay'), ...of('wallCancellation')].forEach((e) =>
      expect(e.fixes.map((f) => f.kind)).not.toContain('eq'),
    );
    of('wallCancellation').forEach((e) => expect(e.fixes[0]!.limits).toContain('Don’t EQ this'));
  });

  it('gives no unsourced angle and no broken numbers', () => {
    everything.flatMap((e) => e.fixes).forEach((f) => {
      const text = [f.action, f.effect, f.limits, ...f.safety].join(' ');
      expect(text).not.toMatch(/\d+\s*(°|degrees)/);
      expect(text).not.toMatch(/NaN|Infinity|undefined/);
    });
  });
});

it('delays the closer speaker by the time gap', () => {
  const { problem, fixes } = of('timing').find((e) => e.problem.itemIds[0] === 'main-r')!;
  const delay = fixes.find((f) => f.kind === 'delay')!;
  expect(delay.delayMs).toBeCloseTo(problem.values.delayMs!, 6);
  expect(delay.action).toContain('Right main');
});

it('sizes the panels for a long decay', () => {
  const { fixes } = of('longDecay').find((e) => e.problem.id === 'decay-overall')!;
  expect(fixes.map((f) => f.kind)).toEqual(['materials']);
  expect(fixes[0]!.panelAreaM2).toBeGreaterThan(0);
});

it('admits when moving speakers quiets only one of two stacked standing waves', () => {
  const analysis = analyze(demoVenue);
  const stacked = analysis.problems.find((p) => p.modes?.length === 2)!;
  expect(fixesFor(stacked, demoVenue, analysis)[0]!.limits).toContain('only one of the 2 standing waves');
});
