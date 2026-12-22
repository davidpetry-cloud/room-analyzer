import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { analyze, followProblem, type ProblemKind } from './problems';

const kinds = (venue: Venue, kind: ProblemKind) => analyze(venue).problems.filter((p) => p.kind === kind);
const near = (hz: number) => (p: { hz?: number }) => Math.abs(p.hz! - hz) < 0.1;

describe('standing waves in the sample venue', () => {
  const waves = kinds(demoVenue, 'standingWave');

  it('lists each one once, up to the Schroeder frequency', () => {
    expect(waves.map((p) => Math.round(p.hz! * 10) / 10).sort((a, b) => a - b)).toEqual([
      22.9, 34.3, 42.9, 45.8, 51.5, 57.2, 68.6, 80.1, 85.8,
    ]);
  });

  it('explains the 42.9 Hz boom', () => {
    const boom = waves.find(near(42.9))!;
    expect(boom).toMatchObject({ severity: 'High', note: 'F1', instruments: ['bass4'], confidence: 'Estimate' });
    expect(boom.surfaces).toEqual(['floor', 'ceiling']);
    expect(boom.values.audienceDb).toBeCloseTo(-10.2, 1);
  });

  it('merges two modes at the same frequency', () => {
    expect(waves.find(near(34.3))!.modes).toHaveLength(2);
  });

  it('sorts the most serious first', () => {
    const order = { High: 0, Medium: 1, Low: 2 };
    const ranks = analyze(demoVenue).problems.map((p) => order[p.severity]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe('wall cancellation', () => {
  it('reports mains close to a wall, together when the distance matches', () => {
    const found = kinds(demoVenue, 'wallCancellation');
    expect(found).toHaveLength(1);
    expect(found[0]!.hz).toBeCloseTo(57.2, 1);
    expect(found[0]!.itemIds).toEqual(['main-l', 'main-r']);
  });

  it('ignores mains mounted against the wall', () => {
    const speakers = demoVenue.speakers.map((s) => ({ ...s, pos: { ...s.pos, x: 0.1 } }));
    expect(kinds({ ...demoVenue, speakers }, 'wallCancellation')).toEqual([]);
  });
});

describe('flutter echo', () => {
  it('reports hard parallel walls', () => {
    expect(kinds(demoVenue, 'flutter').map((p) => p.surfaces)).toEqual([
      ['stageWall', 'backWall'],
      ['leftWall', 'rightWall'],
    ]);
  });

  it('clears once one wall of the pair absorbs sound', () => {
    const surfaces = { ...demoVenue.surfaces, leftWall: 'curtains_velvet', backWall: 'curtains_velvet' };
    expect(kinds({ ...demoVenue, surfaces }, 'flutter')).toEqual([]);
  });
});

describe('late echo', () => {
  const long: Venue = {
    ...demoVenue,
    room: { ...demoVenue.room, lengthM: 30 },
    audience: { ...demoVenue.audience, x1: 29 },
  };

  it('reports a back wall that answers late and loud', () => {
    const found = kinds(long, 'lateEcho');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'High', surfaces: ['backWall'] });
    expect(found[0]!.values.extraMs).toBeGreaterThan(50);
  });

  it('clears when the back wall absorbs sound', () => {
    const treated = { ...long, surfaces: { ...long.surfaces, backWall: 'rockwool_50mm_40kgm3' } };
    expect(kinds(treated, 'lateEcho')).toEqual([]);
    expect(kinds(demoVenue, 'lateEcho')).toEqual([]);
  });
});

describe('long decay', () => {
  it('reports overall decay past 1.2 s and grades it', () => {
    expect(kinds({ ...demoVenue, knownDecayS: 1.5 }, 'longDecay')).toMatchObject([{ id: 'decay-overall', severity: 'Medium' }]);
    expect(kinds({ ...demoVenue, knownDecayS: 2 }, 'longDecay')).toMatchObject([{ id: 'decay-overall', severity: 'High' }]);
    expect(kinds(demoVenue, 'longDecay')).toEqual([]);
  });

  it('reports bass that outlasts the rest', () => {
    const { knownDecayS: _, ...estimated } = demoVenue;
    expect(kinds(estimated, 'longDecay').map((p) => p.id)).toContain('decay-bass');
  });
});

describe('timing', () => {
  it('reports a speaker that arrives early at the audience center', () => {
    const speakers = demoVenue.speakers.map((s) => (s.id === 'main-r' ? { ...s, pos: { ...s.pos, x: 6 } } : s));
    const early = kinds({ ...demoVenue, speakers }, 'timing').find((p) => p.itemIds[0] === 'main-r')!;
    expect(early.severity).toBe('Medium');
    expect(early.values.delayMs).toBeGreaterThan(1);
  });

  it('accepts speakers that arrive together', () => {
    expect(kinds(demoVenue, 'timing')).toEqual([]);
  });
});

describe('unusual input', () => {
  it('names items left outside a smaller room and carries on without them', () => {
    const small = { ...demoVenue, room: { ...demoVenue.room, lengthM: 2.5 } };
    const { problems, warnings } = analyze(small);
    expect(warnings.some((w) => w.includes('Left main'))).toBe(true);
    expect(warnings.some((w) => w.includes('audience area'))).toBe(true);
    expect(problems.flatMap((p) => p.itemIds)).not.toContain('main-l');
  });

  it('still lists standing waves with nothing on stage', () => {
    const { problems } = analyze({ ...demoVenue, speakers: [], instruments: [] });
    expect(problems.filter((p) => p.kind === 'standingWave').length).toBeGreaterThan(0);
  });

  it('stays quick and readable in a very large room', () => {
    const start = performance.now();
    const { problems } = analyze({ ...demoVenue, room: { lengthM: 60, widthM: 40, heightM: 15 } });
    expect(performance.now() - start).toBeLessThan(200);
    expect(problems.length).toBeLessThanOrEqual(40);
  });

  it('shows only the strongest standing waves in a long thin room', () => {
    const { problems, warnings } = analyze({
      ...demoVenue, knownDecayS: 2, room: { lengthM: 60, widthM: 2, heightM: 2 },
    });
    expect(problems.filter((p) => p.kind === 'standingWave')).toHaveLength(12);
    expect(warnings.some((w) => w.includes('12 strongest'))).toBe(true);
  });

  it('warns when the room is not a simple box', () => {
    expect(analyze({ ...demoVenue, irregular: true }).warnings).toContain(
      'This room isn’t a simple box, so treat these results as rough guidance.',
    );
  });
});

describe('after review', () => {
  const [mainL, , subL] = demoVenue.speakers;

  it('reports a main-to-sub gap even when another sub is farthest away', () => {
    const speakers = [
      { ...subL!, id: 'rear', pos: { x: 1, y: 5, z: 0.3 } },
      { ...mainL!, id: 'main', pos: { x: 1, y: 5, z: 2.5 } },
      { ...subL!, id: 'front', pos: { x: 4, y: 5, z: 0.3 } },
    ];
    const found = kinds({ ...demoVenue, speakers }, 'timing');
    expect(found.map((p) => p.itemIds)).toEqual([['front', 'main']]);
    expect(found[0]!.values.delayMs).toBeCloseTo(8.4, 0);
  });

  it('calls a wave quiet only when it really is', () => {
    const seated = { ...demoVenue, room: { ...demoVenue.room, heightM: 4.5 }, audience: { ...demoVenue.audience, earHeightM: 1.2 } };
    const wave = kinds(seated, 'standingWave').find(near(38.1))!;
    expect(wave.values.audienceDb).toBeGreaterThan(-10);
    expect(wave.who).toMatch(/^The audience hears it, but not at its strongest\./);
    expect(kinds(demoVenue, 'standingWave').find(near(42.9))!.who).toMatch(/^Mostly quiet at audience ear height\./);
  });

  it('follows a problem whose speaker moves', () => {
    const before = kinds(demoVenue, 'wallCancellation')[0]!;
    const speakers = demoVenue.speakers.map((s) => (s.id === 'main-l' ? { ...s, pos: { ...s.pos, y: 1.6 } } : s));
    const after = analyze({ ...demoVenue, speakers }).problems;
    expect(followProblem(before, after)!.itemIds).toEqual(['main-l']);
  });

  it('follows two stacked waves after the room changes', () => {
    const before = kinds(demoVenue, 'standingWave').find((p) => p.modes!.length === 2)!;
    const after = analyze({ ...demoVenue, room: { ...demoVenue.room, lengthM: 15.5 } }).problems;
    const found = followProblem(before, after)!;
    const id = (p: { modes?: { n: readonly number[] }[] }) => p.modes!.map((m) => m.n.join());
    expect(id(before)).toEqual(expect.arrayContaining(id(found)));
    expect(followProblem(before, [])).toBeUndefined();
  });

  it('says when a known decay time doesn’t suit the room', () => {
    const own = { ...demoVenue, room: { lengthM: 40, widthM: 30, heightM: 12 } };
    expect(analyze(own).warnings.join()).toMatch(/1\.2 s decay time you entered is far from the \d+\.\d s/);
    expect(analyze(demoVenue).warnings).toEqual([]);
  });
});
