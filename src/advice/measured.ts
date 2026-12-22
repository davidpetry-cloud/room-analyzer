import { absorptionNeededM2, midDecay, schroederHz, volumeM3 } from '../acoustics/decay';
import type { PeakFilter } from '../acoustics/eq';
import type { Band, Venue } from '../acoustics/types';
import { formatArea, type Units } from '../app/units';
import type { PairResult, SeatResult } from '../measure/analyze';
import { median } from '../measure/curves';
import type { Side } from '../measure/types';
import { FIRE, RIGGER } from './fixes';
import { findDips, LEAST_SEATS, suggestCuts } from './peaks';
import { DECAY_TARGET } from './problems';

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
  limits: string;
  safety: string[];
  eq?: PeakFilter;
  delay?: { side: Side; ms: number };
};
type Draft = Omit<Finding, 'label'>;

const ALIGNED_MS = 0.1;
/** About 17 meters of travel. Farther apart than speakers in one system usually are. */
const SUSPICIOUS_MS = 50;
const BASS_TRAPS_TO_HZ = 177;
const RINGS_LONGER = 1.3;
const BASS_LINGERS = 1.4;
const TREATMENT_SAFETY = [RIGGER, FIRE];

const known = (values: (number | undefined)[]) => values.filter((v): v is number => v !== undefined);
const oneDecimal = (v: number) => Math.round(v * 10) / 10;

/** Average over seats and bands, or undefined when no seat had enough signal. */
function averageDecay(seats: SeatResult[], bands: Band[]): number | undefined {
  const values = known(seats.flatMap((s) => bands.map((b) => s.decay[b]?.seconds)));
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined;
}

/** How long one pitch rings, from how far it fell in the first 300 ms after the direct sound. */
function ringS(seats: SeatResult[], hz: number): number {
  const later = 6;
  return median(
    seats.map(({ waterfall: { hz: pitches, db, stepMs } }) => {
      const at = pitches.reduce((best, p, i) => (Math.abs(Math.log(p / hz)) < Math.abs(Math.log(pitches[best] / hz)) ? i : best), 0);
      return (60 * later * (stepMs / 1000)) / Math.max(0.1, db[0][at] - db[later][at]);
    }),
  );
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

function toneFindings(group: SeatResult[], schroeder: number, midS: number): Draft[] {
  const { output } = group[0];
  const from = output === 'both' ? '' : ` from the ${output} speaker`;
  const curves = group.map((s) => s.levelDb);
  const uncalibrated = group.some((s) => !s.calibrated)
    ? ' Your microphone isn’t calibrated, so part of this could be the microphone. Check by ear.'
    : '';
  const drafts: Draft[] = [];

  for (const eq of suggestCuts(curves, schroeder)) {
    const pitch = `${eq.hz.toFixed(0)} Hz`;
    const ring = ringS(group, eq.hz);
    const rings = ring > RINGS_LONGER * midS;
    if (rings) {
      drafts.push({
        id: `ring-${output}-${eq.hz}`,
        verdict: 'Treatment',
        title: `${pitch} keeps ringing${from}`,
        why: `This pitch takes about ${ring.toFixed(1)} seconds to die away. The rest of the sound takes about ${midS.toFixed(1)}.`,
        action:
          eq.hz < BASS_TRAPS_TO_HZ
            ? `Fit bass traps tuned to about ${pitch} where the boom is loudest, usually against walls and in corners. Try moving the subwoofer first, because that is free.`
            : 'Cover hard, facing walls with thick absorbent panels.',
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
    });
  }

  for (const { hz, everySeat } of findDips(curves, schroeder)) {
    const pitch = `${hz.toFixed(0)} Hz`;
    drafts.push(
      everySeat
        ? {
            id: `dip-${output}-${hz.toFixed(0)}`,
            verdict: 'Leave alone',
            title: `Weak spot at ${pitch} in every seat${from}`,
            why: 'The speakers themselves may be weak here, or two of them may be cancelling each other.',
            action: 'Don’t boost it. Check the crossover, the polarity, and how far the speakers are from the wall behind them.',
            limits: `Boosting a cancelled pitch wastes power and can overload the speaker.${uncalibrated}`,
            safety: [],
          }
        : {
            id: `dip-${output}-${hz.toFixed(0)}`,
            verdict: 'Leave alone',
            title: `Cancellation at ${pitch} in some seats${from}`,
            why: 'Direct and reflected sound cancel each other there. It changes from seat to seat, so it comes from the room, not the speaker.',
            action: 'Don’t boost it with EQ. If it matters, move the speaker or the seat, or treat the nearest hard wall.',
            limits: 'Boosting a cancelled pitch wastes power and can overload the speaker.',
            safety: [],
          },
    );
  }
  return drafts;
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
  const side: Side = offset > 0 ? 'left' : 'right';
  const fits =
    real.length === 1
      ? `This is exact only at ${real[0].name}. Measure more seats to see how well it fits them.`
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
    for (const group of groups) drafts.push(...toneFindings(group, schroeder, decay.mid));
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
