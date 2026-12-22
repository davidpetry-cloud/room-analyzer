import { convolve } from './fft';
import { resample } from './impulse';
import type { Timeline } from './signals';
import type { Recording, Side } from './types';

/** A made-up room with known properties, for tests and for the sample measurements. */
export type SimRoom = {
  delayMs: number;
  /** 0 means no lingering sound at all. */
  decayS: number;
  modes?: { hz: number; gainDb: number; decayS: number }[];
  echo?: { ms: number; gainDb: number };
  seed: number;
};

/** Repeatable bell-curve noise with an average size of 1. */
export function seededNoise(seed: number): () => number {
  let state = seed >>> 0;
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return () => Math.sqrt(-2 * Math.log(uniform() + 1e-12)) * Math.cos(2 * Math.PI * uniform());
}

/** Natural log of 1000, the amplitude ratio of a 60 dB decay. */
const LN_1000 = Math.log(1000);
const TAIL_STARTS_S = 0.005;

function addClick(x: Float64Array, position: number, gain: number) {
  const whole = Math.floor(position);
  for (let i = Math.max(0, whole - 15); i <= Math.min(x.length - 1, whole + 16); i++) {
    const d = i - position;
    const sinc = Math.abs(d) < 1e-9 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
    x[i] += gain * sinc * (0.5 + 0.5 * Math.cos((Math.PI * d) / 16));
  }
}

export function simulatedImpulse(room: SimRoom, sampleRate: number, seconds: number): Float64Array {
  const x = new Float64Array(Math.round(seconds * sampleRate));
  const start = (room.delayMs / 1000) * sampleRate;
  addClick(x, start, 1);
  if (room.echo) addClick(x, start + (room.echo.ms / 1000) * sampleRate, 10 ** (room.echo.gainDb / 20));
  if (room.decayS > 0) {
    const noise = seededNoise(room.seed);
    // Scaled so the lingering sound carries as much energy as the direct sound.
    const gain = Math.sqrt((2 * LN_1000) / (sampleRate * room.decayS));
    for (let i = Math.ceil(start + TAIL_STARTS_S * sampleRate); i < x.length; i++) {
      x[i] += gain * noise() * Math.exp((-LN_1000 * (i - start)) / sampleRate / room.decayS);
    }
  }
  for (const { hz, gainDb, decayS } of room.modes ?? []) {
    const fall = LN_1000 / decayS;
    const gain = (10 ** (gainDb / 20) * 2 * Math.SQRT2 * fall) / sampleRate;
    for (let i = Math.ceil(start); i < x.length; i++) {
      const t = (i - start) / sampleRate;
      x[i] += gain * Math.sin(2 * Math.PI * hz * t) * Math.exp(-fall * t);
    }
  }
  return x;
}

export type SimConditions = { noise: number; driftPpm: number; seed: number };

/** What a microphone would record while a timeline plays, with each side heard through its own room. */
export function simulateRecording(t: Timeline, rooms: Record<Side, SimRoom>, { noise, driftPpm, seed }: SimConditions): Recording {
  const { sampleRate } = t;
  let sum: Float64Array = new Float64Array(t.left.length);
  for (const side of ['left', 'right'] as const) {
    if (!t[side].some((v) => v !== 0)) continue;
    const room = rooms[side];
    const longest = Math.max(room.decayS, ...(room.modes ?? []).map((m) => m.decayS));
    const heard = convolve(t[side], simulatedImpulse(room, sampleRate, room.delayMs / 1000 + Math.max(0.1, 1.5 * longest)));
    for (let i = 0; i < sum.length; i++) sum[i] += heard[i];
  }
  if (driftPpm !== 0) sum = resample(sum, 1 + driftPpm * 1e-6);
  const hiss = seededNoise(seed);
  return { sampleRate, samples: Float32Array.from(sum, (v) => v + (noise === 0 ? 0 : noise * hiss())) };
}
