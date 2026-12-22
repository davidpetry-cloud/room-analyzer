import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { midDecay } from '../acoustics/decay';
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

describe('after review', () => {
  const fixesOf = (venue: Venue, find: (p: Problem) => boolean) => {
    const analysis = analyze(venue);
    return fixesFor(analysis.problems.find(find)!, venue, analysis);
  };
  const isMode = (n: string) => (p: Problem) => p.modes?.some((m) => m.n.join() === n) ?? false;
  const mainsOnly = { ...demoVenue, speakers: demoVenue.speakers.filter((s) => s.kind === 'main') };

  it('treats lingering bass with bass traps, not panels that would deaden the room', () => {
    const [materials] = fixesOf(estimated, (p) => p.id === 'decay-bass');
    expect(materials!.action).toMatch(/bass traps/);
    expect(materials!.action).not.toMatch(/rockwool panels/);
    expect(materials!.panelAreaM2).toBeUndefined();
    expect(materials!.effect).not.toMatch(/\d/);
  });

  it('recommends a panel area that reaches the decay it promises', () => {
    const { knownDecayS: _, ...big } = { ...demoVenue, room: { lengthM: 20, widthM: 14, heightM: 6 }, audience: { ...demoVenue.audience, x1: 10 } };
    const [materials] = fixesOf(big, (p) => p.id === 'decay-overall');
    const share = materials!.panelAreaM2! / 4;
    const patches = (['stageWall', 'backWall', 'leftWall', 'rightWall'] as const).map((surface) => ({
      id: surface, surface, materialId: 'panel_fabric_covered_6pcf', areaM2: share,
    }));
    expect(midDecay({ ...big, patches })).toBeCloseTo(1.2, 0);
    expect(midDecay({ ...big, patches })).toBeGreaterThan(0.9);
  });

  it('says panels won’t change a decay time the user entered', () => {
    const [materials] = fixesOf({ ...demoVenue, knownDecayS: 2 }, (p) => p.id === 'decay-overall');
    expect(materials!.limits).toContain('You entered the decay time yourself');
  });

  it('never tells people to raise mains that already hang higher', () => {
    const [placement] = fixesOf(mainsOnly, isMode('0,0,1'));
    expect(placement!.action).not.toMatch(/^Raise/);
    expect(fixesOf({ ...mainsOnly, room: { ...demoVenue.room, heightM: 2.4 }, speakers: mainsOnly.speakers.map((s) => ({ ...s, pos: { ...s.pos, z: 2 } })) }, isMode('0,0,1'))[0]).toMatchObject({ recommended: false });
  });

  it('raises low subwoofers and lowers high ones', () => {
    const low = { ...demoVenue, room: { ...demoVenue.room, heightM: 2.4 }, speakers: demoVenue.speakers.filter((s) => s.kind === 'sub') };
    const high = { ...low, speakers: low.speakers.map((s) => ({ ...s, pos: { ...s.pos, z: 2 } })) };
    expect(fixesOf(low, isMode('0,0,1'))[0]!.action).toMatch(/^Raise the subwoofers/);
    expect(fixesOf(high, isMode('0,0,1'))[0]!.action).toMatch(/^Lower the subwoofers/);
  });

  it('keeps speakers out of the audience', () => {
    const [placement] = fixesOf(demoVenue, isMode('4,0,0'));
    expect(placement!.action).toContain('1.88 m from the upstage wall');
    expect(placement!.action).not.toMatch(/5\.63|9\.38|13\.13/);
    const [crowded] = fixesOf({ ...demoVenue, audience: { ...demoVenue.audience, x0: 0.5, x1: 14.5 } }, isMode('2,0,0'));
    expect(crowded).toMatchObject({ recommended: false });
    expect(crowded!.action).toContain('inside the audience area');
  });

  it('never fills the speaker’s own space with panels', () => {
    const close = { ...mainsOnly, speakers: mainsOnly.speakers.map((s) => ({ ...s, pos: { ...s.pos, x: 0.6, y: 5 } })) };
    const [, materials] = fixesOf(close, (p) => p.kind === 'wallCancellation');
    expect(materials).toMatchObject({ recommended: false });
    expect(materials!.action).toContain('fill the gap');
  });

  it('recommends no more than six EQ cuts', () => {
    for (const venue of [{ ...demoVenue, room: { lengthM: 15, widthM: 20, heightM: 8 }, knownDecayS: 4, audience: { ...demoVenue.audience, y1: 19 } }, estimated]) {
      const analysis = analyze(venue);
      const cuts = analysis.problems.flatMap((p) => fixesFor(p, venue, analysis)).filter((f) => f.kind === 'eq' && f.recommended);
      expect(cuts.length).toBeLessThanOrEqual(6);
    }
  });
});
