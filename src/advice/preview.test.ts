import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import type { PairResult } from '../measure/analyze';
import { GRID } from '../measure/curves';
import { fixesFor, type FixKind } from './fixes';
import { previewCuts, previewDelay, previewFix, type Preview } from './preview';
import { analyze, type Problem } from './problems';

function preview<K extends Preview['kind']>(find: (p: Problem) => boolean, fixKind: FixKind, kind: K, venue: Venue = demoVenue) {
  const analysis = analyze(venue);
  const problem = analysis.problems.find(find)!;
  const fix = fixesFor(problem, venue, analysis).find((f) => f.kind === fixKind)!;
  const result = previewFix(fix, problem, venue, analysis);
  expect(result.kind).toBe(kind);
  return result as Extract<Preview, { kind: K }>;
}
const at = (hz: number) => (p: Problem) => p.kind === 'standingWave' && Math.abs(p.hz! - hz) < 0.1;
const gridAt = (hz: number) => GRID.reduce((best, v, i) => (Math.abs(v - hz) < Math.abs(GRID[best] - hz) ? i : best), 0);
const pair = (name: string, offsetMs: number, identical = false): PairResult => ({ id: name, name, source: 'measured', timing: { ok: true, offsetMs, driftPpm: 0, identical } });

describe('moving speakers', () => {
  it('shows a real improvement in decibels, and what gets louder instead', () => {
    const p = preview(at(80.1), 'placement', 'bass');
    expect(p.changeDb).toBeLessThan(-5);
    expect(p.atHz).toBeCloseTo(80.1, 1);
    expect(p.summary).toMatch(/^With them 1\.07 m from the upstage wall, 80\.1 Hz should be about \d+ dB quieter, averaged over the audience\. It would also make 45\.8 Hz about \d+ dB louder\.$/);
    expect(p.before.map((q) => q.hz)).toEqual(p.after.map((q) => q.hz));
  });

  it('says so when it makes no real difference', () => {
    const p = preview(at(45.8), 'placement', 'bass');
    expect(Math.abs(p.changeDb)).toBeLessThanOrEqual(1);
    expect(p.summary).toMatch(/no real difference/);
  });

  it('knows that two matching subwoofers already cancel a side-to-side boom, so moving them can make it worse', () => {
    const p = preview(at(51.5), 'placement', 'bass');
    expect(p.changeDb).toBeGreaterThan(1);
    expect(p.summary).toMatch(/louder.*Leave them where they are/);
  });

  it('has nothing to show without a speaker to move', () => {
    const venue = { ...demoVenue, speakers: [] };
    expect(preview(at(51.5), 'placement', 'none', venue).summary).toMatch(/Add a subwoofer or main speaker/);
  });
});

describe('EQ', () => {
  it('lowers a boom by the cut, and its neighbors by less', () => {
    const after = previewCuts(GRID.map(() => 0), [{ hz: 120, gainDb: -6, q: 8 }]);
    expect(after[gridAt(120)]).toBeCloseTo(-6, 1);
    expect(after[gridAt(110)]).toBeCloseTo(-2.1, 0);
    expect(after[gridAt(1000)]).toBeCloseTo(0, 1);
  });

  it('adds cuts together', () => {
    const cuts = [{ hz: 60, gainDb: -4, q: 5 }, { hz: 60, gainDb: -3, q: 5 }];
    expect(previewCuts(GRID.map(() => 2), cuts)[gridAt(60)]).toBeCloseTo(-5, 1);
  });

  it('previews a predicted cut on the predicted bass', () => {
    const analysis = analyze(demoVenue);
    const problem = analysis.problems.find(at(42.9))!;
    const fix = fixesFor(problem, demoVenue, analysis).find((f) => f.kind === 'eq')!;
    const p = previewFix(fix, problem, demoVenue, analysis) as Extract<Preview, { kind: 'bass' }>;
    expect(p.changeDb).toBeCloseTo(fix.eq!.gainDb, 0);
    expect(p.summary).toMatch(/keeps ringing just as long/);
  });
});

