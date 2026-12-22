import { averageLevels, GRID, median } from '../measure/curves';
import { CLEAR_DB, longestRun } from '../measure/heard';

/** Speakers count as playing a pitch while its octave stays within this of the middle level. */
const COVERS_DB = 10;
const HALF_OCTAVE = 12;
const MOST_AGREE = 2 / 3;

export type Usable = {
  /** First and last positions on GRID that the speakers and microphone cover. */
  from: number;
  to: number;
  /** Pitches most seats heard clearly above the noise. */
  clear: boolean[];
};

type Heard = { levelDb: readonly number[]; clearDb: readonly number[] };

/** Which pitches a group of seats can support advice about. Null when there are none. */
export function usablePitches(seats: readonly Heard[]): Usable | null {
  const clear = GRID.map((_, i) => seats.filter((s) => s.clearDb[i] >= CLEAR_DB).length >= MOST_AGREE * seats.length);
  const average = averageLevels(seats.map((s) => s.levelDb));
  const middle = median(average);
  const octave = average.map((_, i) => averageLevels(average.slice(Math.max(0, i - HALF_OCTAVE), i + HALF_OCTAVE + 1).map((v) => [v]))[0]);
  const run = longestRun(clear.map((ok, i) => ok && octave[i] >= middle - COVERS_DB));
  return run && { from: run[0], to: run[1], clear };
}
