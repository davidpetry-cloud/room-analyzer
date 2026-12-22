import { lowLevels } from '../acoustics/response';
import type { Venue } from '../acoustics/types';
import { formatLength, type Units } from '../app/units';
import type { SeatResult } from '../measure/analyze';
import { averageLevels, GRID } from '../measure/curves';
import { CLEAR_DB } from '../measure/heard';
import { averageDecay, measuredFindings, type Finding, type Measurements } from './measured';
import { isLoud, LEAST_SEATS } from './peaks';
import { audienceCenter, fitToRoom, RANK, type Analysis, type Problem, type Severity } from './problems';
import { usablePitches } from './usable';

export type Agreement = 'Estimate' | 'Measured' | 'Possible match' | 'Confirmed by both' | 'Simulated' | 'Simulated match';
/** How closely the predicted and measured bass follow each other, seat by seat: 1 is perfect, 0 is unrelated. */
export type RoomFit = { fit: number; seats: number } | null;
export type PlanItem = {
  id: string;
  label: Agreement;
  title: string;
  severity?: Severity;
  problem?: Problem;
  findings: Finding[];
  note?: string;
};

/**
 * In simulated rooms, right rooms with small tape-measure errors scored about 0.9 and wrong rooms
 * about 0.1. A cutoff of 0.6 let through about 1 wrong room in 20.
 */
export const GOOD_FIT = 0.6;
const PLACED_SEATS = 3;
/** Closer readings hear nearly the same bass, so together they say no more than one. */
const APART_M = 1;
const SAME_PITCH = 0.03;
const FROM_HZ = 30;
const AT_LEAST_TO_HZ = 70;
const LEAST_PITCHES = 8;

const inRoom = ({ position: p }: SeatResult, { room }: Venue) => p !== undefined && p.x >= 0 && p.x <= room.lengthM && p.y >= 0 && p.y <= room.widthM;

/** Average power over a twelfth of an octave, so sharp detail nobody could predict doesn't count. */
const smooth = (db: readonly number[]) => db.map((_, i) => averageLevels(db.slice(Math.max(0, i - 1), i + 2).map((v) => [v]))[0]);

