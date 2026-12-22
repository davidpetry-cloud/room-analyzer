/** Mono audio from the microphone, from -1 to 1. */
export type Recording = { samples: Float32Array; sampleRate: number };
export type Side = 'left' | 'right';
export type Output = Side | 'both';

/** Peak playback levels in dB below full scale. Only the user moves up, one step at a time. */
export const LEVELS_DBFS = [-40, -34, -28, -22, -16, -10] as const;

export type SweepShape = { fromHz: number; toHz: number; seconds: number };
export const SWEEP: SweepShape = { fromHz: 20, toHz: 20000, seconds: 6 };
/** Short marker played before, between and after a pair of sweeps, to reveal clock drift and stutters. */
export const CHIRP: SweepShape = { fromHz: 500, toHz: 8000, seconds: 0.25 };
/** Marker played before and after a seat's sweep. It starts low, so a subwoofer can play it too. */
export const MARKER: SweepShape = { fromHz: 40, toHz: 8000, seconds: 0.5 };
