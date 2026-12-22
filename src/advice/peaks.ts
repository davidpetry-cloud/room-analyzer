import type { PeakFilter } from '../acoustics/eq';
import { averageLevels, GRID, median } from '../measure/curves';
import type { Usable } from './usable';

/** One seat's false peaks look just like real ones, so advice needs agreement between seats. */
export const LEAST_SEATS = 3;
/** Narrow cuts are safe at least this high. Above it, or the Schroeder frequency, only broad ones are. */
const NARROW_TO_HZ = 200;
const MOST_CUTS = 6;
const MOST_DB = 12;
const LEAST_PEAK_DB = 4;
const LEAST_IN_SEAT_DB = 3;
const LEAST_DIP_DB = 8;
const MOST_DIPS = 2;
const AGREE = 2 / 3;
const OCTAVE = 24;
/** Points this close (a third of an octave) count as the same peak. */
const SAME_PEAK = 8;

type Seat = readonly number[];

function smooth(levelDb: Seat, reach: number): number[] {
  return levelDb.map((_, i) => averageLevels(levelDb.slice(Math.max(0, i - reach), i + reach + 1).map((v) => [v]))[0]);
}

/** How far each pitch stands out from its own neighborhood: fine detail in the bass, broad shape above. */
function standout(levelDb: Seat, narrowTo: number): number[] {
  const fine = smooth(levelDb, 1);
  const broad = smooth(levelDb, 4);
  const shape = GRID.map((hz, i) => (hz <= narrowTo ? fine[i] : broad[i]));
  return shape.map((v, i) => v - median(shape.slice(Math.max(0, i - OCTAVE), i + OCTAVE + 1)));
}

const nearestPitch = (hz: number) => GRID.reduce((best, v, i) => (Math.abs(v - hz) < Math.abs(GRID[best] - hz) ? i : best), 0);
const share = (seats: number[][], test: (seat: number[]) => boolean) => seats.filter(test).length / seats.length;
const around = (seat: number[], i: number) => seat.slice(Math.max(0, i - 2), i + 3);

/** Cuts for peaks that most seats share and heard clearly. Never boosts. */
export function suggestCuts(seats: Seat[], schroederHz: number, { from, to, clear }: Usable): PeakFilter[] {
  if (seats.length < LEAST_SEATS) return [];
  const narrowTo = Math.max(schroederHz, NARROW_TO_HZ);
  const each = seats.map((s) => standout(s, narrowTo));
  const all = standout(averageLevels(seats), narrowTo);

  const peaks = all
    .map((height, i) => ({ height, i }))
    .filter(({ height, i }) => i > 0 && i < all.length - 1 && height >= LEAST_PEAK_DB && height >= all[i - 1] && height > all[i + 1])
    .filter(({ i }) => i >= from && i <= to && clear[i - 1] && clear[i] && clear[i + 1])
    .filter(({ i }) => share(each, (s) => Math.max(...around(s, i)) >= LEAST_IN_SEAT_DB) >= AGREE)
    .sort((a, b) => b.height - a.height);
  const kept: typeof peaks = [];
  for (const p of peaks) if (kept.length < MOST_CUTS && kept.every((k) => Math.abs(k.i - p.i) >= SAME_PEAK)) kept.push(p);

  return kept.map(({ height, i }) => {
    let low = i;
    let high = i;
    while (low > 0 && all[low] > height / 2) low--;
    while (high < all.length - 1 && all[high] > height / 2) high++;
    const q = GRID[i] / (GRID[high] - GRID[low]);
    const sharpest = GRID[i] <= narrowTo ? 10 : 3;
    return {
      hz: Math.round(GRID[i] * 10) / 10,
      gainDb: -Math.round(Math.min(MOST_DB, height) * 10) / 10,
      q: Math.round(Math.min(sharpest, Math.max(1, q)) * 10) / 10,
    };
  });
}

/** Whether a pitch stands out as loud, or undefined when the seats couldn't hear it well enough to say. */
export function isLoud(seats: Seat[], schroederHz: number, { from, to, clear }: Usable, hz: number): boolean | undefined {
  const i = nearestPitch(hz);
  if (i < from || i > to || !clear[i]) return undefined;
  return Math.max(...around(standout(averageLevels(seats), Math.max(schroederHz, NARROW_TO_HZ)), i)) >= LEAST_PEAK_DB;
}

export type Dip = { hz: number; shared: boolean };

/** The deepest dips inside the range the speakers cover, and whether most seats share them. Cancellations by the room move from seat to seat. */
export function findDips(seats: Seat[], schroederHz: number, { from, to }: Usable): Dip[] {
  if (seats.length < LEAST_SEATS) return [];
  const narrowTo = Math.max(schroederHz, NARROW_TO_HZ);
  const each = seats.map((s) => standout(s, narrowTo));
  const all = standout(averageLevels(seats), narrowTo);
  const dips = each
    .flatMap((s) => s.map((height, i) => ({ height, i })).filter(({ height, i }) => i > Math.max(0, from) && i < Math.min(s.length - 1, to) && height <= -LEAST_DIP_DB && height <= s[i - 1] && height < s[i + 1]))
    .sort((a, b) => a.height - b.height);
  const kept: typeof dips = [];
  for (const d of dips) if (kept.length < MOST_DIPS && kept.every((k) => Math.abs(k.i - d.i) >= SAME_PEAK)) kept.push(d);
  return kept.map(({ i }) => ({ hz: GRID[i], shared: Math.min(...around(all, i)) <= -LEAST_PEAK_DB && share(each, (s) => Math.min(...around(s, i)) <= -LEAST_IN_SEAT_DB) >= AGREE }));
}