describe('panels', () => {
  const long: Venue = { ...demoVenue, knownDecayS: 2, room: { ...demoVenue.room, lengthM: 30 }, audience: { ...demoVenue.audience, x1: 29 } };
  it('shorten the middle pitches more than the bass', () => {
    const p = preview((x) => x.id === 'decay-overall', 'materials', 'decay', long);
    expect(p.before[1000]).toBe(2);
    expect((p.after[500] + p.after[1000]) / 2).toBeCloseTo(1.2, 1);
    expect(p.before[1000] - p.after[1000]).toBeGreaterThan(p.before[125] - p.after[125]);
    expect(p.summary).toMatch(/from 2\.0 to about 1\.2 seconds/);
  });

  it.each(['materials', 'angles'] as const)('gives no numbers for %s against a boom, and says why', (kind) => {
    expect(preview(at(42.9), kind, 'none').summary).toMatch(/depends on the product|don’t remove/);
  });
});

describe('delay', () => {
  it('shows each seat before and after', () => {
    const p = previewDelay([pair('Middle', 9.9), pair('Side', 8)], { side: 'left', ms: 9 }) as Extract<Preview, { kind: 'delay' }>;
    expect(p.seats.map((s) => [s.name, s.beforeMs, Math.round(s.afterMs * 10) / 10])).toEqual([['Middle', 9.9, 0.9], ['Side', 8, -1]]);
    expect(p.summary).toBe('The largest gap between left and right should fall from 9.9 ms to 1.0 ms.');
  });

  it('works for the right speaker, and leaves out seats where both sides were the same', () => {
    const p = previewDelay([pair('Middle', -4), pair('Wrong wiring', 0, true)], { side: 'right', ms: 4 }) as Extract<Preview, { kind: 'delay' }>;
    expect(p.seats).toEqual([{ name: 'Middle', beforeMs: -4, afterMs: 0 }]);
  });

  it('predicts the front, middle and back when nothing was measured', () => {
    const venue = { ...demoVenue, speakers: demoVenue.speakers.map((s) => (s.id === 'main-r' ? { ...s, pos: { ...s.pos, x: 6 } } : s)) };
    const p = preview((x) => x.id === 'timing-main-r', 'delay', 'delay', venue);
    expect(p.seats.map((s) => s.name)).toEqual(['Front row', 'Middle', 'Back row']);
    expect(p.seats[1].afterMs).toBeCloseTo(0, 5);
    expect(p.seats[1].beforeMs).toBeGreaterThan(1);
  });
});

it('stays quick in a tiny, ringing room, and leaves high pitches out', () => {
  const sub = demoVenue.speakers.find((s) => s.kind === 'sub')!;
  const venue: Venue = {
    ...demoVenue, room: { lengthM: 2, widthM: 2, heightM: 2.2 }, knownDecayS: 3,
    stage: { x0: 0, x1: 0.5, y0: 0, y1: 2, heightM: 0.2 }, audience: { ...demoVenue.audience, x0: 0.6, x1: 1.9, y0: 0.1, y1: 1.9 },
    speakers: [{ ...sub, id: 'a', pos: { x: 0.4, y: 0.5, z: 0.3 } }, { ...sub, id: 'b', pos: { x: 0.4, y: 1.5, z: 0.3 } }],
  };
  const analysis = analyze(venue);
  const start = performance.now();
  const all = analysis.problems.flatMap((problem) => fixesFor(problem, venue, analysis).map((fix) => ({ problem, result: previewFix(fix, problem, venue, analysis) })));
  expect(performance.now() - start).toBeLessThan(2500);
  for (const { problem, result } of all) if (result.kind === 'bass') expect(problem.hz).toBeLessThanOrEqual(300);
  expect(all.some(({ result }) => /above 300 Hz/.test(result.summary))).toBe(true);
});

it('always gives every suggested fix a preview or a reason', () => {
  const venues: Venue[] = [demoVenue, { ...demoVenue, knownDecayS: 2 }, { ...demoVenue, speakers: [] }];
  for (const venue of venues) {
    const analysis = analyze(venue);
    for (const problem of analysis.problems) {
      for (const fix of fixesFor(problem, venue, analysis)) expect(previewFix(fix, problem, venue, analysis).summary.length).toBeGreaterThan(20);
    }
  }
});
