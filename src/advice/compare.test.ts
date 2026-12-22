import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { emptyVenue } from '../data/emptyVenue';
import type { PairResult, SeatResult } from '../measure/analyze';
import { GRID } from '../measure/curves';
import { REAL, seatIn } from '../measure/seatFixture';
import { comparePlan, GOOD_FIT, roomFit } from './compare';
import { analyze } from './problems';

const without = ({ position: _, ...seat }: SeatResult): SeatResult => seat;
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

  it('counts seats in the same spot once', () => {
    const together = [0, 1, 2].map((i) => ({ ...seats[1], id: `r${i}`, position: { x: 9 + i * 0.2, y: 5.4 } }));
    expect(roomFit(demoVenue, analyze(demoVenue), together)).toBeNull();
    expect(plan(together).notes.join(' ')).toContain('at least 1 m apart');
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
    expect(plan(seats).items.filter((i) => i.note === 'No boom stood out at this pitch in the seats you measured.').length).toBeGreaterThan(0);
    expect(quiet.note).toBeTruthy();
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
    const { decayS } = analyze(estimated).problems.find((p) => p.id === 'decay-overall')!.values;
    const guessed = plan(lingering(decayS), estimated).items.filter((i) => i.id === 'decay-overall');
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

  const lingering = (seconds: number) => seats.map((s) => ({ ...s, decay: Object.fromEntries(Object.keys(s.decay).map((b) => [b, { seconds, method: 'T30' }])) as SeatResult['decay'] }));
  const hard = (): Venue => {
    const { knownDecayS: _, ...unknown } = demoVenue;
    return { ...unknown, audience: { ...unknown.audience, x1: unknown.audience.x0 } };
  };

  it('puts the measured value in the title, and doesn’t confirm a prediction that was far off', () => {
    const typed = plan(lingering(1.4), { ...demoVenue, knownDecayS: 3 }).items.filter((i) => i.id === 'decay-overall');
    expect(typed.map((i) => [i.title, i.label])).toEqual([['Sound lingers for 1.4 seconds', 'Measured']]);
    expect(typed[0].problem).toBeUndefined();

    const predicted = analyze(hard()).problems.find((p) => p.id === 'decay-overall')!.values.decayS;
    const close = plan(lingering(predicted * 0.85), hard()).items.filter((i) => i.id === 'decay-overall');
    expect(close.map((i) => [i.title, i.label])).toEqual([[`Sound lingers for ${(predicted * 0.85).toFixed(1)} seconds`, 'Confirmed by both']]);
    expect(close[0].note).toContain(`The prediction was ${predicted.toFixed(1)} seconds`);

    const far = plan(lingering(predicted * 0.6), hard()).items.filter((i) => i.id === 'decay-overall');
    expect(far.map((i) => [i.title, i.label])).toEqual([[`Sound lingers for ${(predicted * 0.6).toFixed(1)} seconds`, 'Measured']]);
    expect(far[0].note).toMatch(/The prediction was .* so it doesn’t confirm this/);
  });

  it('confirms timing only when both give about the same gap', () => {
    const [left, right, ...rest] = demoVenue.speakers;
    const venue = { ...demoVenue, speakers: [{ ...left, pos: { ...left.pos, x: 5 } }, { ...right, pos: { ...right.pos, x: 1 } }, ...rest] };
    const predicted = analyze(venue).problems.find((p) => p.id === 'timing-main-l')!.values.delayMs;
    const timing = (offsetMs: number) => plan(seats, venue, [pair(offsetMs)]).items.filter((i) => i.problem?.id === 'timing-main-l' || i.id === 'delay');
    expect(timing(predicted - 0.5).map((i) => i.label)).toEqual(['Confirmed by both']);
    for (const off of [1.2, 45]) expect(timing(off).map((i) => [i.title, i.label])).toEqual([[`The left speaker arrives ${off} ms early`, 'Measured']]);
    // Already aligned, for example because a delay is set.
    expect(timing(0.2).map((i) => [i.label, i.note])).toEqual([['Estimate', 'The timing you measured doesn’t show this.']]);
  });

  it('says a pitch could not be judged, instead of claiming it was fine', () => {
    const deaf = seats.map((s) => ({ ...s, clearDb: GRID.map((hz) => (hz < 50 ? 0 : 60)) }));
    const low = plan(deaf).items.filter((i) => i.problem?.kind === 'standingWave' && i.problem.hz! < 48);
    expect(low.length).toBeGreaterThan(2);
    for (const i of low) expect(i.note).toBe('Your seats couldn’t hear this pitch clearly enough to judge it.');
  });

  it('says when a stronger boom close by hides a pitch that was loud too', () => {
    const bump = (hz: number, db: number) => (at: number) => db * Math.exp(-((Math.log2(at / hz) * 24) ** 2) / 4);
    const two = seats.map((s) => ({ ...s, levelDb: GRID.map((hz) => bump(42.9, 14)(hz) + bump(51.5, 10)(hz)) }));
    const second = plan(two).items.find((i) => i.problem?.hz && Math.abs(i.problem.hz - 51.5) < 0.1)!;
    expect(second.label).toBe('Estimate');
    expect(second.note).toMatch(/^Your seats were loud here too/);
  });

  it('shows every finding exactly once', () => {
    const result = plan(seats, demoVenue, [pair(9.9)]);
    const ids = result.items.flatMap((i) => i.findings.map((f) => f.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('delay');
  });
});
