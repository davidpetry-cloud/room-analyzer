/** Meters, seconds, hertz and °C throughout. x runs from the upstage wall (stageWall),
 * y from the house left wall (leftWall, on stage right), z from the house floor. */
export type Vec3 = { x: number; y: number; z: number };
export type Room = { lengthM: number; widthM: number; heightM: number };
export type Band = 125 | 250 | 500 | 1000 | 2000 | 4000;
export type BandValues = Record<Band, number>;
export type SurfaceId = 'floor' | 'ceiling' | 'stageWall' | 'backWall' | 'leftWall' | 'rightWall';
export type Rect = { x0: number; x1: number; y0: number; y1: number };
export type Patch = { id: string; surface: SurfaceId; materialId: string; areaM2: number };
export type Speaker = { id: string; name: string; kind: 'main' | 'sub' | 'monitor'; pos: Vec3 };
export type PlacedInstrument = { id: string; instrumentId: string; pos: Vec3 };
export type Venue = {
  name: string;
  room: Room;
  irregular: boolean;
  temperatureC: number;
  surfaces: Record<SurfaceId, string>;
  patches: Patch[];
  stage: Rect & { heightM: number };
  audience: Rect & { earHeightM: number; materialId: string };
  speakers: Speaker[];
  instruments: PlacedInstrument[];
  /** Set when the user already knows the room's RT60. Overrides the estimate in every band. */
  knownDecayS?: number;
};
