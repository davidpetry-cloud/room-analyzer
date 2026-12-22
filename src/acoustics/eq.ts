export type PeakFilter = { hz: number; gainDb: number; q: number };

/** Gain of a parametric EQ band (RBJ peaking biquad) at one frequency. */
export function peakGainDb({ hz, gainDb, q }: PeakFilter, atHz: number, sampleRate: number): number {
  const a = 10 ** (gainDb / 40);
  const w0 = (2 * Math.PI * hz) / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const w = (2 * Math.PI * atHz) / sampleRate;
  const magnitude = (c0: number, c1: number, c2: number) =>
    Math.hypot(c0 + c1 * Math.cos(w) + c2 * Math.cos(2 * w), c1 * Math.sin(w) + c2 * Math.sin(2 * w));
  const mid = -2 * Math.cos(w0);
  return 20 * Math.log10(magnitude(1 + alpha * a, mid, 1 - alpha * a) / magnitude(1 + alpha / a, mid, 1 - alpha / a));
}
