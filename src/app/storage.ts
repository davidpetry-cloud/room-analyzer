import type { PlacedInstrument, Rect, Speaker, SurfaceId, Vec3, Venue } from '../acoustics/types';
import { INSTRUMENTS } from '../data/instruments';
import { MATERIALS } from '../data/materials';
import { SURFACE_NAMES } from '../advice/problems';
import { LIMITS, MAX_ITEMS } from './limits';
import type { Units } from './units';

const VERSION = 1;
const PROJECT_KEY = 'room-analyzer.project';
const UNITS_KEY = 'room-analyzer.units';

export type ImportResult = { ok: true; venue: Venue } | { ok: false; reason: string };

export function exportProject(venue: Venue): string {
  return JSON.stringify({ app: 'room-analyzer', version: VERSION, venue }, null, 2);
}

class Invalid extends Error {}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

function fields(value: unknown, part: string): Fields {
  if (!isFields(value)) throw new Invalid(part);
  return value;
}
function number(value: unknown, [min, max]: readonly [number, number], part: string): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) throw new Invalid(part);
  return value;
}
function text(value: unknown, part: string): string {
  if (typeof value !== 'string' || value.length > 200) throw new Invalid(part);
  return value;
}
function known<T extends string>(value: unknown, options: Record<T, unknown>, part: string): T {
  if (typeof value !== 'string' || !Object.hasOwn(options, value)) throw new Invalid(part);
  return value as T;
}
function items<T extends { id: string }>(value: unknown, part: string, read: (item: Fields) => T): T[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) throw new Invalid(part);
  const list = value.map((item) => read(fields(item, part)));
  if (new Set(list.map((i) => i.id)).size !== list.length) throw new Invalid(part);
  return list;
}
function position(value: unknown, part: string): Vec3 {
  const p = fields(value, part);
  return { x: number(p.x, LIMITS.across, part), y: number(p.y, LIMITS.across, part), z: number(p.z, LIMITS.up, part) };
}
function area(value: Fields, part: string): Rect {
  const rect = {
    x0: number(value.x0, LIMITS.across, part),
    x1: number(value.x1, LIMITS.across, part),
    y0: number(value.y0, LIMITS.across, part),
    y1: number(value.y1, LIMITS.across, part),
  };
  if (rect.x1 < rect.x0 || rect.y1 < rect.y0) throw new Invalid(part);
  return rect;
}

const KINDS: Record<Speaker['kind'], true> = { main: true, sub: true, monitor: true };

function readVenue(value: Fields): Venue {
  const room = fields(value.room, 'room size');
  const surfaces = fields(value.surfaces, 'surface list');
  const stage = fields(value.stage, 'stage area');
  const audience = fields(value.audience, 'audience area');
  return {
    name: text(value.name, 'venue name'),
    room: {
      lengthM: number(room.lengthM, LIMITS.length, 'room length'),
      widthM: number(room.widthM, LIMITS.width, 'room width'),
      heightM: number(room.heightM, LIMITS.height, 'room height'),
    },
    irregular: value.irregular === true,
    temperatureC: number(value.temperatureC, LIMITS.temperature, 'temperature'),
    ...(value.knownDecayS === undefined
      ? {}
      : { knownDecayS: number(value.knownDecayS, LIMITS.knownDecay, 'known decay time') }),
    surfaces: Object.fromEntries(
      (Object.keys(SURFACE_NAMES) as SurfaceId[]).map((s) => [s, known(surfaces[s], MATERIALS, `${SURFACE_NAMES[s]} material`)]),
    ) as Record<SurfaceId, string>,
    patches: items(value.patches, 'panel list', (p) => ({
      id: text(p.id, 'panel list'),
      surface: known(p.surface, SURFACE_NAMES, 'panel list'),
      materialId: known(p.materialId, MATERIALS, 'panel list'),
      areaM2: number(p.areaM2, LIMITS.area, 'panel list'),
    })),
    stage: { ...area(stage, 'stage area'), heightM: number(stage.heightM, LIMITS.up, 'stage height') },
    audience: {
      ...area(audience, 'audience area'),
      earHeightM: number(audience.earHeightM, LIMITS.up, 'ear height'),
      materialId: known(audience.materialId, MATERIALS, 'audience type'),
    },
    speakers: items(value.speakers, 'speaker list', (s): Speaker => ({
      id: text(s.id, 'speaker list'),
      name: text(s.name, 'speaker list'),
      kind: known(s.kind, KINDS, 'speaker list'),
      pos: position(s.pos, 'speaker list'),
    })),
    instruments: items(value.instruments, 'instrument list', (i): PlacedInstrument => ({
      id: text(i.id, 'instrument list'),
      instrumentId: known(i.instrumentId, INSTRUMENTS, 'instrument list'),
      pos: position(i.pos, 'instrument list'),
    })),
  };
}

export function importProject(source: string): ImportResult {
  const damaged = { ok: false, reason: 'This file is damaged or isn’t a Room Analyzer project.' } as const;
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    return damaged;
  }
  if (!isFields(data) || data.app !== 'room-analyzer') return damaged;
  if (typeof data.version === 'number' && data.version > VERSION) {
    return { ok: false, reason: 'This project was saved by a newer version of Room Analyzer.' };
  }
  if (!isFields(data.venue)) return damaged;
  try {
    return { ok: true, venue: readVenue(data.venue) };
  } catch (error) {
    if (!(error instanceof Invalid)) throw error;
    return { ok: false, reason: `The ${error.message} in this file is missing or out of range.` };
  }
}

/** Saves to this browser. Returns false when the browser refuses. */
export function autosave(venue: Venue, units: Units): boolean {
  try {
    localStorage.setItem(PROJECT_KEY, exportProject(venue));
    localStorage.setItem(UNITS_KEY, units);
    return true;
  } catch {
    return false;
  }
}

export function loadAutosave(): { venue?: Venue; units?: Units } {
  try {
    const saved = importProject(localStorage.getItem(PROJECT_KEY) ?? '');
    const units = localStorage.getItem(UNITS_KEY);
    return {
      ...(saved.ok ? { venue: saved.venue } : {}),
      ...(units === 'm' || units === 'ft' ? { units } : {}),
    };
  } catch {
    return {};
  }
}