function correlation(a: readonly number[], b: readonly number[]): number {
  const mean = (v: readonly number[]) => v.reduce((sum, x) => sum + x, 0) / v.length;
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0;
  let aa = 0;
  let bb = 0;
  a.forEach((x, i) => {
    ab += (x - ma) * (b[i] - mb);
    aa += (x - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  });
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/** Seats far enough from each other to count separately. */
const spread = (seats: SeatResult[]) =>
  seats.reduce<SeatResult[]>((kept, s) => (kept.every((k) => Math.hypot(k.position!.x - s.position!.x, k.position!.y - s.position!.y) >= APART_M) ? [...kept, s] : kept), []);

export function roomFit(input: Venue, analysis: Analysis, seats: SeatResult[]): RoomFit {
  const { venue } = fitToRoom(input);
  const ofKind = (kind: 'sub' | 'main') => venue.speakers.filter((s) => s.kind === kind).map((s) => s.pos);
  const subs = ofKind('sub');
  const sources = subs.length ? subs : ofKind('main');
  if (!sources.length) return null;

  const toHz = Math.max(AT_LEAST_TO_HZ, analysis.schroederHz);
  const pitches = GRID.flatMap((hz, i) => (hz >= FROM_HZ && hz <= toHz ? [i] : []));
  const heard = (s: SeatResult) => pitches.filter((i) => s.clearDb[i] >= CLEAR_DB);
  const placed = seats.filter((s) => inRoom(s, venue) && heard(s).length >= LEAST_PITCHES);
  // Seats measured with different speakers can't be pooled, so the largest group speaks for the room.
  const group = (['both', 'left', 'right'] as const).map((o) => spread(placed.filter((s) => s.output === o))).reduce((a, b) => (b.length > a.length ? b : a));
  if (group.length < PLACED_SEATS) return null;

  const decayS = averageDecay(group, [125]) ?? averageDecay(group, [500, 1000]) ?? analysis.decay[125];
  const { z } = audienceCenter(venue);
  const half = 2 ** (1 / 48);
  const fits = group.map((seat) => {
    const points = lowLevels(venue.room, analysis.c, decayS, sources, { ...seat.position!, z }, toHz * 1.1);
    const predicted = smooth(GRID.map((hz) => {
      const near = points.filter((p) => p.hz >= hz / half && p.hz <= hz * half);
      return near.length ? averageLevels(near.map((p) => [p.db]))[0] : 0;
    }));
    const measured = smooth(seat.levelDb);
    const used = heard(seat);
    return correlation(used.map((i) => predicted[i]), used.map((i) => measured[i]));
  });
  return { fit: fits.reduce((sum, f) => sum + f, 0) / fits.length, seats: group.length };
}

const NOT_CHECKED: Partial<Record<Problem['kind'], string>> = {
  flutter: 'The microphone can’t confirm this yet. Clap once between these surfaces and listen for a fast rattle.',
  lateEcho: 'The microphone can’t confirm this yet. Clap once on stage while someone in the audience listens for a separate repeat.',
  wallCancellation: 'The microphone can’t confirm this yet. Play steady bass and listen for thin spots as you walk past the speaker.',
};

/** One boom can appear twice: as a cut, and as ringing that needs treatment. */
type Boom = { key: string; hz: number; output: string; findings: Finding[] };

function collectBooms(findings: Finding[]): Boom[] {
  return findings.flatMap((f) => {
    if (!f.eq || !f.output) return [];
    const key = `${f.output}-${f.eq.hz}`;
    return [{ key, hz: f.eq.hz, output: f.output, findings: findings.filter((x) => x === f || x.id === `ring-${key}`) }];
  });
}

/** Pairs each boom with the predicted standing wave nearest in pitch. Each is used once per set of speakers. */
function matchBooms(waves: Problem[], booms: Boom[]): Map<string, Boom[]> {
  const pairs = waves
    .flatMap((wave) => booms.map((boom) => ({ wave, boom, apart: Math.abs(boom.hz / wave.hz! - 1) })))
    .filter((p) => p.apart <= SAME_PITCH)
    .sort((a, b) => a.apart - b.apart);
  const matched = new Map<string, Boom[]>();
  const used = new Set<Boom>();
  for (const { wave, boom } of pairs) {
    const own = matched.get(wave.id) ?? [];
    if (used.has(boom) || own.some((b) => b.output === boom.output)) continue;
    used.add(boom);
    matched.set(wave.id, [...own, boom]);
  }
  return matched;
}

/** The predicted problem that says one of exactly two mains is early. The left one is nearer the house left wall. */
function earlyMain(venue: Venue, side: 'left' | 'right', problems: Problem[]): Problem | undefined {
  const mains = fitToRoom(venue).venue.speakers.filter((s) => s.kind === 'main').sort((a, b) => a.pos.y - b.pos.y);
  if (mains.length !== 2 || mains[0].pos.y === mains[1].pos.y) return undefined;
  const [early, late] = side === 'left' ? mains : [mains[1], mains[0]];
  return problems.find((p) => p.kind === 'timing' && p.itemIds[0] === early.id && p.itemIds[1] === late.id);
}

/** Whether a predicted size and a measured one tell the same story. */
const similar = (predicted: number, measured: number) => Math.max(predicted, measured) <= 1.3 * Math.min(predicted, measured);
const LEAST_GAP_MS = 1;

/** How a prediction's size compares with the finding that matches it. */
function sizes(problem: Problem, finding: Finding, seats: SeatResult[]): { agree: boolean; predicted: string; check: string } {
  if (problem.kind === 'timing') {
    const [predicted, measured] = [problem.values.delayMs, finding.delay!.ms];
    return {
      agree: similar(predicted, measured) || Math.abs(predicted - measured) <= LEAST_GAP_MS,
      predicted: `${predicted.toFixed(1)} ms`,
      check: 'Check where the speakers are on Predict, and any delay already set.',
    };
  }
  const predicted = problem.values.decayS;
  const measured = averageDecay(seats, problem.id === 'decay-bass' ? [125] : [500, 1000])!;
  return { agree: similar(predicted, measured), predicted: `${predicted.toFixed(1)} seconds`, check: 'Check the surfaces and the audience area on Predict.' };
}

const LABEL_RANK: Record<Agreement, number> = {
  'Confirmed by both': 0, 'Simulated match': 0, 'Possible match': 1, Measured: 2, Simulated: 2, Estimate: 3,
};
const weight = (i: PlanItem) => (i.severity ? RANK[i.severity] : i.findings.every((f) => f.verdict === 'Leave alone') ? 3 : 1);

/** Joins what was predicted with what was measured, best supported first. */
export function comparePlan(venue: Venue, analysis: Analysis, measurements: Measurements, units: Units = 'm'): { items: PlanItem[]; fit: RoomFit; notes: string[] } {
  const { seats, pairs } = measurements;
  const { findings, notes: measuredNotes } = measuredFindings(measurements, venue, units);
  const simulated = [...seats, ...pairs].some((m) => m.source === 'simulated');
  const alone: Agreement = simulated ? 'Simulated' : 'Measured';
  const fit = roomFit(venue, analysis, seats);
  const together: Agreement = simulated ? 'Simulated match' : fit && fit.fit >= GOOD_FIT ? 'Confirmed by both' : 'Possible match';

  const booms = collectBooms(findings);
  const waves = matchBooms(analysis.problems.filter((p) => p.kind === 'standingWave'), booms);
  const delay = findings.find((f) => f.delay);
  const early = delay && earlyMain(venue, delay.delay!.side, analysis.problems);
  const mains = (['left', 'right'] as const).map((side) => earlyMain(venue, side, analysis.problems));
  const groups = (['both', 'left', 'right'] as const).map((o) => seats.filter((s) => s.output === o)).filter((g) => g.length >= LEAST_SEATS);
  /** What the seats say about a predicted boom that no finding matched. */
  const unmatched = (hz: number): string | undefined => {
    if (!groups.length) return undefined;
    const heard = groups.map((g) => {
      const usable = usablePitches(g);
      return usable ? isLoud(g.map((s) => s.levelDb), analysis.schroederHz, usable, hz) : undefined;
    });
    if (heard.includes(true)) return 'Your seats were loud here too, but a stronger or wider boom nearby hides the detail. Fix that first, then measure again.';
    return heard.includes(false) ? 'No boom stood out at this pitch in the seats you measured.' : 'Your seats couldn’t hear this pitch clearly enough to judge it.';
  };
  const decayRead = averageDecay(seats, [500, 1000]) !== undefined;

  const taken = new Set<Finding>();
  const items = analysis.problems.map((problem): PlanItem => {
    const item: Omit<PlanItem, 'label' | 'findings'> = { id: problem.id, title: problem.title, severity: problem.severity, problem };
    const own =
      problem.kind === 'standingWave' ? (waves.get(problem.id) ?? []).flatMap((b) => b.findings)
      : problem.kind === 'longDecay' ? findings.filter((f) => f.id === problem.id)
      : problem === early ? [delay!]
      : [];
    own.forEach((f) => taken.add(f));
    if (own.length && problem.kind === 'standingWave') return { ...item, label: together, findings: own };
    if (own.length) {
      // The measured size is the one to believe, so it is the one in the title.
      const measured = { id: own[0].id, title: own[0].title, findings: own };
      if (problem.kind === 'longDecay' && venue.knownDecayS !== undefined) {
        return { ...measured, label: alone, note: `A decay time of ${venue.knownDecayS} seconds was entered on Predict, so there is no prediction to compare this with.` };
      }
      const { agree, predicted, check } = sizes(problem, own[0], seats);
      return agree
        ? { ...item, title: measured.title, label: together, findings: own, note: `The prediction was ${predicted}.` }
        : { ...measured, label: alone, note: `The prediction was ${predicted}, so it doesn’t confirm this. ${check}` };
    }
    const note =
      NOT_CHECKED[problem.kind] ??
      (problem.kind === 'standingWave' ? unmatched(problem.hz!)
      : mains.includes(problem) && pairs.some((p) => !p.timing.identical) ? 'The timing you measured doesn’t show this.'
      : problem.kind === 'longDecay' && decayRead ? 'The seats you measured don’t show this.'
      : undefined);
    return { ...item, label: 'Estimate', findings: [], ...(note && { note }) };
  });

  for (const finding of findings) {
    if (taken.has(finding)) continue;
    const own = booms.find((b) => b.findings.includes(finding))?.findings ?? [finding];
    own.forEach((f) => taken.add(f));
    items.push({ id: finding.id, label: alone, title: finding.title, findings: own });
  }
  items.sort((a, b) => LABEL_RANK[a.label] - LABEL_RANK[b.label] || weight(a) - weight(b));

  const notes = seats.filter((s) => s.position && !inRoom(s, venue)).map((s) => `${s.name} is outside the room now, so its position isn’t used.`);
  if (fit && fit.fit < GOOD_FIT) {
    notes.push('The prediction and the measurement don’t agree well. Check the room’s size, and where the speakers and seats are.');
  } else if (!fit && seats.length) {
    const speaker = venue.speakers.some((s) => s.kind !== 'monitor');
    notes.push(`To check the prediction against your room, measure at least ${PLACED_SEATS} seats with the same speakers, at least ${formatLength(APART_M, units)} apart, and give each a position on Measure${speaker ? '' : ', and add a subwoofer or main speaker on Predict'}.`);
  }
  return { items, fit, notes: [...notes, ...measuredNotes] };
}
