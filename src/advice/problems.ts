import { decayTimes, midDecay, schroederHz, surfaceAlpha, volumeM3 } from '../acoustics/decay';
import { modePressure, roomModes, speedOfSound, type Mode } from '../acoustics/modes';
import { delayMs, distance, firstReflections, wallCancellationHz } from '../acoustics/paths';
import type { BandValues, Rect, Room, Speaker, SurfaceId, Vec3, Venue } from '../acoustics/types';
import { INSTRUMENTS } from '../data/instruments';
import { instrumentsAt, nearestNote } from './notes';

export type Severity = 'High' | 'Medium' | 'Low';
export type ProblemKind = 'standingWave' | 'wallCancellation' | 'flutter' | 'lateEcho' | 'longDecay' | 'timing';
export type Problem = {
  id: string;
  kind: ProblemKind;
  severity: Severity;
  title: string;
  cause: string;
  who: string;
  confidence: 'Estimate';
  hz?: number;
  modes?: Mode[];
  note?: string;
  instruments: string[];
  surfaces: SurfaceId[];
  itemIds: string[];
  values: Record<string, number>;
};
export type Analysis = {
  problems: Problem[];
  warnings: string[];
  decay: BandValues;
  schroederHz: number;
  c: number;
};

/**
 * Decay range of the best-rated rock and pop halls from 1000 to 6000 m³.
 * Source: abstract of Adelman-Larsen, Thompson and Gade, "Suitable reverberation times for halls
 * for rock and pop music", J. Acoust. Soc. Am. 127(1), 2010.
 */
export const DECAY_TARGET = { minS: 0.6, maxS: 1.2, minVolumeM3: 1000, maxVolumeM3: 6000 };

export const SURFACE_NAMES: Record<SurfaceId, string> = {
  floor: 'floor',
  ceiling: 'ceiling',
  stageWall: 'upstage wall',
  backWall: 'rear house wall',
  leftWall: 'house left wall',
  rightWall: 'house right wall',
};

const LOWEST_HZ = 20;
const MAX_WAVES = 12;
/** At this level below its peak, a standing wave no longer stands out. */
const QUIET_DB = -10;
const AXES = [
  { name: 'length', surfaces: ['stageWall', 'backWall'] },
  { name: 'width', surfaces: ['leftWall', 'rightWall'] },
  { name: 'height', surfaces: ['floor', 'ceiling'] },
] as const satisfies readonly { name: string; surfaces: readonly SurfaceId[] }[];

export const modeAxis = (mode: Mode) => AXES[mode.n.findIndex((n) => n > 0)]!;
const list = (words: string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const db = (ratio: number) => Math.max(-60, 20 * Math.log10(ratio));

const inside = (p: Vec3, r: Room) =>
  p.x >= 0 && p.x <= r.lengthM && p.y >= 0 && p.y <= r.widthM && p.z >= 0 && p.z <= r.heightM;

function clip<T extends Rect>(area: T, room: Room): T {
  const x = (v: number) => Math.min(Math.max(v, 0), room.lengthM);
  const y = (v: number) => Math.min(Math.max(v, 0), room.widthM);
  return { ...area, x0: x(area.x0), x1: x(area.x1), y0: y(area.y0), y1: y(area.y1) };
}
const sameArea = (a: Rect, b: Rect) => a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;

/** Removes anything outside the room, so the calculations only see what can exist. */
export function fitToRoom(venue: Venue): { venue: Venue; warnings: string[] } {
  const { room } = venue;
  const warnings: string[] = [];
  const keep = <T extends { pos: Vec3 }>(items: T[], name: (item: T) => string) =>
    items.filter((item) => {
      if (inside(item.pos, room)) return true;
      warnings.push(`${name(item)} is outside the room, so it isn’t included.`);
      return false;
    });
  const speakers = keep(venue.speakers, (s) => s.name);
  const instruments = keep(venue.instruments, (i) => INSTRUMENTS[i.instrumentId]!.label);
  const stage = clip(venue.stage, room);
  const audience = clip(venue.audience, room);
  if (!sameArea(stage, venue.stage)) warnings.push('The stage extends past the walls. Only the part inside the room is used.');
  if (!sameArea(audience, venue.audience)) {
    warnings.push('The audience area extends past the walls. Only the part inside the room is used.');
  }
  return { venue: { ...venue, speakers, instruments, stage, audience }, warnings };
}

function earHeight(venue: Venue): number {
  return Math.min(venue.audience.earHeightM, venue.room.heightM);
}

/** Middle of the audience, or of the room when no audience area is set. */
export function audienceCenter(venue: Venue): Vec3 {
  const { x0, x1, y0, y1 } = venue.audience;
  const z = earHeight(venue);
  if (x1 <= x0 || y1 <= y0) return { x: venue.room.lengthM / 2, y: venue.room.widthM / 2, z };
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z };
}

