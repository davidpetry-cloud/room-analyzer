import { absorptionNeededM2, midDecay, schroederHz, volumeM3 } from '../acoustics/decay';
import type { PeakFilter } from '../acoustics/eq';
import type { Band, Venue } from '../acoustics/types';
import { formatArea, type Units } from '../app/units';
import type { PairResult, SeatResult } from '../measure/analyze';
import { FIRST_FALL_S, GRID, median, ringTimes, roughRingTimes, WATERFALL_HZ } from '../measure/curves';
import type { Output, Side } from '../measure/types';
import { FIRE, RIGGER } from './fixes';
import { findDips, LEAST_SEATS, suggestCuts } from './peaks';
import { DECAY_TARGET } from './problems';
import { usablePitches } from './usable';

export type Measurements = { seats: SeatResult[]; pairs: PairResult[] };
export const NO_MEASUREMENTS: Measurements = { seats: [], pairs: [] };

export type Verdict = 'Treatment' | 'Delay' | 'EQ' | 'Leave alone';
export type Finding = {
  id: string;
  verdict: Verdict;
  label: 'Measured' | 'Simulated';
  title: string;
  why: string;
  action: string;
  /** Something free to try before it, unless the prediction says it won't help. */
  first?: string;
  limits: string;
  safety: string[];
  /** The cut, and the speakers it was measured from. */
  eq?: PeakFilter;
  output?: Output;
  delay?: { side: Side; ms: number };
};
type Draft = Omit<Finding, 'label'>;

/** About 34 cm of travel. Smaller differences come and go as people move. */
const ALIGNED_MS = 1;
/** About 17 meters of travel. Farther apart than speakers in one system usually are. */
const SUSPICIOUS_MS = 50;
const BASS_TRAPS_TO_HZ = 177;
const RINGS_LONGER = 1.3;
/** A system that covers this much needs no note about its range. */
const LOW_ENOUGH_HZ = 32;
const HIGH_ENOUGH_HZ = 14000;
const inWords = new Intl.ListFormat('en-US', { type: 'conjunction' });
const BASS_LINGERS = 1.4;
const TREATMENT_SAFETY = [RIGGER, FIRE];

const known = (values: (number | undefined)[]) => values.filter((v): v is number => v !== undefined);
const oneDecimal = (v: number) => Math.round(v * 10) / 10;

/** Average over seats and bands, or undefined when no seat had enough signal. */
export function averageDecay(seats: SeatResult[], bands: Band[]): number | undefined {
  const values = known(seats.flatMap((s) => bands.map((b) => s.decay[b]?.seconds)));
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined;
}

/** A fade must stay this far above the noise before it says anything about ringing. */
const FADE_MARGIN_DB = 6;

/**
 * How long one pitch rings, in the middle seat. `rough` is zero when steady noise could be what lingers.
 * `timed` is accurate, but missing when most seats were too noisy to time.
 */
function ringS(seats: SeatResult[], hz: number): { rough: number; timed: number | undefined } {
  const on = GRID.reduce((best, p, i) => (Math.abs(p - hz) < Math.abs(GRID[best] - hz) ? i : best), 0);
  const at = WATERFALL_HZ.reduce((best, p, i) => (Math.abs(Math.log(p / hz)) < Math.abs(Math.log(WATERFALL_HZ[best] / hz)) ? i : best), 0);
  const rough = seats.map((s) => {
    const seconds = roughRingTimes(s.waterfall)[at];
    const fallDb = (60 * FIRST_FALL_S) / seconds;
    return fallDb <= s.clearDb[on] - FADE_MARGIN_DB ? seconds : 0;
  });
  const timed = known(seats.map((s) => ringTimes(s.waterfall, s.clearDb)[at] ?? undefined));
  return { rough: median(rough), timed: 2 * timed.length > seats.length ? median(timed) : undefined };
}

