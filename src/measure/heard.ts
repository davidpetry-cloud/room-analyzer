import { bandLevels, GRID, median } from './curves';

/** A pitch must stand this far above everything that isn't the sweep before the app gives advice about it. */
export const CLEAR_DB = 10;
/** Pitches a third of an octave apart. Shorter gaps than this don't split a range. */
const SMALL_GAP = 8;
/** An octave and a half. Even a subwoofer covers this much. */
const LEAST_RUN = 36;
const MOST_CLEAR_DB = 99;
const GUARD_S = 0.1;

/**
 * How far each pitch on GRID stands above the noise, in dB.
 * Lining a recording up with the sweep puts the room's answer in the first `kept` samples. Talking, hum and hiss
 * don't follow the sweep, so they spread evenly over the rest, which shows how much of them is in the answer.
 */
export function clearness(lined: Float64Array, kept: number, sweepLength: number, sampleRate: number): number[] {
  const answer = bandLevels(lined.subarray(0, kept), sampleRate, GRID, 24);
  // The last moments hold the soft lead-in of the direct sound, so they aren't noise.
  const rest = bandLevels(lined.subarray(kept, lined.length - Math.round(GUARD_S * sampleRate)), sampleRate, GRID, 24);
  const share = 10 * Math.log10(kept / sweepLength);
  return answer.map((db, i) => Math.min(MOST_CLEAR_DB, Math.max(-MOST_CLEAR_DB, db - rest[i] - share)));
}

/** First and last position of the longest stretch that passes, ignoring small gaps. */
export function longestRun(passes: readonly boolean[]): [number, number] | null {
  let best: [number, number] | null = null;
  let start = -1;
  let last = -1;
  passes.forEach((ok, i) => {
    if (!ok) return;
    if (start < 0 || i - last > SMALL_GAP) start = i;
    last = i;
    if (!best || last - start > best[1] - best[0]) best = [start, last];
  });
  return best;
}

/** False when a recording holds no sign of the sweep, such as people talking while the speakers are off. */
export function sweepWasHeard(clearDb: readonly number[]): boolean {
  const run = longestRun(clearDb.map((_, i) => median(clearDb.slice(Math.max(0, i - 4), i + 5)) >= CLEAR_DB));
  return run !== null && run[1] - run[0] >= LEAST_RUN;
}
