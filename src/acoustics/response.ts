import { roomModes, signedPressure } from './modes';
import type { Room, Vec3 } from './types';

export type Point = { hz: number; db: number };

const STEP_HZ = 0.25;

/**
 * Predicted bass response between two points: the sum of the room's standing waves, each damped
 * according to the decay time. Levels are relative, with average power at 0 dB.
 */
export function lowResponse(room: Room, c: number, decayS: number, source: Vec3, listener: Vec3, maxHz: number): Point[] {
  const modes = roomModes(room, c, 1.5 * maxHz).map((m) => ({
    square: m.hz ** 2,
    width: 2.2 / decayS, // fn / Q
    weight:
      2 ** m.n.filter((n) => n > 0).length * signedPressure(m.n, room, source) * signedPressure(m.n, room, listener),
  }));
  modes.push({ square: 0, width: 0, weight: 1 });

  const steps = Math.max(0, Math.floor((maxHz - 20) / STEP_HZ));
  const powers = Array.from({ length: steps + 1 }, (_, i) => {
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
    return { hz, power: re * re + im * im };
  });
  const average = powers.reduce((sum, p) => sum + p.power, 0) / powers.length;
  return powers.map((p) => ({ hz: p.hz, db: 10 * Math.log10(p.power / average) }));
}
