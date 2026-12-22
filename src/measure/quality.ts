import type { Timeline } from './signals';
import { SWEEP, type Recording } from './types';

export type QualityIssue = 'silent' | 'clipped' | 'noisy' | 'oneSide' | 'unheard' | 'lost';

const CLIP_LEVEL = 0.99;
const CLIP_RUN = 3;
/** Below this, simulated rooms gave no reliable decay above 500 Hz. */
export const LEAST_SIGNAL_DB = 15;

function rms(x: Float32Array): number {
  let energy = 0;
  for (const v of x) energy += v * v;
  return Math.sqrt(energy / Math.max(1, x.length));
}

function clips(x: Float32Array): boolean {
  let run = 0;
  for (const v of x) {
    run = Math.abs(v) >= CLIP_LEVEL ? run + 1 : 0;
    if (run >= CLIP_RUN) return true;
  }
  return false;
}

/** Exact silence this long never comes from an open microphone. */
const GAP_S = 0.02;
/** Sound can take this long to get through the computer, so silence before it proves nothing. */
const LATENCY_S = 1;

/** A gap that ends is a stutter in the computer. One that lasts is a muted microphone. */
function findGap(x: Float32Array, least: number): 'lost' | 'silent' | null {
  let run = 0;
  let stuttered = false;
  for (const v of x) {
    if (v !== 0 && run >= least) stuttered = true;
    run = v === 0 ? run + 1 : 0;
  }
  if (run >= least) return 'silent';
  return stuttered ? 'lost' : null;
}

/** The smallest amount of sound browsers handle at once. */
const BLOCK = 128;

/** True when the same bit of sound comes twice in a row, exactly. The noise in a real microphone never repeats. */
function repeats(x: Float32Array): boolean {
  let same = 0;
  let varied = false;
  for (let i = BLOCK; i < x.length; i++) {
    if (x[i] !== x[i - BLOCK]) {
      same = 0;
      varied = false;
      continue;
    }
    same++;
    // A muted moment is one unchanging value, which isn't a repeat.
    if (x[i] !== x[i - 1]) varied = true;
    if (same >= BLOCK && varied) return true;
  }
  return false;
}

/** Checks each sweep against the silence before the first sound. */
export function checkQuality(
  { samples, sampleRate }: Recording,
  { marks }: Timeline,
  sweeps: string[],
): { ok: true; signalToNoiseDb: number } | { ok: false; reason: QualityIssue } {
  if (!samples.some((v) => v !== 0)) return { ok: false, reason: 'silent' };
  if (clips(samples)) return { ok: false, reason: 'clipped' };
  const noise = rms(samples.subarray(0, Math.min(...Object.values(marks))));
  const length = Math.round(SWEEP.seconds * sampleRate);
  // A microphone that is digitally silent between sounds would divide by zero, so treat that as a very quiet room.
  const above = sweeps.map((mark) => 20 * Math.log10(rms(samples.subarray(marks[mark], marks[mark] + length)) / Math.max(noise, 1e-6)));
  const heard = above.filter((db) => db >= LEAST_SIGNAL_DB).length;
  if (heard === 0) return { ok: false, reason: 'noisy' };
  if (heard < above.length) return { ok: false, reason: 'oneSide' };
  for (const mark of sweeps) {
    const gap = findGap(samples.subarray(marks[mark] + Math.round(LATENCY_S * sampleRate), marks[mark] + length), GAP_S * sampleRate);
    if (gap) return { ok: false, reason: gap };
  }
  if (repeats(samples.subarray(marks[sweeps[0]]))) return { ok: false, reason: 'lost' };
  return { ok: true, signalToNoiseDb: Math.min(...above) };
}
