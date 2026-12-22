import { absorptionNeededM2, panelAreaM2, surfaceAlpha, surfaceAreaM2, volumeM3 } from '../acoustics/decay';
import type { PeakFilter } from '../acoustics/eq';
import { nullPositions, type Mode } from '../acoustics/modes';
import { delayMs, distance } from '../acoustics/paths';
import { lowResponse } from '../acoustics/response';
import type { BandValues, SurfaceId, Venue } from '../acoustics/types';
import { formatArea, formatLength, type Units } from '../app/units';
import { MATERIALS } from '../data/materials';
import { audienceCenter, bassSource, fitToRoom, modeAxis, SURFACE_NAMES, type Analysis, type Problem } from './problems';

export type FixKind = 'placement' | 'materials' | 'angles' | 'delay' | 'eq';
export type Fix = {
  kind: FixKind;
  recommended: boolean;
  action: string;
  effect: string;
  limits: string;
  safety: string[];
  eq?: PeakFilter;
  delayMs?: number;
  panelAreaM2?: number;
  /** The suggested move that is nearest the stage's middle, for the preview. */
  move?: { axis: 'x' | 'y' | 'z'; toM: number; speakerIds: string[] };
};

export const FIRE = 'Check that materials meet local fire rules for public venues.';
export const RIGGER = 'Have a qualified rigger install anything overhead.';
/** Beyond this depth an ordinary porous absorber stops being practical. */
const MAX_POROUS_DEPTH_M = 0.6;
/** A speaker can reasonably be raised this high. */
const MAX_RAISE_M = 1.2;
/** More cuts than this do more harm to the sound than good. */
const MAX_CUTS = 6;
/** Bottom of the 250 Hz octave band, the lowest where the panel data shows strong absorption. */
const PANEL_FROM_HZ = 177;
const PANEL = MATERIALS.panel_fabric_covered_6pcf!;
const WALLS: readonly SurfaceId[] = ['stageWall', 'backWall', 'leftWall', 'rightWall'];

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const either = (words: string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;

function wavePlacement(mode: Mode, waves: number, venue: Venue, units: Units): Fix {
  const { room, stage, audience } = venue;
  const axis = modeAxis(mode);
  const order = Math.max(...mode.n);
  const subs = venue.speakers.filter((s) => s.kind === 'sub');
  const mains = venue.speakers.filter((s) => s.kind === 'main');
  const speakers = subs.length || !mains.length ? 'subwoofers' : 'speakers';
  const partial = waves > 1 ? `This quiets only one of the ${waves} standing waves at this pitch. ` : '';
  const speakerIds = (subs.length ? subs : mains).map((s) => s.id);
  const placement = {
    kind: 'placement' as const,
    limits: `${partial}Moving speakers can make a neighboring standing wave louder, so move one thing at a time and listen.`,
    safety: [],
  };

  if (axis.name === 'height') {
    const lowest = nullPositions(room.heightM, order)[0]!;
    const height = formatLength(lowest, units);
    const effect = 'Speakers feed this standing wave least from its quiet height.';
    if (lowest > MAX_RAISE_M) {
      return { ...placement, recommended: false, effect, action: `The quiet height is ${height} above the floor. Raising ${speakers} that far is rarely practical, so start with the materials below.` };
    }
    if (speakers === 'speakers') {
      return { ...placement, recommended: false, effect, action: `The quiet height is ${height} above the floor. That is too low for main speakers, which need a clear path over people’s heads, so start with the materials below.` };
    }
    const now = average(subs.map((s) => s.pos.z));
    const verb = !subs.length ? 'Place' : now > lowest ? 'Lower' : 'Raise';
    return {
      ...placement,
      recommended: true,
      effect,
      action: `${verb} the subwoofers so their centers sit about ${height} above the floor.`,
      safety: ['Secure raised speakers so they can’t tip or slide.'],
      ...(subs.length && { move: { axis: 'z' as const, toM: lowest, speakerIds } }),
    };
  }

  const alongLength = axis.name === 'length';
  const wall = SURFACE_NAMES[axis.surfaces[0]];
  const middle = alongLength ? (stage.x0 + stage.x1) / 2 : (stage.y0 + stage.y1) / 2;
  const quiet = nullPositions(alongLength ? room.lengthM : room.widthM, order);
  const free = quiet.filter((m) => !alongLength || m <= audience.x0 || m >= audience.x1);
  const nearest = (spots: number[]) =>
    either(
      [...spots]
        .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
        .slice(0, 3)
        .sort((a, b) => a - b)
        .map((m) => formatLength(m, units)),
    );
  if (!free.length) {
    return {
      ...placement,
      recommended: false,
      action: `The quiet spots, ${nearest(quiet)} from the ${wall}, are inside the audience area, so start with the materials below.`,
      effect: 'Speakers feed this standing wave least from these spots.',
    };
  }
  return {
    ...placement,
    recommended: true,
    action: `${subs.length || mains.length ? 'Move' : 'Place'} the ${speakers} so they sit ${nearest(free)} from the ${wall}.`,
    effect: 'Speakers feed this standing wave least from these spots. Listeners hear it least there too.',
    ...(speakerIds.length && {
      move: { axis: alongLength ? ('x' as const) : ('y' as const), toM: free.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a)), speakerIds },
    }),
  };
}

