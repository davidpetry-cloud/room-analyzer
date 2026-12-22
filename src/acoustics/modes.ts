import type { Room, Vec3 } from './types';

export type Mode = { hz: number; n: [number, number, number]; kind: 'axial' | 'tangential' | 'oblique' };

export function speedOfSound(temperatureC: number): number {
  return 331.3 * Math.sqrt(1 + temperatureC / 273.15);
}

/** Every standing wave of a box-shaped room up to `maxHz`, lowest first. */
export function roomModes(room: Room, c: number, maxHz: number): Mode[] {
  const { lengthM, widthM, heightM } = room;
  const limit = (dimension: number) => Math.floor((2 * dimension * maxHz) / c);
  const modes: Mode[] = [];
  for (let x = 0; x <= limit(lengthM); x++) {
    for (let y = 0; y <= limit(widthM); y++) {
      for (let z = 0; z <= limit(heightM); z++) {
        const axes = Number(x > 0) + Number(y > 0) + Number(z > 0);
        if (axes === 0) continue;
        const hz = (c / 2) * Math.hypot(x / lengthM, y / widthM, z / heightM);
        if (hz > maxHz) continue;
        modes.push({ hz, n: [x, y, z], kind: axes === 1 ? 'axial' : axes === 2 ? 'tangential' : 'oblique' });
      }
    }
  }
  return modes.sort((a, b) => a.hz - b.hz);
}

/** Pressure at a point with its sign, from -1 to 1. */
export function signedPressure(n: Mode['n'], room: Room, p: Vec3): number {
  return (
    Math.cos((Math.PI * n[0] * p.x) / room.lengthM) *
    Math.cos((Math.PI * n[1] * p.y) / room.widthM) *
    Math.cos((Math.PI * n[2] * p.z) / room.heightM)
  );
}

/** How strongly a mode is heard at a point: 1 is loudest, 0 is silent. */
export function modePressure(mode: Mode, room: Room, p: Vec3): number {
  return Math.abs(signedPressure(mode.n, room, p));
}

/** Distances from the wall where an axial mode of this order is silent. */
export function nullPositions(dimensionM: number, order: number): number[] {
  return Array.from({ length: order }, (_, k) => ((2 * k + 1) * dimensionM) / (2 * order));
}
