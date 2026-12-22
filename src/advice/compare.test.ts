import { describe, expect, it } from 'vitest';
import { mapBands } from '../acoustics/decay';
import { lowLevels } from '../acoustics/response';
import type { Band, Room, Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { emptyVenue } from '../data/emptyVenue';
import type { PairResult, SeatResult } from '../measure/analyze';
import { GRID, WATERFALL_HZ } from '../measure/curves';
import type { MeasuredDecay } from '../measure/decay';
import { seededNoise } from '../measure/simulate';
import { comparePlan, GOOD_FIT, roomFit } from './compare';
import { analyze } from './problems';

const SPOTS = [{ x: 6, y: 2.5 }, { x: 9, y: 5.4 }, { x: 12, y: 7.8 }, { x: 13, y: 3 }];
const subs = demoVenue.speakers.filter((s) => s.kind === 'sub').map((s) => s.pos);

/** What a seat would read in a room of this size, with a boom at 42.9 Hz and a little roughness. */
function seatIn(room: Room, i: number, patch: Partial<SeatResult> = {}): SeatResult {
  const rough = seededNoise(i + 1);
  const low = lowLevels(room, 343.2, 1.2, subs, { ...SPOTS[i], z: 1.6 }, 200);
  const mean = low.reduce((sum, p) => sum + p.db, 0) / low.length;
  const levelDb = GRID.map((hz) => {
    const near = low.filter((p) => Math.abs(Math.log2(p.hz / hz)) <= 1 / 48);
    const bass = near.length ? near.reduce((sum, p) => sum + p.db, 0) / near.length - mean : 0;
    return bass + 14 * Math.exp(-((Math.log2(hz / 42.9) * 24) ** 2) / 4) + 0.5 * rough();
  });
  const decay = {} as Record<Band, MeasuredDecay>;
  mapBands((b) => ((decay[b] = { seconds: 1.2, method: 'T30' }), 0));
  return {
    id: `s${i}`, name: `Seat ${i + 1}`, source: 'measured', output: 'both', calibrated: true, processed: false, signalToNoiseDb: 40,
    levelDb, clearDb: GRID.map(() => 60), phaseDeg: GRID.map(() => 0), impulse: Array(400).fill(0), decay, position: SPOTS[i],
    waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) }, ...patch,
  };
}
const without = ({ position: _, ...seat }: SeatResult): SeatResult => seat;
/** The real room is 2% longer and 2% narrower than the tape measure said. */
const REAL: Room = { lengthM: 15.3, widthM: 9.8, heightM: 4 };
const seats = [0, 1, 2].map((i) => seatIn(REAL, i));
const plan = (list: SeatResult[], venue: Venue = demoVenue, pairs: PairResult[] = []) => comparePlan(venue, analyze(venue), { seats: list, pairs });
const boom = (p: ReturnType<typeof plan>) => p.items.find((i) => i.problem?.hz && Math.abs(i.problem.hz - 42.9) < 0.1)!;
const pair = (offsetMs: number, source: PairResult['source'] = 'measured'): PairResult => ({ id: 'p', name: 'Middle', source, timing: { ok: true, offsetMs, driftPpm: 0, identical: false } });

describe('room fit', () => {
  it('is high when the prediction is for this room, and low when it is for another', () => {
    const exact = [0, 1, 2].map((i) => seatIn(demoVenue.room, i));
    expect(roomFit(demoVenue, analyze(demoVenue), exact)!.fit).toBeGreaterThanOrEqual(0.8);
    // Still passes when the room was measured 2% wrong and one boom is far louder than predicted.
    expect(roomFit(demoVenue, analyze(demoVenue), seats)!.fit).toBeGreaterThanOrEqual(GOOD_FIT);
    const other = { ...demoVenue, room: { lengthM: 13, widthM: 8, heightM: 5 }, audience: { ...demoVenue.audience, x1: 12, y1: 7 } };
    const wrong = roomFit(other, analyze(other), seats.map((s) => ({ ...s, position: { x: s.position!.x, y: Math.min(7.5, s.position!.y) } })));
    expect(wrong!.fit).toBeLessThan(0.6);
  });

  it('needs three seats with a position, and ignores the rest', () => {
    const analysis = analyze(demoVenue);
    expect(roomFit(demoVenue, analysis, [seats[0], seats[1], without(seats[2])])).toBeNull();
    expect(roomFit(demoVenue, analysis, [...seats, without(seatIn(REAL, 3))])!.seats).toBe(3);
  });

  it('ignores a seat left outside a room that was made smaller', () => {
    const smaller = { ...demoVenue, room: { ...demoVenue.room, lengthM: 11 } };
    expect(roomFit(smaller, analyze(smaller), seats)).toBeNull();
    expect(plan(seats, smaller).notes).toContain('Seat 3 is outside the room now, so its position isn’t used.');
  });

  it('has nothing to compare without a speaker', () => {
    const silent = { ...demoVenue, speakers: [] };
    expect(roomFit(silent, analyze(silent), seats)).toBeNull();
  });
});