/** The last answer for each analysis, because every boom on the Fix page asks for the same one. */
const lastPeaks = new WeakMap<Analysis, { from: string; peaks: Map<string, number> }>();

/** How far each standing wave rises above the average level in the middle of the audience, in dB. */
function wavePeaks(venue: Venue, analysis: Analysis): Map<string, number> {
  const source = bassSource(venue);
  const waves = analysis.problems.filter((p) => p.kind === 'standingWave');
  if (!source || !waves.length) return new Map();
  const from = JSON.stringify([venue.room, venue.audience, source.pos]);
  const last = lastPeaks.get(analysis);
  if (last?.from === from) return last.peaks;
  const top = Math.max(analysis.schroederHz, ...waves.map((p) => p.hz! + 5));
  const response = lowResponse(venue.room, analysis.c, analysis.decay[125], source.pos, audienceCenter(venue), top);
  const peaks = new Map(
    waves.map((p) => [p.id, Math.max(...response.filter((r) => Math.abs(r.hz - p.hz!) <= 1).map((r) => r.db))]),
  );
  lastPeaks.set(analysis, { from, peaks });
  return peaks;
}

function standingWaveFixes(problem: Problem, venue: Venue, analysis: Analysis, units: Units): Fix[] {
  const hz = problem.hz!;
  const placements = problem.modes!.map((mode) => wavePlacement(mode, problem.modes!.length, venue, units));
  const placement = placements.find((p) => p.recommended) ?? placements[0]!;

  const depth = analysis.c / hz / 4;
  const surfaces = problem.surfaces.map((s) => SURFACE_NAMES[s]);
  const porous = depth <= MAX_POROUS_DEPTH_M;
  const materials: Fix = {
    kind: 'materials',
    recommended: true,
    action: porous
      ? `Fit thick rockwool or mineral wool panels on the ${either(surfaces)}, with the panel and air gap together about ${formatLength(depth, units)} deep.`
      : `Fit bass traps tuned to about ${hz.toFixed(0)} Hz on the ${either(surfaces)}, where the pressure is highest.`,
    effect: 'Takes energy out of the standing wave, so the note is quieter and stops sooner.',
    limits: porous
      ? 'Shallower panels work less well at this pitch.'
      : `Thin foam won’t help. At this pitch an ordinary absorber works best about ${formatLength(depth, units)} from the surface.`,
    safety: problem.surfaces.includes('ceiling') ? [RIGGER, FIRE] : [FIRE],
  };

  const angles: Fix = {
    kind: 'angles',
    recommended: false,
    action: 'Don’t rely on angled walls or panels for this one.',
    effect: 'Angles shift a bass standing wave to a slightly different pitch. They don’t remove it.',
    limits: 'Angles are useful for flutter echo and harsh reflections instead.',
    safety: [],
  };
  const peaks = wavePeaks(venue, analysis);
  const peak = peaks.get(problem.id);
  if (peak === undefined) return [placement, materials, angles];

  const eq: PeakFilter = {
    hz: Math.round(hz * 10) / 10,
    gainDb: Math.round(clamp(-peak, -12, -3) * 2) / 2,
    q: Math.round(clamp((hz * analysis.decay[125]) / 2.2, 1, 10) * 10) / 10,
  };
  const strongest = [...peaks].filter(([, level]) => level > 0).sort((a, b) => b[1] - a[1]).slice(0, MAX_CUTS);
  const worthwhile = strongest.some(([id]) => id === problem.id);
  const caution =
    peak <= 0
      ? 'With the speakers where they are, this pitch shouldn’t stand out in the middle of the audience, so a cut would mostly thin the bass. '
      : worthwhile
        ? ''
        : `${MAX_CUTS} stronger pitches come first, and more cuts than that thin the sound. `;
  return [
    placement,
    materials,
    angles,
    {
      kind: 'eq',
      recommended: worthwhile,
      action: `Cut ${eq.hz} Hz by ${Math.abs(eq.gainDb)} dB with a narrow band (Q ${eq.q}).`,
      effect: 'Puts less energy into the standing wave.',
      limits: `${caution}The cut also applies where the bass wasn’t booming. Nearby standing waves can shift the real peak by a few Hz, so measure the room before using this.`,
      safety: [],
      eq,
    },
  ];
}

