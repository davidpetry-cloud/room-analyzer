import { MATERIALS } from '../data/materials';
import type { Band, BandValues, Room, SurfaceId, Venue } from './types';

export const BANDS: readonly Band[] = [125, 250, 500, 1000, 2000, 4000];
export const SURFACES: readonly SurfaceId[] = ['floor', 'ceiling', 'stageWall', 'backWall', 'leftWall', 'rightWall'];

/** Above this average absorption, Sabine overestimates decay, so Eyring takes over. */
const EYRING_FROM = 0.2;

export const mapBands = (f: (band: Band) => number): BandValues =>
  Object.fromEntries(BANDS.map((b) => [b, f(b)])) as BandValues;

export const volumeM3 = (room: Room): number => room.lengthM * room.widthM * room.heightM;

export function surfaceAreaM2({ lengthM, widthM, heightM }: Room, s: SurfaceId): number {
  if (s === 'floor' || s === 'ceiling') return lengthM * widthM;
  if (s === 'stageWall' || s === 'backWall') return widthM * heightM;
  return lengthM * heightM;
}

/** Average absorption of a surface, including its patches and, on the floor, the audience. */
export function surfaceAlpha(venue: Venue, s: SurfaceId): BandValues {
  const area = surfaceAreaM2(venue.room, s);
  const covers = venue.patches.filter((p) => p.surface === s).map((p) => ({ id: p.materialId, area: p.areaM2 }));
  if (s === 'floor') {
    const { x0, x1, y0, y1, materialId } = venue.audience;
    covers.unshift({ id: materialId, area: Math.max(0, x1 - x0) * Math.max(0, y1 - y0) });
  }
  let bare = area;
  const parts: { id: string; area: number }[] = [];
  for (const cover of covers) {
    const used = Math.min(Math.max(0, cover.area), bare);
    bare -= used;
    parts.push({ id: cover.id, area: used });
  }
  parts.push({ id: venue.surfaces[s], area: bare });
  return mapBands((b) => parts.reduce((sum, p) => sum + p.area * MATERIALS[p.id]!.alpha[b], 0) / area);
}

/** Estimated RT60 in seconds for each octave band. */
export function decayTimes(venue: Venue): BandValues {
  const known = venue.knownDecayS;
  if (known !== undefined) return mapBands(() => known);
  const surfaces = SURFACES.map((s) => ({ area: surfaceAreaM2(venue.room, s), alpha: surfaceAlpha(venue, s) }));
  const total = surfaces.reduce((sum, s) => sum + s.area, 0);
  return mapBands((b) => {
    const average = surfaces.reduce((sum, s) => sum + s.area * s.alpha[b], 0) / total;
    const effective = average > EYRING_FROM ? -Math.log(1 - Math.min(average, 0.99)) : average;
    return (0.161 * volumeM3(venue.room)) / (total * effective);
  });
}

export function midDecay(venue: Venue): number {
  const decay = decayTimes(venue);
  return (decay[500] + decay[1000]) / 2;
}

/** Below this frequency single standing waves dominate; above it they blur together. */
export function schroederHz(decayS: number, volume: number): number {
  return 2000 * Math.sqrt(decayS / volume);
}

export function absorptionNeededM2(volume: number, nowS: number, targetS: number): number {
  return Math.max(0, 0.161 * volume * (1 / targetS - 1 / nowS));
}

export function panelAreaM2(extraAbsorptionM2: number, panelAlpha: number, replacedAlpha: number): number {
  return extraAbsorptionM2 / (panelAlpha - replacedAlpha);
}
