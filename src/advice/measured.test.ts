import { describe, expect, it } from 'vitest';
import { peakGainDb } from '../acoustics/eq';
import { mapBands } from '../acoustics/decay';
import type { Band } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import type { PairResult, SeatResult } from '../measure/analyze';
import { GRID, levels, waterfall, WATERFALL_HZ } from '../measure/curves';
import type { MeasuredDecay } from '../measure/decay';
import { simulatedImpulse, type SimRoom } from '../measure/simulate';
import { measuredFindings, type Finding } from './measured';

const FS = 48000;
const decay = (seconds: number | null) => {
  const out = {} as Record<Band, MeasuredDecay>;
  mapBands((b) => ((out[b] = seconds === null ? null : { seconds, method: 'T30' }), 0));
  return out;
};
const flat: number[] = GRID.map(() => 0);
let nextId = 0;
const seat = (patch: Partial<SeatResult> = {}): SeatResult => ({
  id: `s${nextId++}`, name: `Seat ${nextId}`, source: 'measured', output: 'both', calibrated: true, processed: false, signalToNoiseDb: 40,
  levelDb: flat, clearDb: GRID.map(() => 60), phaseDeg: flat, impulse: Array(400).fill(0), decay: decay(1),
  waterfall: { stepMs: 50, hz: Array.from({ length: 60 }, (_, i) => 20 * 2 ** (i / 6)), db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) },
  ...patch,
});
const heard = (room: Partial<SimRoom>, seed: number) => {
  const impulse = simulatedImpulse({ delayMs: 20, decayS: 1.2, seed, ...room }, FS, 2.5);
  // The waterfall is slow to work out, and only ringing rooms need it.
  return seat({ levelDb: levels(impulse, FS), decay: decay(1.2), ...(room.modes ? { waterfall: waterfall(impulse, 960, FS) } : {}) });
};
const pair = (offsetMs: number, name = 'Middle', identical = false): PairResult => ({
  id: `p${nextId++}`, name, source: 'measured', timing: { ok: true, offsetMs, driftPpm: 20, identical },
});
const find = (seats: SeatResult[], pairs: PairResult[] = []) => measuredFindings({ seats, pairs }, demoVenue);
const only = (findings: Finding[], verdict: Finding['verdict']) => findings.filter((f) => f.verdict === verdict);

describe('EQ advice', () => {
  it.each([[42.9, 2], [120, 1.5]])('cuts a %s Hz boom every seat shares', (hz, decayS) => {
    const { findings } = find([1, 2, 3].map((s) => heard({ modes: [{ hz, gainDb: 12, decayS }] }, s)));
    const cuts = only(findings, 'EQ').filter((f) => Math.abs(Math.log2(f.eq!.hz / hz)) < 1 / 12);
    expect(cuts).toHaveLength(1);
    expect(cuts[0].eq!.gainDb).toBeLessThanOrEqual(-4);
    expect(cuts[0].eq!.gainDb).toBeGreaterThanOrEqual(-12);
    expect(cuts[0].label).toBe('Measured');
  });

  it('suggests almost nothing in healthy rooms', () => {
    let cuts = 0;
    for (let set = 0; set < 10; set++) cuts += only(find([1, 2, 3].map((s) => heard({}, 100 + 3 * set + s))).findings, 'EQ').length;
    expect(cuts).toBeLessThanOrEqual(3);
  });

  it('matches a clean peak without overdoing it', () => {
    const levelDb = GRID.map((hz) => peakGainDb({ hz: 120, gainDb: 6, q: 8 }, hz, FS));
    const [cut] = only(find([seat({ levelDb }), seat({ levelDb }), seat({ levelDb })]).findings, 'EQ');
    expect(cut.eq!.hz).toBeCloseTo(119.9, 0);
    expect(cut.eq!.gainDb).toBeLessThan(-4.5);
    expect(cut.eq!.gainDb).toBeGreaterThanOrEqual(-6);
    expect(cut.eq!.q).toBeGreaterThan(4);
    expect(cut.eq!.q).toBeLessThanOrEqual(10);
  });

  it('will not suggest EQ from fewer than 3 seats', () => {
    const levelDb = GRID.map((hz) => peakGainDb({ hz: 120, gainDb: 9, q: 6 }, hz, FS));
    const { findings, notes } = find([seat({ levelDb }), seat({ levelDb })]);
    expect(only(findings, 'EQ')).toEqual([]);
    expect(notes).toContain('Measure at least 3 seats with the same speakers before setting EQ. One seat can mislead.');
  });

  it('keeps seats measured with different speakers apart', () => {
    const levelDb = GRID.map((hz) => peakGainDb({ hz: 120, gainDb: 9, q: 6 }, hz, FS));
    expect(only(find([seat({ levelDb, output: 'left' }), seat({ levelDb, output: 'left' }), seat({ levelDb, output: 'right' })]).findings, 'EQ')).toEqual([]);
  });

  it('ignores a peak only one seat hears', () => {
    const levelDb = GRID.map((hz) => peakGainDb({ hz: 120, gainDb: 12, q: 6 }, hz, FS));
    expect(only(find([seat({ levelDb }), seat(), seat()]).findings, 'EQ')).toEqual([]);
  });

  it('never suggests more than 6 cuts, a boost, or a narrow cut in the treble', () => {
    const levelDb = GRID.map((hz) => [30, 55, 100, 190, 400, 900, 2000, 4500, 10000].reduce((sum, f) => sum + peakGainDb({ hz: f, gainDb: 15, q: 5 }, hz, FS), 0));
    const cuts = only(find([seat({ levelDb }), seat({ levelDb }), seat({ levelDb })]).findings, 'EQ');
    expect(cuts).toHaveLength(6);
    for (const { eq } of cuts) {
      expect(eq!.gainDb).toBeLessThan(0);
      expect(eq!.gainDb).toBeGreaterThanOrEqual(-12);
      expect(eq!.q).toBeGreaterThanOrEqual(1);
      expect(eq!.q).toBeLessThanOrEqual(eq!.hz > 200 ? 3 : 10);
    }
  });

  it('says when the microphone was not calibrated', () => {
    const levelDb = GRID.map((hz) => peakGainDb({ hz: 120, gainDb: 9, q: 6 }, hz, FS));
    const seats = [1, 2, 3].map(() => seat({ levelDb, calibrated: false }));
    expect(only(find(seats).findings, 'EQ')[0].limits).toContain('isn’t calibrated');
  });
});

