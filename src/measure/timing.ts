import { averageLevels, GRID, levels } from './curves';
import { combineSpectra, powerOfTwo } from './fft';
import { clearness, sweepWasHeard } from './heard';
import { deconvolve, firstArrival, refinePeak, resample } from './impulse';
import { sweep, type Timeline } from './signals';
import { CHIRP, SWEEP, type Recording } from './types';

export type PairTiming =
  | {
      ok: true;
      /** Positive when the right speaker arrives later. */
      offsetMs: number;
      driftPpm: number;
      /** Both sides sounded the same, so they are probably the same speaker. */
      identical: boolean;
    }
  | { ok: false; reason: 'noChirp' | 'drift' | 'subwoofer' | 'oneSide' };

const CHIRP_STANDS_OUT = 8;
/** Quieter than this is rounding error, not sound. */
const FAINTEST = 1e-6;
/** Real clocks stay well within this. More would let the same stutter in both sweeps pass for drift. */
const MOST_DRIFT_PPM = 250;
/** Steady drift spaces the chirps evenly. A difference larger than this between the two halves is a stutter. */
const MOST_JUMP_MS = 0.1;
const SUB_GAP_DB = 25;
const SAME_SPOT_MS = 0.02;
const SAME_SOUND = 0.95;

/** Where a known sound best matches a recording, or null when nothing stands out. */
function find(recorded: Float32Array, sound: Float64Array): number | null {
  const match = combineSpectra(recorded, sound, powerOfTwo(recorded.length + sound.length), (ar, ai, br, bi, _, out) => {
    out[0] = ar * br + ai * bi;
    out[1] = ai * br - ar * bi;
  });
  const last = recorded.length - sound.length;
  let best = 0;
  let energy = 0;
  for (let i = 0; i < last; i++) {
    if (Math.abs(match[i]) > Math.abs(match[best])) best = i;
    energy += match[i] ** 2;
  }
  const typical = Math.sqrt(energy / Math.max(1, last));
  const soundEnergy = sound.reduce((sum, v) => sum + v * v, 0);
  const heard = Math.abs(match[best]) / soundEnergy > FAINTEST && Math.abs(match[best]) >= CHIRP_STANDS_OUT * typical;
  return heard ? refinePeak(match, best) : null;
}

/** True when a speaker plays no treble. Without treble, its arrival can't be timed. */
function lacksTreble(impulse: Float64Array, sampleRate: number): boolean {
  const db = levels(impulse, sampleRate);
  const average = (from: number, to: number) => averageLevels(db.slice(from, to).map((v) => [v]))[0];
  let loudestOctave = -Infinity;
  for (let i = 0; i + 24 <= db.length; i++) loudestOctave = Math.max(loudestOctave, average(i, i + 24));
  const treble = average(GRID.findIndex((hz) => hz >= 1000), GRID.findIndex((hz) => hz >= 4000));
  return loudestOctave - treble > SUB_GAP_DB;
}

/** How alike two responses are from their first arrivals on, from -1 to 1. */
function likeness(a: Float64Array, b: Float64Array, atA: number, atB: number, length: number): number {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < length; i++) {
    const x = a[Math.round(atA) + i] ?? 0;
    const y = b[Math.round(atB) + i] ?? 0;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb || 1);
}

/** Compares when two speakers arrive, inside one continuous recording. */
export function pairTiming({ samples, sampleRate }: Recording, { marks }: Timeline): PairTiming {
  const chirp = sweep(sampleRate, CHIRP);
  const hear = (mark: string, until: number) => {
    const from = marks[mark] - marks.chirp1;
    const at = find(samples.subarray(from, until), chirp);
    return at === null ? null : from + at;
  };
  const first = hear('chirp1', marks.left);
  const middle = hear('middle', marks.right);
  const last = hear('chirp2', samples.length);
  if (first === null || middle === null || last === null) return { ok: false, reason: 'noChirp' };

  // The chirps were played a known time apart. Any difference is the two clocks disagreeing.
  const ratio = (last - first) / (marks.chirp2 - marks.chirp1);
  const driftPpm = (1 / ratio - 1) * 1e6;
  const expected = first + (marks.middle - marks.chirp1) * ratio;
  const jumpMs = (Math.abs(middle - expected) / sampleRate) * 1000;
  if (Math.abs(driftPpm) > MOST_DRIFT_PPM || jumpMs > MOST_JUMP_MS) return { ok: false, reason: 'drift' };
  const steady = Math.abs(driftPpm) < 0.1 ? samples : resample(samples, ratio);

  const played = sweep(sampleRate, SWEEP);
  const slot = marks.middle - marks.left;
  const kept = slot - played.length;
  const lined = [marks.left, marks.right].map((from) => deconvolve(steady.subarray(from, from + slot), played, sampleRate));
  if (!lined.every((side) => sweepWasHeard(clearness(side, kept, played.length, sampleRate)))) return { ok: false, reason: 'oneSide' };
  const [left, right] = lined.map((side) => side.slice(0, kept));
  if (lacksTreble(left, sampleRate) || lacksTreble(right, sampleRate)) return { ok: false, reason: 'subwoofer' };

  const atLeft = firstArrival(left);
  const atRight = firstArrival(right);
  const offsetMs = ((atRight - atLeft) / sampleRate) * 1000;
  const identical =
    Math.abs(offsetMs) < SAME_SPOT_MS && likeness(left, right, atLeft, atRight, Math.round(0.2 * sampleRate)) > SAME_SOUND;
  return { ok: true, offsetMs, driftPpm, identical };
}