/** The speaker that feeds the room's bass: the first subwoofer, or else the first main. */
export function bassSource(venue: Venue): Speaker | undefined {
  return venue.speakers.find((s) => s.kind === 'sub') ?? venue.speakers.find((s) => s.kind === 'main');
}

export function audienceGrid(venue: Venue): Vec3[] {
  const { x0, x1, y0, y1 } = venue.audience;
  if (x1 <= x0 || y1 <= y0) return [audienceCenter(venue)];
  const z = earHeight(venue);
  return Array.from({ length: 24 }, (_, i) => ({
    x: x0 + (((i % 6) + 0.5) * (x1 - x0)) / 6,
    y: y0 + ((Math.floor(i / 6) + 0.5) * (y1 - y0)) / 4,
    z,
  }));
}

type Scored = { problem: Problem; score: number };

function standingWaves(venue: Venue, c: number, limitHz: number, bandwidthHz: number): Scored[] {
  const { room } = venue;
  const groups: Mode[][] = [];
  for (const mode of roomModes(room, c, limitHz)) {
    if (mode.kind !== 'axial' || mode.hz < LOWEST_HZ) continue;
    const last = groups.at(-1);
    if (last && mode.hz - last[0]!.hz <= 0.1) last.push(mode);
    else groups.push([mode]);
  }
  const grid = audienceGrid(venue);
  const center = audienceCenter(venue);
  const sources = [...venue.speakers, ...venue.instruments].map((s) => s.pos);

  return groups.map((modes, i) => {
    const hz = modes[0]!.hz;
    const instruments = instrumentsAt(hz, venue);
    const neighbors = [groups[i - 1], groups[i + 1]].filter((g) => g && Math.abs(g[0]!.hz - hz) <= bandwidthHz);
    const stacked = modes.length > 1 || neighbors.length > 0;
    const driven = modes.some((m) => sources.some((p) => modePressure(m, room, p) >= 0.7));
    const heard = Math.max(
      ...modes.map((m) => grid.filter((p) => db(modePressure(m, room, p)) >= -3).length / grid.length),
    );
    const loudestDb = Math.max(...modes.flatMap((m) => grid.map((p) => db(modePressure(m, room, p)))));
    const audienceDb = Math.max(...modes.map((m) => db(modePressure(m, room, center))));
    const score =
      1 + (instruments.length > 0 ? 2 : 0) + Number(stacked) + Number(driven) + Number(heard >= 0.5);

    const axes = modes.map(modeAxis);
    const surfaces = axes.flatMap((a) => [...a.surfaces]);
    const note = nearestNote(hz).name;
    const between = list(axes.map((a) => `between the ${SURFACE_NAMES[a.surfaces[0]]} and ${SURFACE_NAMES[a.surfaces[1]]}`));
    const trigger = instruments.length
      ? ` ${list(instruments.map((x) => x.label))} can set it off around ${note}.`
      : ' No instrument on stage plays this note, but recorded music can set it off.';
    const extra = stacked ? ' Another standing wave sits at almost the same pitch, which makes it stronger.' : '';
    const loudest = `loudest next to the ${list(surfaces.map((s) => SURFACE_NAMES[s]))}`;
    const who =
      heard >= 0.5
        ? `At least half the audience hears it strongly. It is ${loudest}.`
        : heard > 0
          ? `Part of the audience hears it strongly and others hear it less. It is ${loudest}.`
          : loudestDb > QUIET_DB
            ? `The audience hears it, but not at its strongest. It is ${loudest}.`
            : `Mostly quiet at audience ear height. It is ${loudest}.`;
    return {
      score,
      problem: {
        id: `wave-${modes.map((m) => m.n.join('')).join('-')}`,
        kind: 'standingWave',
        severity: score >= 4 ? 'High' : score >= 2 ? 'Medium' : 'Low',
        title: `Boom at ${hz.toFixed(1)} Hz`,
        cause: `Sound builds up ${between}.${trigger}${extra}`,
        who,
        confidence: 'Estimate',
        hz,
        modes,
        note,
        instruments: instruments.map((x) => x.id),
        surfaces,
        itemIds: [],
        values: { audienceDb, audienceShare: heard },
      },
    };
  });
}