describe('treatment advice', () => {
  it('puts treatment before EQ when the boom also rings', () => {
    const { findings } = find([1, 2, 3].map((s) => heard({ decayS: 0.6, modes: [{ hz: 42.9, gainDb: 12, decayS: 2 }] }, s)).map((s) => ({ ...s, decay: decay(0.6) })));
    const about = findings.filter((f) => /4[2-4] Hz/.test(f.title));
    expect(about.map((f) => f.verdict)).toEqual(['Treatment', 'EQ']);
    expect(about[0].action).toMatch(/bass traps tuned to about 4[2-4] Hz/);
    expect(about[1].limits).toContain('EQ can’t shorten the ringing');
  });

  const boom = GRID.map((hz) => peakGainDb({ hz: 42.9, gainDb: 12, q: 6 }, hz, FS));
  const slices = (fall: (k: number) => number) => ({ stepMs: 50 as const, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array<number>(60).fill(-fall(k))) });
  const boomy = (waterfall: SeatResult['waterfall'], clear = 60) =>
    find([1, 2, 3].map(() => seat({ levelDb: boom, clearDb: GRID.map(() => clear), waterfall }))).findings;

  it('says the room was too noisy to time a boom, instead of guessing', () => {
    const [f] = only(boomy(slices((k) => 1.5 * k), 22), 'Treatment');
    expect(f.title).toMatch(/keeps ringing/);
    expect(f.why).toBe('This pitch keeps sounding after the rest, which takes about 1.0 seconds to die away. The room was too noisy to time it.');
  });

  it('does not call a boom ringing when only its first moments fade slowly', () => {
    expect(only(boomy(slices((k) => (k <= 6 ? 1.5 * k : 9 + 4 * (k - 6)))), 'Treatment')).toEqual([]);
  });

  it('recommends absorption for a long decay', () => {
    const { findings } = find([seat({ decay: decay(2) })]);
    const [f] = only(findings, 'Treatment');
    expect(f.title).toBe('Sound lingers for 2.0 seconds');
    expect(f.action).toContain('32 m²'); // 0.161 * 600 * (1 / 1.2 - 1 / 2)
    expect(f.safety.join(' ')).toContain('qualified rigger');
    expect(f.why).toContain('did not cover rooms of this size');
  });

  it('is content with a healthy decay', () => {
    expect(find([seat({ decay: decay(1) })]).findings).toEqual([]);
  });

  it('says when the decay could not be read', () => {
    expect(find([seat({ decay: decay(null) })]).notes).toContain('There wasn’t enough signal to read how long sound lingers. Try one step louder, or a quieter room.');
  });
});

