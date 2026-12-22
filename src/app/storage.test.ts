import { expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { exportProject, importProject } from './storage';

const file = (venue: unknown, extra = {}) => JSON.stringify({ app: 'room-analyzer', version: 1, venue, ...extra });
const change = (patch: object) => file({ ...demoVenue, ...patch });

it('opens what it saved', () => {
  expect(importProject(exportProject(demoVenue))).toEqual({ ok: true, venue: demoVenue });
  const { knownDecayS: _, ...estimated } = demoVenue;
  const patched: Venue = { ...estimated, patches: [{ id: 'a', surface: 'backWall', materialId: 'curtains_velvet', areaM2: 12 }] };
  expect(importProject(exportProject(patched))).toEqual({ ok: true, venue: patched });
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
  expect(importProject(file(demoVenue, { version: 2 }))).toEqual({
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