function nearestWall(room: Room, p: Vec3): { surface: SurfaceId; distanceM: number } {
  const walls: { surface: SurfaceId; distanceM: number }[] = [
    { surface: 'stageWall', distanceM: p.x },
    { surface: 'backWall', distanceM: room.lengthM - p.x },
    { surface: 'leftWall', distanceM: p.y },
    { surface: 'rightWall', distanceM: room.widthM - p.y },
  ];
  return walls.reduce((best, wall) => (wall.distanceM < best.distanceM ? wall : best));
}

function wallCancellations(venue: Venue, c: number): Problem[] {
  const groups = new Map<string, { hz: number; distanceM: number; speakers: Speaker[]; surfaces: SurfaceId[] }>();
  for (const speaker of venue.speakers.filter((s) => s.kind === 'main')) {
    const { surface, distanceM } = nearestWall(venue.room, speaker.pos);
    const hz = wallCancellationHz(distanceM, c);
    if (hz < 40 || hz > 300) continue;
    const key = distanceM.toFixed(2);
    const group = groups.get(key) ?? { hz, distanceM, speakers: [], surfaces: [] };
    group.speakers.push(speaker);
    if (!group.surfaces.includes(surface)) group.surfaces.push(surface);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ hz, distanceM, speakers, surfaces }) => ({
    id: `wall-${speakers.map((s) => s.id).join('+')}`,
    kind: 'wallCancellation',
    severity: 'Medium',
    title: `Missing sound near ${hz.toFixed(0)} Hz`,
    cause: `Sound from ${list(speakers.map((s) => s.name))} bounces off the ${list(surfaces.map((s) => SURFACE_NAMES[s]))} and cancels part of itself.`,
    who: 'Listeners in front of these speakers. The exact pitch changes from seat to seat.',
    confidence: 'Estimate',
    hz,
    instruments: [],
    surfaces,
    itemIds: speakers.map((s) => s.id),
    values: { distanceM },
  }));
}

function flutterEchoes(venue: Venue, c: number): Problem[] {
  const { lengthM, widthM, heightM } = venue.room;
  const spacing = [lengthM, widthM, heightM];
  return AXES.flatMap(({ surfaces }, i): Problem[] => {
    const hard = surfaces.every((s) => {
      const alpha = surfaceAlpha(venue, s);
      return (alpha[1000] + alpha[2000]) / 2 < 0.1;
    });
    if (!hard) return [];
    const repeatMs = (2 * spacing[i]! * 1000) / c;
    const names = surfaces.map((s) => SURFACE_NAMES[s]);
    return [
      {
        id: `flutter-${surfaces[0]}`,
        kind: 'flutter',
        severity: 'Medium',
        title: `Flutter echo between the ${names.join(' and ')}`,
        cause: `Both surfaces are hard and face each other, so claps and drum hits repeat about every ${repeatMs.toFixed(0)} ms.`,
        who: 'Anyone standing between these surfaces, most of all on sharp sounds.',
        confidence: 'Estimate',
        instruments: [],
        surfaces: [...surfaces],
        itemIds: [],
        values: { repeatMs },
      },
    ];
  });
}

