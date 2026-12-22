/** Mono audio from the microphone, from -1 to 1. */
export type Recording = { samples: Float32Array; sampleRate: number };
export type Side = 'left' | 'right';
export type Output = Side | 'both';

/** Peak playback levels in dB below full scale. Only the user moves up, one step at a time. */
export const LEVELS_DBFS = [-40, -34, -28, -22, -16, -10] as const;

export type SweepShape = { fromHz: number; toHz: number; seconds: number };
export const SWEEP: SweepShape = { fromHz: 20, toHz: 20000, seconds: 6 };
/** Short marker played before and after a pair of sweeps, to reveal clock drift. */
export const CHIRP: SweepShape = { fromHz: 500, toHz: 8000, seconds: 0.25 };
