export type XY = { x: number; y: number | null };

/** Maps a value range onto pixels. Pitch uses even spacing per octave, as we hear it. */
export function scale(from: number, to: number, start: number, end: number, log = false) {
  const share = (v: number) => (log ? Math.log(v / from) / Math.log(to / from) : (v - from) / (to - from));
  return {
    at: (v: number) => start + share(v) * (end - start),
    invert: (px: number) => {
      const s = Math.min(1, Math.max(0, (px - start) / (end - start)));
      return log ? from * (to / from) ** s : from + s * (to - from);
    },
  };
}

/** An SVG line. Breaks wherever a point is missing or `jump` is exceeded. */
export function linePath(points: XY[], x: (v: number) => number, y: (v: number) => number, jump = Infinity): string {
  let last: number | null = null;
  return points
    .map((p) => {
      const joined = last !== null && p.y !== null && Math.abs(p.y - last) <= jump;
      last = p.y;
      return p.y === null ? '' : `${joined ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`;
    })
    .join('');
}

/** Index of the entry closest to a pitch. */
export const nearestIndex = (list: readonly number[], value: number) =>
  list.reduce((best, v, i) => (Math.abs(v - value) < Math.abs(list[best]! - value) ? i : best), 0);

/** Level compared with the average, in words. */
export const relative = (db: number) => {
  const rounded = Math.round(db);
  return rounded === 0 ? 'average level' : `${Math.abs(rounded)} dB ${rounded > 0 ? 'above' : 'below'} average`;
};

/** Pitch labels from 20 Hz to 20 kHz, fewer of them on a narrow screen. */
export const pitchTicks = (width: number) =>
  (width < 480 ? [20, 100, 1000, 10000] : [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]).map((at) => ({
    at,
    text: at >= 1000 ? `${at / 1000}k` : String(at),
  }));