function lateEchoes(venue: Venue, c: number): Problem[] {
  const listener = audienceCenter(venue);
  const worst = new Map<SurfaceId, { extraMs: number; levelDb: number; speakers: Speaker[] }>();
  for (const speaker of venue.speakers.filter((s) => s.kind === 'main')) {
    for (const r of firstReflections(venue.room, c, speaker.pos, listener)) {
      const absorbed = Math.min(surfaceAlpha(venue, r.surface)[1000], 0.999);
      const levelDb = r.relativeDb + 10 * Math.log10(1 - absorbed);
      if (r.extraMs <= 50 || levelDb < -10) continue;
      const found = worst.get(r.surface) ?? { extraMs: r.extraMs, levelDb, speakers: [] };
      found.speakers.push(speaker);
      if (levelDb > found.levelDb) Object.assign(found, { extraMs: r.extraMs, levelDb });
      worst.set(r.surface, found);
    }
  }
  return [...worst].map(([surface, { extraMs, levelDb, speakers }]) => ({
    id: `echo-${surface}`,
    kind: 'lateEcho',
    severity: 'High',
    title: `Echo from the ${SURFACE_NAMES[surface]}`,
    cause: `Sound from ${list(speakers.map((s) => s.name))} bounces back ${extraMs.toFixed(0)} ms late and only ${Math.abs(levelDb).toFixed(0)} dB quieter, so it is heard as a separate echo.`,
    who: 'The middle of the audience. Speech and drums suffer most.',
    confidence: 'Estimate',
    instruments: [],
    surfaces: [surface],
    itemIds: speakers.map((s) => s.id),
    values: { extraMs, levelDb },
  }));
}

function longDecays(venue: Venue, decay: BandValues): Problem[] {
  const mid = midDecay(venue);
  const { maxS, minVolumeM3, maxVolumeM3 } = DECAY_TARGET;
  const volume = volumeM3(venue.room);
  const covered =
    volume >= minVolumeM3 && volume <= maxVolumeM3 ? '' : ' That study did not cover rooms of this size, so treat it as a rough guide.';
  const problems: Problem[] = [];
  if (mid > maxS) {
    problems.push({
      kind: 'longDecay',
      confidence: 'Estimate',
      instruments: [],
      surfaces: [],
      itemIds: [],
      id: 'decay-overall',
      severity: mid > 1.8 ? 'High' : 'Medium',
      title: `Sound lingers for ${mid.toFixed(1)} seconds`,
      cause: `The room has too little soft material. The best-rated venues for amplified music measured ${DECAY_TARGET.minS} to ${maxS} seconds.${covered}`,
      who: 'Everyone. Words and fast notes blur together.',
      values: { decayS: mid, targetS: maxS, bandHz: 1000 },
    });
  }
  if (decay[125] > 1.2 * mid) {
    problems.push({
      kind: 'longDecay',
      confidence: 'Estimate',
      instruments: [],
      surfaces: [],
      itemIds: [],
      id: 'decay-bass',
      severity: decay[125] > 1.8 && mid > maxS ? 'High' : 'Medium',
      title: `Bass lingers for ${decay[125].toFixed(1)} seconds`,
      cause: `Low notes last much longer than the rest of the sound (${mid.toFixed(1)} seconds), because thin soft materials barely absorb bass.`,
      who: 'Everyone. Bass and kick drum turn muddy.',
      values: { decayS: decay[125], targetS: 1.2 * mid, bandHz: 125 },
    });
  }
  return problems;
}