function decayFindings(seats: SeatResult[], venue: Venue, units: Units): { drafts: Draft[]; notes: string[]; mid: number } {
  const mid = averageDecay(seats, [500, 1000]);
  if (mid === undefined) {
    return {
      drafts: [],
      notes: ['There wasn’t enough signal to read how long sound lingers. Try one step louder, or a quieter room.'],
      mid: midDecay(venue),
    };
  }
  const drafts: Draft[] = [];
  const { minS, maxS, minVolumeM3, maxVolumeM3 } = DECAY_TARGET;
  const volume = volumeM3(venue.room);
  const covered = volume >= minVolumeM3 && volume <= maxVolumeM3 ? '' : ' That study did not cover rooms of this size, so treat it as a rough guide.';
  if (mid > maxS) {
    drafts.push({
      id: 'decay-overall',
      verdict: 'Treatment',
      title: `Sound lingers for ${mid.toFixed(1)} seconds`,
      why: `Words and fast notes blur together. The best-rated venues for amplified music measured ${minS} to ${maxS} seconds.${covered}`,
      action: `Add about ${formatArea(absorptionNeededM2(volume, mid, maxS), units)} of extra absorption, such as thick fabric-covered panels.`,
      limits: 'Panels rarely absorb everything that reaches them, so plan for more panel area than this. The figure uses the room size you entered. EQ can’t shorten how long sound lingers.',
      safety: TREATMENT_SAFETY,
    });
  }
  const bass = averageDecay(seats, [125]);
  if (bass !== undefined && bass > BASS_LINGERS * mid) {
    drafts.push({
      id: 'decay-bass',
      verdict: 'Treatment',
      title: `Bass lingers for ${bass.toFixed(1)} seconds`,
      why: `Low notes last much longer than the rest of the sound (${mid.toFixed(1)} seconds), so bass and kick drum turn muddy.`,
      action: 'Add bass traps in the corners and along the walls. Choose ones rated to absorb much more at 125 Hz than at 1000 Hz.',
      limits: 'Ordinary panels won’t fix this, because they absorb more of the higher pitches.',
      safety: TREATMENT_SAFETY,
    });
  }
  return { drafts, notes: [], mid };
}

function toneFindings(group: SeatResult[], schroeder: number, midS: number): { drafts: Draft[]; notes: string[] } {
  const { output } = group[0];
  const from = output === 'both' ? '' : ` from the ${output} speaker`;
  const curves = group.map((s) => s.levelDb);
  const uncalibrated = group.some((s) => !s.calibrated)
    ? ' Your microphone isn’t calibrated, so part of this could be the microphone. Check by ear.'
    : '';
  const drafts: Draft[] = [];
  const usable = usablePitches(group);
  if (!usable) return { drafts, notes: ['Too few pitches were heard clearly to give EQ advice. Wait for quiet, then repeat.'] };
  const notes = GRID[usable.from] > LOW_ENOUGH_HZ || GRID[usable.to] < HIGH_ENOUGH_HZ
    ? [`Your speakers and microphone cover about ${GRID[usable.from].toFixed(0)} Hz to ${GRID[usable.to].toFixed(0)} Hz here${from}. Pitches outside that were too weak or noisy to judge, so there is no advice about them.`]
    : [];

  for (const eq of suggestCuts(curves, schroeder, usable)) {
    const pitch = `${eq.hz.toFixed(0)} Hz`;
    const ring = ringS(group, eq.hz);
    // Both must agree, so the finer reading can only prevent a false alarm.
    const rings = ring.rough > RINGS_LONGER * midS && (ring.timed ?? Infinity) > RINGS_LONGER * midS;
    if (rings) {
      drafts.push({
        id: `ring-${output}-${eq.hz}`,
        verdict: 'Treatment',
        title: `${pitch} keeps ringing${from}`,
        why:
          ring.timed === undefined
            ? `This pitch keeps sounding after the rest, which takes about ${midS.toFixed(1)} seconds to die away. The room was too noisy to time it.`
            : `This pitch takes ${ring.timed > 10 ? 'more than 10' : `about ${ring.timed.toFixed(1)}`} seconds to die away. The rest of the sound takes about ${midS.toFixed(1)}.`,
        action:
          eq.hz < BASS_TRAPS_TO_HZ
            ? `Fit bass traps tuned to about ${pitch} where the boom is loudest, usually against walls and in corners.`
            : 'Cover hard, facing walls with thick absorbent panels.',
        ...(eq.hz < BASS_TRAPS_TO_HZ && { first: 'Try moving the subwoofer first, because that is free.' }),
        limits: eq.hz < BASS_TRAPS_TO_HZ ? 'Thin foam won’t help at this pitch.' : 'Measure again after each change.',
        safety: TREATMENT_SAFETY,
      });
    }
    drafts.push({
      id: `eq-${output}-${eq.hz}`,
      verdict: 'EQ',
      title: `Boom at ${pitch}${from}`,
      why: 'Most of the seats you measured hear this pitch louder than the ones around it.',
      action: `Cut ${Math.abs(eq.gainDb).toFixed(1)} dB at ${eq.hz} Hz with a Q of ${eq.q}. Then measure again.`,
      limits: `${rings ? 'EQ can’t shorten the ringing, so treat the room first. ' : ''}The cut applies to every seat, including any where the pitch wasn’t too loud.${uncalibrated}`,
      safety: [],
      eq,
      output,
    });
  }

  for (const { hz, shared } of findDips(curves, schroeder, usable)) {
    const pitch = `${hz.toFixed(0)} Hz`;
    drafts.push(
      shared
        ? {
            id: `dip-${output}-${hz.toFixed(0)}`,
            verdict: 'Leave alone',
            title: `Weak spot at ${pitch} in most seats${from}`,
            why: 'The speakers themselves may be weak here, or two of them may be canceling each other.',
            action: 'Don’t boost it. Check the crossover, the polarity, and how far the speakers are from the wall behind them.',
            limits: `Boosting a canceled pitch wastes power and can overload the speaker.${uncalibrated}`,
            safety: [],
          }
        : {
            id: `dip-${output}-${hz.toFixed(0)}`,
            verdict: 'Leave alone',
            title: `Cancellation at ${pitch} in some seats${from}`,
            why: 'Direct and reflected sound cancel each other there. It changes from seat to seat, so it comes from the room, not the speaker.',
            action: 'Don’t boost it with EQ. If it matters, move the speaker or the seat, or treat the nearest hard wall.',
            limits: 'Boosting a canceled pitch wastes power and can overload the speaker.',
            safety: [],
          },
    );
  }
  return { drafts, notes };
}

