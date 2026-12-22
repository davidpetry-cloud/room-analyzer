import type { Room, SurfaceId, Vec3 } from './types';

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Delay that lets sound from the farther source catch up with the nearer one. */
export function delayMs(nearM: number, farM: number, c: number): number {
  return ((farM - nearM) / c) * 1000;
}

export type Reflection = { surface: SurfaceId; extraMs: number; relativeDb: number };

/** First bounce off each surface, found by mirroring the source. Level counts distance only, not absorption. */
export function firstReflections(room: Room, c: number, source: Vec3, listener: Vec3): Reflection[] {
  const direct = Math.max(distance(source, listener), 0.01);
  const mirrored: [SurfaceId, Vec3][] = [
    ['floor', { ...source, z: -source.z }],
    ['ceiling', { ...source, z: 2 * room.heightM - source.z }],
    ['stageWall', { ...source, x: -source.x }],
    ['backWall', { ...source, x: 2 * room.lengthM - source.x }],
    ['leftWall', { ...source, y: -source.y }],
    ['rightWall', { ...source, y: 2 * room.widthM - source.y }],
  ];
  return mirrored.map(([surface, image]) => {
    const path = distance(image, listener);
    return { surface, extraMs: delayMs(direct, path, c), relativeDb: 20 * Math.log10(direct / path) };
  });
}

/** Lowest frequency cancelled when sound bounces off a wall this far behind the speaker. */
export function wallCancellationHz(distanceM: number, c: number): number {
  return c / (4 * distanceM);
}

/** Frequencies cancelled when two equal sounds arrive this far apart. */
export function combNulls(offsetMs: number, count: number): number[] {
  return Array.from({ length: count }, (_, k) => ((2 * k + 1) * 1000) / (2 * offsetMs));
}