function timingGaps(venue: Venue, c: number): Problem[] {
  const listener = audienceCenter(venue);
  const speakers = venue.speakers
    .filter((s) => s.kind !== 'monitor')
    .map((speaker) => ({ speaker, distanceM: distance(speaker.pos, listener) }))
    .sort((a, b) => b.distanceM - a.distanceM);
  return speakers.flatMap(({ speaker, distanceM }): Problem[] => {
    // Subs are timed against the farthest main, and mains against the farthest speaker of any kind.
    const last = speakers.find((s) => speaker.kind === 'main' || s.speaker.kind === 'main');
    if (!last) return [];
    const gap = delayMs(distanceM, last.distanceM, c);
    if (gap <= 1) return [];
    return [
      {
        id: `timing-${speaker.id}`,
        kind: 'timing',
        severity: 'Medium',
        title: `${speaker.name} arrives ${gap.toFixed(1)} ms early`,
        cause: `${speaker.name} is closer to the audience than ${last.speaker.name}, so the two overlap out of step and cancel some pitches.`,
        who: 'The middle of the audience. Other seats have a different time gap.',
        confidence: 'Estimate',
        instruments: [],
        surfaces: [],
        itemIds: [speaker.id, last.speaker.id],
        values: { delayMs: gap },
      },
    ];
  });
}

/** Finds the same problem again after the venue changed, so a selection can stay on it. */
export function followProblem(previous: Problem, problems: Problem[]): Problem | undefined {
  const same = problems.find((p) => p.id === previous.id);
  if (same) return same;
  const waves = new Set(previous.modes?.map((m) => m.n.join()));
  const related = problems.filter(
    (p) =>
      p.kind === previous.kind &&
      (p.modes?.some((m) => waves.has(m.n.join())) || p.itemIds.some((id) => previous.itemIds.includes(id))),
  );
  // When a pair of speakers splits up, the one whose pitch changed is the one being moved.
  return related.find((p) => p.kind === 'wallCancellation' && p.hz !== previous.hz) ?? related[0];
}

/** Flags a decay time typed in for a different room. */
function decayMismatch(venue: Venue): string[] {
  const { knownDecayS, ...unknown } = venue;
  if (knownDecayS === undefined) return [];
  const estimate = midDecay(unknown);
  if (estimate < 2 * knownDecayS && estimate > knownDecayS / 2) return [];
  return [
    `The ${knownDecayS} s decay time you entered is far from the ${estimate.toFixed(1)} s these surfaces suggest. If it belongs to another room, clear it under Room.`,
  ];
}

export const RANK: Record<Severity, number> = { High: 0, Medium: 1, Low: 2 };

/** Finds the likely sound problems in a venue, most serious first. */
export function analyze(input: Venue): Analysis {
  const { venue, warnings } = fitToRoom(input);
  if (venue.irregular) warnings.unshift('This room isn’t a simple box, so treat these results as rough guidance.');
  warnings.push(...decayMismatch(venue));
  const c = speedOfSound(venue.temperatureC);
  const decay = decayTimes(venue);
  const limitHz = schroederHz(midDecay(venue), volumeM3(venue.room));

  const waves = standingWaves(venue, c, limitHz, 2.2 / decay[125]).sort((a, b) => b.score - a.score);
  if (waves.length > MAX_WAVES) {
    warnings.push(`Showing the ${MAX_WAVES} strongest standing waves of ${waves.length}.`);
  }
  const others = [
    ...wallCancellations(venue, c),
    ...flutterEchoes(venue, c),
    ...lateEchoes(venue, c),
    ...longDecays(venue, decay),
    ...timingGaps(venue, c),
  ].map((problem) => ({ problem, score: 0 }));

  const problems = [...waves.slice(0, MAX_WAVES), ...others]
    .sort(
      (a, b) =>
        RANK[a.problem.severity] - RANK[b.problem.severity] ||
        b.score - a.score ||
        (a.problem.hz ?? Infinity) - (b.problem.hz ?? Infinity),
    )
    .map((s) => s.problem);
  return { problems, warnings, decay, schroederHz: limitHz, c };
}