describe('labels', () => {
  it('confirms a boom when the pitch and the room both agree', () => {
    const item = boom(plan(seats));
    expect(item.label).toBe('Confirmed by both');
    expect(item.findings.some((f) => f.verdict === 'EQ')).toBe(true);
    expect(plan(seats).items[0].label).toBe('Confirmed by both');
  });

  it('only calls it possible without positions, or once the room was edited', () => {
    expect(boom(plan(seats.map(without))).label).toBe('Possible match');
    const edited = { ...demoVenue, room: { ...demoVenue.room, lengthM: 19, widthM: 12 } };
    const after = plan(seats, edited);
    expect(after.fit!.fit).toBeLessThan(0.6);
    expect(after.items.filter((i) => i.label === 'Confirmed by both')).toEqual([]);
    expect(after.notes.join(' ')).toContain('Check the room’s size');
  });

  it('never lets simulated results confirm anything', () => {
    const result = plan(seats.map((s) => ({ ...s, source: 'simulated' as const })));
    expect(boom(result).label).toBe('Simulated match');
    expect(result.items.map((i) => i.label)).not.toContain('Confirmed by both');
    expect(result.items.map((i) => i.label)).not.toContain('Measured');
  });

  it('keeps measured problems that were not predicted, and predictions nobody measured', () => {
    expect(plan([]).items.every((i) => i.label === 'Estimate')).toBe(true);
    const bare = plan(seats, emptyVenue);
    expect(bare.items.some((i) => i.label === 'Measured' && !i.problem)).toBe(true);
  });

  it('says when no boom stood out where one was predicted', () => {
    const quiet = plan(seats).items.find((i) => i.label === 'Estimate' && i.problem?.kind === 'standingWave')!;
    expect(quiet.note).toBe('No boom stood out at this pitch in the seats you measured.');
  });

  it('says how to check by ear what the microphone can’t confirm', () => {
    const flutter = plan(seats).items.find((i) => i.problem?.kind === 'flutter')!;
    expect(flutter.label).toBe('Estimate');
    expect(flutter.note).toMatch(/clap/i);
  });

  it('can’t confirm a decay time that was typed in', () => {
    const long = seats.map((s) => ({ ...s, decay: Object.fromEntries(Object.keys(s.decay).map((b) => [b, { seconds: 2, method: 'T30' }])) as SeatResult['decay'] }));
    const typed = plan(long, { ...demoVenue, knownDecayS: 2 }).items.filter((i) => i.id === 'decay-overall');
    expect(typed).toHaveLength(1);
    expect(typed[0].label).toBe('Measured');
    // Without an audience area, nothing soft is left, so a long decay is predicted.
    const { knownDecayS: _, ...unknown } = demoVenue;
    const estimated = { ...unknown, audience: { ...unknown.audience, x1: unknown.audience.x0 } };
    const guessed = plan(long, estimated).items.filter((i) => i.id === 'decay-overall');
    expect(guessed).toHaveLength(1);
    expect(guessed[0].label).toBe('Confirmed by both');
  });

  it('matches timing only when the same main is early', () => {
    const [left, right, ...rest] = demoVenue.speakers;
    const venue = { ...demoVenue, speakers: [{ ...left, pos: { ...left.pos, x: 5 } }, { ...right, pos: { ...right.pos, x: 1 } }, ...rest] };
    const early = (offsetMs: number) => plan(seats, venue, [pair(offsetMs)]).items.find((i) => i.problem?.id === 'timing-main-l')!;
    expect(early(9.9).findings.map((f) => f.id)).toEqual(['delay']);
    expect(early(-9.9).findings).toEqual([]);
  });

  it('shows every finding exactly once', () => {
    const result = plan(seats, demoVenue, [pair(9.9)]);
    const ids = result.items.flatMap((i) => i.findings.map((f) => f.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('delay');
  });
});