function delayFindings(pairs: PairResult[]): { drafts: Draft[]; notes: string[] } {
  const notes: string[] = [];
  if (pairs.some((p) => p.timing.identical)) {
    notes.push('Both sides sounded identical. Check that left and right go to different speakers.');
  }
  const real = pairs.filter((p) => !p.timing.identical);
  if (!real.length) return { drafts: [], notes };

  const offset = median(real.map((p) => p.timing.offsetMs));
  const ms = oneDecimal(Math.abs(offset));
  const worst = real.reduce((a, b) => (Math.abs(b.timing.offsetMs - offset) > Math.abs(a.timing.offsetMs - offset) ? b : a));
  const worstMs = oneDecimal(Math.abs(worst.timing.offsetMs - offset));
  if (ms > SUSPICIOUS_MS) {
    notes.push(`The speakers arrive ${ms} ms apart, which is farther than usual. Check the wiring and any delay already set, then measure again.`);
    return { drafts: [], notes };
  }
  if (Math.abs(offset) < ALIGNED_MS) {
    notes.push(
      worstMs < 1
        ? 'The left and right speakers already arrive together.'
        : `On average the left and right speakers already arrive together. At ${worst.name} they are ${worstMs} ms apart, which one delay can’t fix.`,
    );
    return { drafts: [], notes };
  }
  const worstNow = Math.max(...real.map((p) => Math.abs(p.timing.offsetMs)));
  if (worstMs >= worstNow) {
    notes.push('Which speaker arrives first depends on the seat, so one delay would only move the problem. Leave the delay as it is.');
    return { drafts: [], notes };
  }
  const side: Side = offset > 0 ? 'left' : 'right';
  const fits =
    real.length === 1
      ? `This is exact only at ${real[0].name}. If that isn’t on the center line between the speakers, leave the delay alone, because the seat causes the difference.`
      : `At ${worst.name}, where it fits worst, the speakers would still be ${worstMs} ms apart.`;
  return {
    notes,
    drafts: [
      {
        id: 'delay',
        verdict: 'Delay',
        title: `The ${side} speaker arrives ${ms} ms early`,
        why: 'When the same sound arrives twice, some pitches cancel and the sound turns hollow.',
        action: `Add ${ms} ms of delay to the ${side} speaker, on top of any delay it already has.`,
        limits: `${fits} EQ can’t fix a timing problem.`,
        safety: [],
        delay: { side, ms },
      },
    ],
  };
}

const ORDER: Verdict[] = ['Treatment', 'Delay', 'EQ', 'Leave alone'];

/** What the measurements say needs doing, in the order worth trying. */
export function measuredFindings({ seats, pairs }: Measurements, venue: Venue, units: Units = 'm'): { findings: Finding[]; notes: string[] } {
  const drafts: Draft[] = [];
  const notes: string[] = [];
  if (seats.length) {
    const decay = decayFindings(seats, venue, units);
    drafts.push(...decay.drafts);
    notes.push(...decay.notes);
    const schroeder = schroederHz(decay.mid, volumeM3(venue.room));
    const groups = (['both', 'left', 'right'] as const).map((o) => seats.filter((s) => s.output === o)).filter((g) => g.length >= LEAST_SEATS);
    if (!groups.length) notes.push(`Measure at least ${LEAST_SEATS} seats with the same speakers before setting EQ. One seat can mislead.`);
    for (const group of groups) {
      const tone = toneFindings(group, schroeder, decay.mid);
      drafts.push(...tone.drafts);
      notes.push(...tone.notes);
    }
    const processed = seats.filter((s) => s.processed);
    if (processed.length) {
      notes.push(`The computer was changing the microphone’s sound at ${inWords.format(processed.map((s) => s.name))}, so don’t rely on those results. Turn off noise suppression, echo cancellation and automatic gain, then repeat.`);
    }
  }
  if (pairs.length) {
    const delay = delayFindings(pairs);
    drafts.push(...delay.drafts);
    notes.push(...delay.notes);
  }
  const label = [...seats, ...pairs].some((m) => m.source === 'simulated') ? 'Simulated' : 'Measured';
  const findings = ORDER.flatMap((v) => drafts.filter((d) => d.verdict === v)).map((d) => ({ ...d, label }) as Finding);
  return { findings, notes };
}
