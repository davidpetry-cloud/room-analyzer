import { mapBands, SURFACES, surfaceAlpha, volumeM3 } from '../acoustics/decay';
import { peakGainDb, type PeakFilter } from '../acoustics/eq';
import { delayMs, distance } from '../acoustics/paths';
import { lowLevelsAt, type Point } from '../acoustics/response';
import type { BandValues, Vec3, Venue } from '../acoustics/types';
import { formatLength, type Units } from '../app/units';
import { MATERIALS } from '../data/materials';
import type { PairResult } from '../measure/analyze';
import { GRID } from '../measure/curves';
import type { Side } from '../measure/types';
import type { Fix } from './fixes';
import { audienceCenter, audienceGrid, fitToRoom, type Analysis, type Problem } from './problems';

export type Preview =
  | { kind: 'bass'; before: Point[]; after: Point[]; atHz: number; changeDb: number; summary: string }
  | { kind: 'decay'; before: BandValues; after: BandValues; summary: string }
  | { kind: 'delay'; seats: { name: string; beforeMs: number; afterMs: number }[]; summary: string }
  | { kind: 'none'; summary: string };

const SAMPLE_RATE = 48000;
/** Smaller changes than this are hard to hear, and well inside the prediction's error. */
const NO_CHANGE_DB = 1;
const NOTICEABLE_DB = 3;
const PANEL = MATERIALS.panel_fabric_covered_6pcf!;
const WALLS = SURFACES.filter((s) => s !== 'floor' && s !== 'ceiling');
const FROM_WALL = { x: 'from the upstage wall', y: 'from the house left wall', z: 'above the floor' };

const none = (summary: string): Preview => ({ kind: 'none', summary });
const cutDb = (cuts: readonly PeakFilter[], hz: number) => cuts.reduce((sum, cut) => sum + peakGainDb(cut, hz, SAMPLE_RATE), 0);

/** A measured curve on GRID with these cuts applied. */
export function previewCuts(levelDb: readonly number[], cuts: PeakFilter[]): number[] {
  return levelDb.map((db, i) => db + cutDb(cuts, GRID[i]));
}

/** Bass averaged by power over the audience, from every subwoofer or, without one, every main. */
function audienceBass(venue: Venue, analysis: Analysis, sources: Vec3[], maxHz: number): Point[] {
  const seats = lowLevelsAt(venue.room, analysis.c, analysis.decay[125], sources, audienceGrid(venue), maxHz);
  return seats[0].map(({ hz }, i) => ({ hz, db: 10 * Math.log10(seats.reduce((sum, s) => sum + 10 ** (s[i].db / 10), 0) / seats.length) }));
}

const levelAt = (points: Point[], hz: number) => Math.max(...points.filter((p) => Math.abs(p.hz - hz) <= 1).map((p) => p.db));

/** Bass for each set of speaker positions, kept with the analysis. An analysis belongs to one venue. */
const worked = new WeakMap<Analysis, Map<string, Point[]>>();
function bassWith(venue: Venue, analysis: Analysis, sources: Vec3[], maxHz: number): Point[] {
  const known = worked.get(analysis) ?? new Map<string, Point[]>();
  worked.set(analysis, known);
  const key = JSON.stringify(sources);
  const points = known.get(key) ?? audienceBass(venue, analysis, sources, maxHz);
  known.set(key, points);
  return points;
}

/** The Predict graph stops here too. Above it, small rooms have too many standing waves to tell apart. */
const MOST_HZ = 300;

function bassPreview(fix: Fix, problem: Problem, venue: Venue, analysis: Analysis, units: Units): Preview {
  const hz = problem.hz!;
  const subs = venue.speakers.filter((s) => s.kind === 'sub');
  const playing = subs.length ? subs : venue.speakers.filter((s) => s.kind === 'main');
  if (!playing.length) return none('Add a subwoofer or main speaker to see what this should do.');
  if (hz > MOST_HZ) return none(`There is no preview above ${MOST_HZ} Hz, because too many standing waves overlap there. Measure before and after instead.`);
  const maxHz = Math.min(MOST_HZ + 5, Math.max(analysis.schroederHz, 70, ...analysis.problems.flatMap((p) => (p.kind === 'standingWave' ? [p.hz! + 5] : []))));
  const raw = bassWith(venue, analysis, playing.map((s) => s.pos), maxHz);
  const average = raw.reduce((sum, p) => sum + p.db, 0) / raw.length;
  const level = (points: Point[]) => points.map((p) => ({ hz: p.hz, db: p.db - average }));
  const before = level(raw);
  const pitch = `${hz.toFixed(1)} Hz`;

  if (fix.eq) {
    const cut = fix.eq;
    const after = before.map((p) => ({ hz: p.hz, db: p.db + cutDb([cut], p.hz) }));
    const changeDb = levelAt(after, hz) - levelAt(before, hz);
    return {
      kind: 'bass', before, after, atHz: hz, changeDb,
      summary: `${pitch} should be about ${Math.abs(changeDb).toFixed(0)} dB quieter everywhere. It keeps ringing just as long, because EQ doesn’t change the room.`,
    };
  }

  const { axis, toM, speakerIds } = fix.move!;
  const moved = playing.map((s) => (speakerIds.includes(s.id) ? { ...s.pos, [axis]: toM } : s.pos));
  const after = level(bassWith(venue, analysis, moved, maxHz));
  const changeDb = levelAt(after, hz) - levelAt(before, hz);
  const change = Math.abs(changeDb) <= NO_CHANGE_DB
    ? `there should be no real difference at ${pitch} for the audience. Try another fix first.`
    : `${pitch} should be about ${Math.abs(changeDb).toFixed(0)} dB ${changeDb < 0 ? 'quieter' : 'louder'}, averaged over the audience.${changeDb > 0 ? ' Leave them where they are, or try another spot.' : ''}`;
  const worst = analysis.problems
    .filter((p) => p.kind === 'standingWave' && p !== problem && p.hz! <= MOST_HZ)
    .map((p) => ({ hz: p.hz!, db: levelAt(after, p.hz!) - levelAt(before, p.hz!) }))
    .reduce((a, b) => (b.db > a.db ? b : a), { hz: 0, db: 0 });
  const tradeOff = worst.db >= NOTICEABLE_DB ? ` It would also make ${worst.hz.toFixed(1)} Hz about ${worst.db.toFixed(0)} dB louder.` : '';
  return {
    kind: 'bass', before, after, atHz: hz, changeDb,
    summary: `With them ${formatLength(toM, units)} ${FROM_WALL[axis]}, ${change}${tradeOff}`,
  };
}

