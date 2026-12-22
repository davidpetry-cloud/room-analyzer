import { roomModes, signedPressure } from './modes';
import type { Room, Vec3 } from './types';

export type Point = { hz: number; db: number };

const STEP_HZ = 0.25;

/**
 * Predicted bass from every source together at one point: the sum of the room's standing waves, each
 * damped according to the decay time. Levels share one arbitrary reference, so two results from the
 * same room and number of sources can be compared.
 */
export function lowLevels(room: Room, c: number, decayS: number, sources: readonly Vec3[], listener: Vec3, maxHz: number): Point[] {
  return lowLevelsAt(room, c, decayS, sources, [listener], maxHz)[0];
}

/** `lowLevels` at many points. Each wave's shape over pitch is the same everywhere, so it is worked out once. */
export function lowLevelsAt(room: Room, c: number, decayS: number, sources: readonly Vec3[], listeners: readonly Vec3[], maxHz: number): Point[][] {
  const modes = roomModes(room, c, 1.5 * maxHz).map((m) => ({
    square: m.hz ** 2,
    width: 2.2 / decayS, // fn / Q
    weights: listeners.map((at) => 2 ** m.n.filter((n) => n > 0).length * sources.reduce((sum, p) => sum + signedPressure(m.n, room, p), 0) * signedPressure(m.n, room, at)),
  }));
  modes.push({ square: 0, width: 0, weights: listeners.map(() => sources.length) });

  const steps = Math.max(0, Math.floor((maxHz - 20) / STEP_HZ));
  const result: Point[][] = listeners.map(() => []);
  const re = new Float64Array(listeners.length);
  const im = new Float64Array(listeners.length);
  for (let i = 0; i <= steps; i++) {
    const hz = 20 + i * STEP_HZ;
    re.fill(0);
    im.fill(0);
    for (const { square, width, weights } of modes) {
      const x = square - hz * hz;
      const y = hz * width;
      const d = x * x + y * y;
      const [across, along] = [x / d, y / d];
      for (let k = 0; k < weights.length; k++) {
        re[k] += weights[k] * across;
        im[k] -= weights[k] * along;
      }
    }
    result.forEach((points, k) => points.push({ hz, db: 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-30) }));
  }
  return result;
}

/** The same prediction for one source, with average power at 0 dB. */
export function lowResponse(room: Room, c: number, decayS: number, source: Vec3, listener: Vec3, maxHz: number): Point[] {
  const points = lowLevels(room, c, decayS, [source], listener, maxHz);
  const average = 10 * Math.log10(points.reduce((sum, p) => sum + 10 ** (p.db / 10), 0) / points.length);
  return points.map((p) => ({ hz: p.hz, db: p.db - average }));
}