describe('cancellations', () => {
  const levelDb = GRID.map((hz) => peakGainDb({ hz: 86, gainDb: -14, q: 4 }, hz, FS));
  it('never boosts a dip', () => {
    const { findings } = find([seat({ levelDb }), seat(), seat()]);
    expect(findings).toHaveLength(1);
    expect(findings[0].verdict).toBe('Leave alone');
    expect(findings[0].title).toMatch(/^Cancellation at 8[5-7] Hz/);
    expect(findings[0].eq).toBeUndefined();
    expect(findings[0].action).toMatch(/don’t boost/i);
  });
  it('treats a dip in every seat as a speaker question, not a boost', () => {
    const { findings } = find([seat({ levelDb }), seat({ levelDb }), seat({ levelDb })]);
    expect(findings.map((f) => f.verdict)).toEqual(['Leave alone']);
    expect(findings[0].title).toMatch(/^Weak spot at 8[5-7] Hz in most seats/);
  });
  it('does not blame the speakers when seats only happen to dip nearby', () => {
    const near = GRID.map((hz) => peakGainDb({ hz: 92, gainDb: -4, q: 8 }, hz, FS));
    const { findings } = find([seat({ levelDb }), seat({ levelDb: near }), seat()]);
    expect(findings[0].title).toMatch(/in some seats/);
  });
});

describe('delay advice', () => {
  it.each([[9.9, 'left'], [-4.2, 'right']] as const)('for %s ms, delays the %s side, which arrives first', (ms, side) => {
    const [f] = find([], [pair(ms)]).findings;
    expect(f).toMatchObject({ verdict: 'Delay', delay: { side, ms: Math.abs(ms) } });
    expect(f.action).toContain(`Add ${Math.abs(ms)} ms of delay to the ${side} speaker`);
  });
  it('leaves aligned speakers alone', () => {
    const { findings, notes } = find([], [pair(0.05)]);
    expect(findings).toEqual([]);
    expect(notes).toContain('The left and right speakers already arrive together.');
  });
  it('leaves small differences alone, because moving your head makes them', () => {
    const { findings, notes } = find([], [pair(0.6)]);
    expect(findings).toEqual([]);
    expect(notes).toContain('The left and right speakers already arrive together.');
  });
  it('does not suggest a delay that makes the worst seat worse', () => {
    const { findings, notes } = find([], [pair(6, 'House left'), pair(5, 'Bar'), pair(-5, 'House right')]);
    expect(findings).toEqual([]);
    expect(notes).toEqual(['Which speaker arrives first depends on the seat, so one delay would only move the problem. Leave the delay as it is.']);
  });
  it('says one position is only worth acting on from the center line', () => {
    expect(find([], [pair(5, 'Bar')]).findings[0].limits).toMatch(/center line/);
  });
  it('questions a very large offset', () => {
    const { findings, notes } = find([], [pair(60)]);
    expect(findings).toEqual([]);
    expect(notes[0]).toMatch(/60 ms apart.*wiring.*delay already set/);
  });
  it('warns when both sides sounded identical', () => {
    const { findings, notes } = find([], [pair(0, 'Middle', true)]);
    expect(findings).toEqual([]);
    expect(notes).toEqual(['Both sides sounded identical. Check that left and right go to different speakers.']);
  });
  it('shows how one delay fits several seats', () => {
    const [f] = find([], [pair(9.9, 'Middle'), pair(7, 'Bar'), pair(12.1, 'Balcony')]).findings;
    expect(f.delay).toEqual({ side: 'left', ms: 9.9 });
    expect(f.limits).toContain('2.9 ms');
    expect(f.limits).toContain('Bar');
  });
});

it('warns about seats where the computer changed the sound', () => {
  expect(find([seat({ processed: true, name: 'Bar' })]).notes.join(' ')).toMatch(/changing the microphone’s sound at Bar, so don’t rely on those results/);
});
it('labels sample data Simulated', () => {
  expect(find([], [{ ...pair(9.9), source: 'simulated' }]).findings[0].label).toBe('Simulated');
});
it('has nothing to say without measurements', () => {
  expect(find([])).toEqual({ findings: [], notes: [] });
});
