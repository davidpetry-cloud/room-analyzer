import { fft, powerOfTwo } from './fft';

/** 24 points per octave from 20 Hz to just under 20 kHz. */
export const GRID: readonly number[] = Array.from({ length: 240 }, (_, i) => 20 * 2 ** (i / 24));

/** Long enough to tell neighboring points apart at 20 Hz. */
const FINEST_HZ = 0.4;

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Average power around each pitch, in dB. */
export function bandLevels(x: Float64Array, sampleRate: number, pitches: readonly number[], perOctave: number): number[] {
  const size = powerOfTwo(Math.max(x.length, sampleRate / FINEST_HZ));
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(x);
  fft(re, im);
  const half = size / 2;
  const running = new Float64Array(half + 1);
  for (let i = 0; i < half; i++) running[i + 1] = running[i] + re[i] ** 2 + im[i] ** 2;
  const edge = 2 ** (1 / (2 * perOctave));
  return pitches.map((hz) => {
    const from = Math.min(half - 1, Math.max(1, Math.floor(((hz / edge) * size) / sampleRate)));
    const to = Math.min(half, Math.max(from + 1, Math.ceil((hz * edge * size) / sampleRate)));
    return 10 * Math.log10((running[to] - running[from]) / (to - from) + 1e-30);
  });
}

/** Frequency response on GRID. Relative levels: the middle value is 0 dB. */
export function levels(impulse: Float64Array, sampleRate: number): number[] {
  const db = bandLevels(impulse, sampleRate, GRID, 24);
  const middle = median(db);
  return db.map((v) => v - middle);
}

/** Combines seats by power, so a loud seat counts for more than a quiet one. */
export function averageLevels(seats: readonly (readonly number[])[]): number[] {
  return seats[0].map((_, i) => 10 * Math.log10(seats.reduce((sum, s) => sum + 10 ** (s[i] / 10), 0) / seats.length));
}

const PHASE_BEFORE_S = 0.005;
const PHASE_AFTER_S = 0.1;
const TOO_WEAK_DB = -20;

/** Phase in degrees on GRID, with travel time removed. Null where the signal is too weak to trust. */
export function phase(impulse: Float64Array, arrival: number, sampleRate: number, levelDb: readonly number[]): (number | null)[] {
  const from = Math.max(0, Math.floor(arrival - PHASE_BEFORE_S * sampleRate));
  const to = Math.min(impulse.length, Math.ceil(arrival + PHASE_AFTER_S * sampleRate));
  const part = Float64Array.from({ length: Math.max(0, to - from) }, (_, i) => {
    const after = (from + i - arrival) / (PHASE_AFTER_S * sampleRate);
    return impulse[from + i] * (after <= 0 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, after)));
  });
  return GRID.map((hz, g) => {
    if (levelDb[g] < TOO_WEAK_DB) return null;
    const step = (2 * Math.PI * hz) / sampleRate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < part.length; i++) {
      const angle = step * (from + i - arrival);
      re += part[i] * Math.cos(angle);
      im -= part[i] * Math.sin(angle);
    }
    return (Math.atan2(im, re) * 180) / Math.PI;
  });
}

/** How the sound left in the room changes over time. Each slice starts 50 ms after the one before. */
export type Waterfall = { stepMs: 50; hz: number[]; db: number[][] };
export const SLICES = 16;
const STEP_MS = 50;
export const WATERFALL_HZ: number[] = Array.from({ length: 60 }, (_, i) => Math.round(2000 * 2 ** (i / 6)) / 100);

export function waterfall(impulse: Float64Array, arrival: number, sampleRate: number): Waterfall {
  const raw = Array.from({ length: SLICES }, (_, k) => {
    const from = Math.round(arrival + ((k * STEP_MS) / 1000) * sampleRate) - (k === 0 ? Math.round(0.001 * sampleRate) : 0);
    return bandLevels(impulse.subarray(Math.max(0, from)), sampleRate, WATERFALL_HZ, 6);
  });
  const loudest = Math.max(...raw[0]);
  return { stepMs: STEP_MS, hz: WATERFALL_HZ, db: raw.map((slice) => slice.map((v) => v - loudest)) };
}

/** Slices in the first 300 ms. */
const FIRST_SLICES = 6;
export const FIRST_FALL_S = (FIRST_SLICES * STEP_MS) / 1000;

/**
 * Seconds each waterfall pitch would take to fall 60 dB, going by its first 300 ms. This is a rough guide that still
 * works in noise. Other sound interferes at first, so one reading can be a third too long or too short.
 */
export function roughRingTimes({ db, stepMs }: Waterfall): number[] {
  return db[0].map((start, i) => (60 * FIRST_SLICES * (stepMs / 1000)) / Math.max(0.1, start - db[FIRST_SLICES][i]));
}

/** The same 5 to 35 dB range as T30. The first 5 dB is where other sound interferes most. */
const RING_FROM_DB = 5;
const RING_TO_DB = 35;
/** Closer to the noise than this, a fade looks longer than it is. */
const RING_NOISE_DB = 15;
const LEAST_RING_DB = 15;
const LEAST_POINTS = 3;
const SLOWEST_DB_PER_S = 0.3;

/** Seconds each waterfall pitch takes to fall 60 dB, or null where noise is too close to tell. `clearDb` is on GRID. */
export function ringTimes({ hz, db, stepMs }: Waterfall, clearDb: readonly number[]): (number | null)[] {
  return hz.map((_, i) => {
    // Waterfall pitches are every fourth point on GRID.
    const clear = median(clearDb.slice(Math.max(0, 4 * i - 2), 4 * i + 3));
    const lowest = Math.min(RING_TO_DB, clear - RING_NOISE_DB);
    if (lowest < LEAST_RING_DB) return null;
    const fallen = db.map((slice) => db[0][i] - slice[i]);
    let from = Math.max(0, fallen.findIndex((v) => v >= RING_FROM_DB));
    let to = from;
    while (to < fallen.length && fallen[to] <= lowest) to++;
    if (to - from < LEAST_POINTS) from = 0;
    to = Math.max(to, from + 2);
    const part = fallen.slice(from, to);
    const middle = (part.length - 1) / 2;
    const mean = part.reduce((sum, v) => sum + v, 0) / part.length;
    const slope = part.reduce((sum, v, k) => sum + (k - middle) * (v - mean), 0) / part.reduce((sum, _v, k) => sum + (k - middle) ** 2, 0);
    return 60 / Math.max(SLOWEST_DB_PER_S, slope / (stepMs / 1000));
  });
}