function wallFixes(problem: Problem, analysis: Analysis, units: Units): Fix[] {
  const walls = either(problem.surfaces.map((s) => SURFACE_NAMES[s]));
  const panelsReach = problem.hz! >= PANEL_FROM_HZ;
  return [
    {
      kind: 'placement',
      recommended: true,
      action: `Move these speakers within ${formatLength(analysis.c / 1200, units)} of the ${walls}, or more than ${formatLength(analysis.c / 160, units)} away.`,
      effect: 'Pushes the cancellation above 300 Hz, where it is easier to absorb, or below 40 Hz, where most mains don’t play.',
      limits: 'Don’t EQ this. Boosting a canceled pitch wastes power and can overload the speaker.',
      safety: [],
    },
    {
      kind: 'materials',
      recommended: panelsReach,
      action: panelsReach
        ? `Cover the ${walls} beside the speakers with fabric-covered rockwool panels.`
        : `Absorbent panels on the ${walls} would need to be about ${formatLength(problem.values.distanceM!, units)} deep to reach this pitch. That would fill the gap the speakers sit in.`,
      effect: panelsReach ? 'Weakens the bounce that causes the cancellation.' : 'Moving the speakers works better here.',
      limits: 'Shallower panels only clean up higher pitches.',
      safety: [FIRE],
    },
  ];
}

function flutterFixes(problem: Problem): Fix[] {
  const names = problem.surfaces.map((s) => SURFACE_NAMES[s]);
  const overhead = problem.surfaces.includes('ceiling') ? [RIGGER] : [];
  return [
    {
      kind: 'materials',
      recommended: true,
      action: `Cover part of the ${either(names)} with absorbent panels or heavy curtains. Treating one of the two is enough.`,
      effect: 'Stops the sound bouncing back and forth.',
      limits: 'Spread the panels out. Bare areas facing each other can still flutter.',
      safety: [...overhead, FIRE],
    },
    {
      kind: 'angles',
      recommended: true,
      action: `Fit angled panels on the ${either(names)}, so the two surfaces no longer face each other squarely.`,
      effect: 'Sends each bounce somewhere new instead of straight back.',
      limits: 'No confirmed published angle was found, so none is given. Start small, clap, and adjust until the flutter stops.',
      safety: overhead,
    },
  ];
}

function echoFixes(problem: Problem): Fix[] {
  const surface = problem.surfaces[0]!;
  const overhead = surface === 'ceiling' ? [RIGGER] : [];
  return [
    {
      kind: 'materials',
      recommended: true,
      action: `Cover the ${SURFACE_NAMES[surface]} with thick absorbent panels or heavy draped curtains.`,
      effect: 'Makes the echo quiet enough to blend in.',
      limits: 'Thin material only dulls the echo’s high notes.',
      safety: [...overhead, FIRE],
    },
    {
      kind: 'angles',
      recommended: true,
      action: `Fit angled panels on the ${SURFACE_NAMES[surface]} that send sound away from the audience, ideally toward something soft.`,
      effect: 'Keeps the echo from coming straight back to listeners.',
      limits: 'The sound still ends up somewhere, so check the new spot for echoes.',
      safety: overhead,
    },
  ];
}

