import { expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { NO_MEASUREMENTS, type Measurements } from '../advice/measured';
import type { SeatResult } from '../measure/analyze';
import { WATERFALL_HZ } from '../measure/curves';
import { exportProject, importProject } from './storage';

const file = (venue: unknown, extra = {}) => JSON.stringify({ app: 'room-analyzer', version: 1, venue, ...extra });
const change = (patch: object) => file({ ...demoVenue, ...patch });

const seat: SeatResult = {
  id: 'a', name: 'Front row', source: 'measured', output: 'both', calibrated: false, processed: true, clearDb: Array(240).fill(12.5), signalToNoiseDb: 31.25,
  levelDb: Array(240).fill(-12.34), phaseDeg: [null, ...Array(239).fill(-123.45)], impulse: Array(400).fill(0.12),
  waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, () => Array(60).fill(-34.56)) },
  decay: { 125: null, 250: { seconds: 1.2, method: 'T20' }, 500: { seconds: 1.1, method: 'T30' }, 1000: null, 2000: null, 4000: null },
};
const pair: Measurements['pairs'][number] = {
  id: 'p', name: 'Middle', source: 'simulated', timing: { ok: true, offsetMs: 9.9, driftPpm: 20, identical: false },
};
const measurements: Measurements = { seats: [seat], pairs: [pair] };

it('opens what it saved', () => {
  const plain = { venue: demoVenue, measurements: NO_MEASUREMENTS };
  expect(importProject(exportProject(plain))).toEqual({ ok: true, project: plain });
  const { knownDecayS: _, ...estimated } = demoVenue;
  const patched: Venue = { ...estimated, patches: [{ id: 'a', surface: 'backWall', materialId: 'curtains_velvet', areaM2: 12 }] };
  const project = { venue: patched, measurements };
  expect(importProject(exportProject(project))).toEqual({ ok: true, project });
});

it('opens a project saved before measuring existed', () => {
  expect(importProject(file(demoVenue))).toEqual({ ok: true, project: { venue: demoVenue, measurements: NO_MEASUREMENTS } });
});

it('keeps 8 seats well inside browser storage limits', () => {
  const seats = Array.from({ length: 8 }, (_, i) => ({ ...seat, id: `s${i}` }));
  expect(exportProject({ venue: demoVenue, measurements: { ...measurements, seats } }).length).toBeLessThan(500_000);
});

it.each([
  ['a short curve', { seats: [{ ...seat, levelDb: [1, 2] }], pairs: [] }],
  ['text in a curve', { seats: [{ ...seat, impulse: Array(400).fill('1') }], pairs: [] }],
  ['nine seats', { seats: Array.from({ length: 9 }, (_, i) => ({ ...seat, id: `s${i}` })), pairs: [] }],
  ['an unknown source', { seats: [{ ...seat, source: 'guessed' }], pairs: [] }],
  ['an impossible offset', { seats: [], pairs: [{ ...pair, timing: { ...pair.timing, offsetMs: 1e9 } }] }],
  ['no lists', {}],
])('refuses measurements with %s', (_, broken) => {
  expect(importProject(file(demoVenue, { version: 2, measurements: broken }))).toEqual({
    ok: false,
    reason: 'The measurements in this file are damaged.',
  });
});

it.each([
  ['broken text', '{broken'],
  ['another app', '{"app":"other"}'],
  ['nothing', 'null'],
  ['no venue', file(undefined)],
])('refuses %s', (_, text) => {
  const result = importProject(text);
  expect(result).toEqual({ ok: false, reason: 'This file is damaged or isn’t a Room Analyzer project.' });
});

it('explains a project from a newer version', () => {
  expect(importProject(file(demoVenue, { version: 3 }))).toEqual({
    ok: false,
    reason: 'This project was saved by a newer version of Room Analyzer.',
  });
});

it.each([
  ['room length', change({ room: { ...demoVenue.room, lengthM: 900 } })],
  ['room height', change({ room: { ...demoVenue.room, heightM: '4' } })],
  ['temperature', change({ temperatureC: null })],
  ['known decay time', change({ knownDecayS: 0 })],
  ['floor material', change({ surfaces: { ...demoVenue.surfaces, floor: 'constructor' } })],
  ['audience area', change({ audience: { ...demoVenue.audience, x0: 14, x1: 5 } })],
  ['speaker list', change({ speakers: [{ id: 'a', name: 'A', kind: 'horn', pos: { x: 1, y: 1, z: 1 } }] })],
  ['instrument list', change({ instruments: [{ id: 'a', instrumentId: 'kazoo', pos: { x: 1, y: 1, z: 1 } }] })],
])('names the part that is wrong: %s', (part, text) => {
  expect(importProject(text)).toEqual({ ok: false, reason: `The ${part} in this file is missing or out of range.` });
});

it('keeps seat positions, and still opens files saved without them', () => {
  const placed = { ...seat, position: { x: 6, y: 2.5 } };
  const opened = importProject(exportProject({ venue: demoVenue, measurements: { seats: [placed, { ...seat, id: 'other' }], pairs: [] } }));
  expect(opened.ok && opened.project.measurements.seats.map((s) => s.position)).toEqual([{ x: 6, y: 2.5 }, undefined]);
  const bad = exportProject({ venue: demoVenue, measurements: { seats: [{ ...seat, position: { x: 'far', y: 1 } as never }], pairs: [] } });
  expect(importProject(bad)).toEqual({ ok: false, reason: 'The measurements in this file are damaged.' });
});