function decayPreview(areaM2: number, venue: Venue, before: BandValues): Preview {
  const replaced = WALLS.map((s) => surfaceAlpha(venue, s));
  const after = mapBands((b) => {
    const bare = replaced.reduce((sum, alpha) => sum + alpha[b], 0) / replaced.length;
    return 1 / (1 / before[b] + (areaM2 * (PANEL.alpha[b] - bare)) / (0.161 * volumeM3(venue.room)));
  });
  const mid = (v: BandValues) => ((v[500] + v[1000]) / 2).toFixed(1);
  return {
    kind: 'decay', before, after,
    summary: `Voices and guitars should fade faster, from ${mid(before)} to about ${mid(after)} seconds. Bass at 125 Hz goes from ${before[125].toFixed(1)} to about ${after[125].toFixed(1)} seconds.`,
  };
}

function delaySummary(seats: { beforeMs: number; afterMs: number }[], between: string): string {
  const largest = (key: 'beforeMs' | 'afterMs') => Math.max(...seats.map((s) => Math.abs(s[key])));
  const verb = largest('afterMs') < largest('beforeMs') ? 'fall' : 'go';
  return `The largest gap between ${between} should ${verb} from ${largest('beforeMs').toFixed(1)} ms to ${largest('afterMs').toFixed(1)} ms.`;
}

/** What one delay would do at each seat that was timed. Positive means the left speaker is early. */
export function previewDelay(pairs: PairResult[], { side, ms }: { side: Side; ms: number }): Preview {
  const seats = pairs
    .filter((p) => !p.timing.identical)
    .map((p) => ({ name: p.name, beforeMs: p.timing.offsetMs, afterMs: p.timing.offsetMs - (side === 'left' ? ms : -ms) }));
  if (!seats.length) return none('Time the left and right speakers at a seat to see what this should do.');
  return { kind: 'delay', seats, summary: delaySummary(seats, 'left and right') };
}

function predictedDelay(ms: number, problem: Problem, venue: Venue, analysis: Analysis): Preview {
  const [early, late] = problem.itemIds.map((id) => venue.speakers.find((s) => s.id === id)!);
  const center = audienceCenter(venue);
  const { x0, x1 } = venue.audience;
  const spots = x1 > x0 ? [['Front row', x0], ['Middle', center.x], ['Back row', x1]] as const : [['Middle', center.x]] as const;
  const seats = spots.map(([name, x]) => {
    const seat = { ...center, x };
    const beforeMs = delayMs(distance(early.pos, seat), distance(late.pos, seat), analysis.c);
    return { name, beforeMs, afterMs: beforeMs - ms };
  });
  return { kind: 'delay', seats, summary: delaySummary(seats, `${early.name} and ${late.name}`) };
}

/** Why a fix has no numbers. Guessing here would look more certain than it is. */
function whyNone(fix: Fix, problem: Problem): string {
  if (fix.kind === 'angles') {
    return problem.kind === 'standingWave'
      ? 'There is nothing to preview, because angles don’t remove a bass standing wave.'
      : 'There are no numbers for this. The result depends on the angle and size of the panels, so clap and listen as you adjust them.';
  }
  if (fix.kind === 'materials' && problem.kind !== 'standingWave') {
    return 'There are no numbers for this. The result depends on how much you cover, so clap and listen as you add it.';
  }
  if (fix.kind === 'materials') {
    return 'There are no numbers for this, because the result depends on the product and where it is mounted. Ask the maker for test results at this pitch, then measure again.';
  }
  if (problem.kind === 'timing') return 'Speakers that are level with each other arrive together along the center line, so no delay is needed there.';
  if (problem.kind === 'wallCancellation') return 'There are no numbers for this yet, because the bass prediction doesn’t include the speaker’s own cabinet. Measure before and after instead.';
  return 'There is no suggested spot to preview, so start with the materials instead.';
}

/** What a predicted problem's fix should do, or the reason there is no number. */
export function previewFix(fix: Fix, problem: Problem, input: Venue, analysis: Analysis, units: Units = 'm'): Preview {
  const { venue } = fitToRoom(input);
  if (problem.kind === 'standingWave' && !venue.speakers.some((s) => s.kind !== 'monitor') && fix.kind === 'placement') {
    return none('Add a subwoofer or main speaker to see what this should do.');
  }
  if (problem.kind === 'standingWave' && (fix.eq || fix.move)) return bassPreview(fix, problem, venue, analysis, units);
  if (fix.panelAreaM2 !== undefined) return decayPreview(fix.panelAreaM2, venue, analysis.decay);
  if (fix.delayMs !== undefined) return predictedDelay(fix.delayMs, problem, venue, analysis);
  return none(whyNone(fix, problem));
}