function decayFixes(problem: Problem, venue: Venue, units: Units): Fix[] {
  const { decayS, targetS, bandHz } = problem.values as { decayS: number; targetS: number; bandHz: number };
  const entered =
    venue.knownDecayS === undefined
      ? ''
      : ' You entered the decay time yourself, so adding panels here won’t change the prediction until you clear it.';
  const materials: Fix = {
    kind: 'materials',
    recommended: true,
    action: 'Add bass traps and deeper absorbers. The walls already absorb as much as ordinary panels would.',
    effect: `Brings the decay closer to ${targetS.toFixed(1)} seconds.`,
    limits: `EQ can’t shorten how long sound lingers.${entered}`,
    safety: [RIGGER, FIRE],
  };
  if (bandHz === 125) {
    return [
      {
        ...materials,
        action: 'Add bass traps in the corners and along the walls. Choose ones rated to absorb much more at 125 Hz than at 1000 Hz.',
        effect: 'Shortens the bass without making voices and cymbals sound dull.',
        limits: `Ordinary panels won’t fix this. They absorb more of the higher pitches, so the bass still outlasts the rest. ${materials.limits}`,
      },
    ];
  }

  const inBand = (alpha: BandValues) => (alpha[500] + alpha[1000]) / 2;
  const replaced = average(WALLS.map((s) => inBand(surfaceAlpha(venue, s))));
  if (inBand(PANEL.alpha) - replaced <= 0.05) return [materials];

  const area = panelAreaM2(absorptionNeededM2(volumeM3(venue.room), decayS, targetS), inBand(PANEL.alpha), replaced);
  const available = WALLS.reduce((sum, s) => sum + surfaceAreaM2(venue.room, s), 0);
  return [
    {
      ...materials,
      action: `Add about ${formatArea(area, units)} of fabric-covered rockwool panels on the walls and ceiling.`,
      effect: `Brings the decay down from ${decayS.toFixed(1)} to about ${targetS.toFixed(1)} seconds.`,
      limits: `${area > available ? 'That is more than all four walls can hold, so use the ceiling and curtains too. ' : ''}Spread the panels over several surfaces. ${materials.limits}`,
      panelAreaM2: area,
    },
  ];
}

function timingFixes(problem: Problem, venue: Venue, analysis: Analysis): Fix[] {
  const gap = problem.values.delayMs!;
  const [early, late] = problem.itemIds.map((id) => venue.speakers.find((s) => s.id === id)!);
  const center = audienceCenter(venue);
  const errorAt = (x: number) => {
    const seat = { ...center, x };
    return Math.abs(delayMs(distance(early!.pos, seat), distance(late!.pos, seat), analysis.c) - gap).toFixed(1);
  };
  const { x0, x1 } = venue.audience;
  const seats =
    x1 > x0
      ? `Lines up exactly only in the middle. It is off by ${errorAt(x0)} ms in the front row and ${errorAt(x1)} ms at the back.`
      : 'Lines up exactly only at one spot.';
  return [
    {
      kind: 'placement',
      recommended: true,
      action: `If you can, move ${early!.name} level with ${late!.name}.`,
      effect: 'Lines the speakers up for more seats than delay can.',
      limits: 'Not always possible with fixed or delayed speaker positions.',
      safety: [],
    },
    {
      kind: 'delay',
      recommended: true,
      action: `Delay ${early!.name} by ${gap.toFixed(1)} ms in your mixer or speaker processor.`,
      effect: `${early!.name} and ${late!.name} reach the middle of the audience together.`,
      limits: seats,
      safety: [],
      delayMs: gap,
    },
  ];
}

/** Ways to fix a problem, always in the same order: placement, materials, angles, delay, EQ. */
export function fixesFor(problem: Problem, input: Venue, analysis: Analysis, units: Units = 'm'): Fix[] {
  const { venue } = fitToRoom(input);
  switch (problem.kind) {
    case 'standingWave':
      return standingWaveFixes(problem, venue, analysis, units);
    case 'wallCancellation':
      return wallFixes(problem, analysis, units);
    case 'flutter':
      return flutterFixes(problem);
    case 'lateEcho':
      return echoFixes(problem);
    case 'longDecay':
      return decayFixes(problem, venue, units);
    case 'timing':
      return timingFixes(problem, venue, analysis);
  }
}
