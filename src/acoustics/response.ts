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
  const modes = roomModes(room, c, 1.5 * maxHz).map((m) => ({
    square: m.hz ** 2,
    width: 2.2 / decayS, // fn / Q
    weight:
      2 ** m.n.filter((n) => n > 0).length * sources.reduce((sum, p) => sum + signedPressure(m.n, room, p), 0) * signedPressure(m.n, room, listener),
  }));
  modes.push({ square: 0, width: 0, weight: sources.length });

  const steps = Math.max(0, Math.floor((maxHz - 20) / STEP_HZ));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const hz = 20 + i * STEP_HZ;
    let re = 0;
    let im = 0;
    for (const { square, width, weight } of modes) {
      const x = square - hz * hz;
      const y = hz * width;
      const d = x * x + y * y;
      re += (weight * x) / d;
      im -= (weight * y) / d;
    }
    return { hz, db: 10 * Math.log10(re * re + im * im + 1e-30) };
  });
}

/** The same prediction for one source, with average power at 0 dB. */
export function lowResponse(room: Room, c: number, decayS: number, source: Vec3, listener: Vec3, maxHz: number): Point[] {
  const points = lowLevels(room, c, decayS, [source], listener, maxHz);
  const average = 10 * Math.log10(points.reduce((sum, p) => sum + 10 ** (p.db / 10), 0) / points.length);
  return points.map((p) => ({ hz: p.hz, db: p.db - average }));
}
