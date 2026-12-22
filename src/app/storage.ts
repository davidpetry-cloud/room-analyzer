import { mapBands } from '../acoustics/decay';
import type { Band, PlacedInstrument, Rect, Speaker, SurfaceId, Vec3, Venue } from '../acoustics/types';
import { INSTRUMENTS } from '../data/instruments';
import { MATERIALS } from '../data/materials';
import { NO_MEASUREMENTS, type Measurements } from '../advice/measured';
import { SURFACE_NAMES } from '../advice/problems';
import { IMPULSE_POINTS, type Label, type PairResult, type SeatResult } from '../measure/analyze';
import { GRID, SLICES, WATERFALL_HZ } from '../measure/curves';
import type { MeasuredDecay } from '../measure/decay';
import type { Output } from '../measure/types';
import { LIMITS, MAX_ITEMS, MAX_SEATS } from './limits';
import type { Units } from './units';

const VERSION = 2;
const PROJECT_KEY = 'room-analyzer.project';
const UNITS_KEY = 'room-analyzer.units';

export type Project = { venue: Venue; measurements: Measurements };
export type ImportResult = { ok: true; project: Project } | { ok: false; reason: string };

export function exportProject({ venue, measurements }: Project): string {
  return JSON.stringify({ app: 'room-analyzer', version: VERSION, venue, measurements });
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

const DAMAGED_MEASUREMENTS = 'measurements';
const SOURCES: Record<Label['source'], true> = { measured: true, simulated: true };
const OUTPUTS: Record<Output, true> = { left: true, right: true, both: true };
const METHODS: Record<'T30' | 'T20', true> = { T30: true, T20: true };

function readMeasurements(value: unknown): Measurements {
  const part = DAMAGED_MEASUREMENTS;
  const curve = <T>(list: unknown, length: number, read: (v: unknown) => T): T[] => {
    if (!Array.isArray(list) || list.length !== length) throw new Invalid(part);
    return list.map(read);
  };
  const level = (v: unknown) => number(v, [-1000, 1000], part);
  const flag = (v: unknown) => {
    if (typeof v !== 'boolean') throw new Invalid(part);
    return v;
  };
  const label = (m: Fields): Label => ({ id: text(m.id, part), name: text(m.name, part), source: known(m.source, SOURCES, part) });
  const few = <T extends { id: string }>(list: unknown, read: (item: Fields) => T): T[] => {
    if (Array.isArray(list) && list.length > MAX_SEATS) throw new Invalid(part);
    return items(list, part, read);
  };
  const all = fields(value, part);
  return {
    seats: few(all.seats, (s): SeatResult => {
      const decays = fields(s.decay, part);
      const decay = {} as Record<Band, MeasuredDecay>;
      mapBands((band) => {
        const d = decays[band] === null ? null : fields(decays[band], part);
        decay[band] = d && { seconds: number(d.seconds, [0, 1000], part), method: known(d.method, METHODS, part) };
        return 0;
      });
      const place = s.position === undefined ? null : fields(s.position, part);
      return {
        ...label(s),
        ...(place && { position: { x: number(place.x, LIMITS.across, part), y: number(place.y, LIMITS.across, part) } }),
        output: known(s.output, OUTPUTS, part),
        calibrated: flag(s.calibrated),
        processed: flag(s.processed),
        signalToNoiseDb: number(s.signalToNoiseDb, [0, 1000], part),
        levelDb: curve(s.levelDb, GRID.length, level),
        clearDb: curve(s.clearDb, GRID.length, level),
        phaseDeg: curve(s.phaseDeg, GRID.length, (v) => (v === null ? null : number(v, [-180, 180], part))),
        impulse: curve(s.impulse, IMPULSE_POINTS, (v) => number(v, [-1, 1], part)),
        waterfall: {
          stepMs: 50,
          hz: WATERFALL_HZ,
          db: curve(fields(s.waterfall, part).db, SLICES, (slice) => curve(slice, WATERFALL_HZ.length, level)),
        },
        decay,
      };
    }),
    pairs: few(all.pairs, (p): PairResult => {
      const timing = fields(p.timing, part);
      return {
        ...label(p),
        timing: {
          ok: true,
          offsetMs: number(timing.offsetMs, [-3000, 3000], part),
          driftPpm: number(timing.driftPpm, [-1000, 1000], part),
          identical: flag(timing.identical),
        },
      };
    }),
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
    const measurements = data.version === 1 ? NO_MEASUREMENTS : readMeasurements(data.measurements);
    return { ok: true, project: { venue: readVenue(data.venue), measurements } };
  } catch (error) {
    if (!(error instanceof Invalid)) throw error;
    if (error.message === DAMAGED_MEASUREMENTS) return { ok: false, reason: 'The measurements in this file are damaged.' };
    return { ok: false, reason: `The ${error.message} in this file is missing or out of range.` };
  }
}

/** Saves to this browser. Returns false when the browser refuses. */
export function autosave(project: Project, units: Units): boolean {
  try {
    localStorage.setItem(PROJECT_KEY, exportProject(project));
    localStorage.setItem(UNITS_KEY, units);
    return true;
  } catch {
    return false;
  }
}

export function loadAutosave(): { project?: Project; units?: Units } {
  try {
    const saved = importProject(localStorage.getItem(PROJECT_KEY) ?? '');
    const units = localStorage.getItem(UNITS_KEY);
    return {
      ...(saved.ok ? { project: saved.project } : {}),
      ...(units === 'm' || units === 'ft' ? { units } : {}),
    };
  } catch {
    return {};
  }
}
