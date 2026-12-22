import { expect, it } from 'vitest';
import { demoVenue } from '../data/demoVenue';
import { instrumentsAt, nearestNote } from './notes';

it('names the closest musical note', () => {
  expect(nearestNote(42.9).name).toBe('F1');
  expect(nearestNote(42.9).hz).toBeCloseTo(43.65, 2);
  expect(nearestNote(440)).toEqual({ name: 'A4', hz: 440 });
});

it('finds the instruments on stage that can play that note', () => {
  expect(instrumentsAt(42.9, demoVenue).map((i) => i.id)).toEqual(['bass4']);
  expect(instrumentsAt(34.3, demoVenue)).toEqual([]);
});

it('counts an instrument’s lowest note as inside its range', () => {
  expect(instrumentsAt(41.2, demoVenue).map((i) => i.id)).toEqual(['bass4']);
});

it('lists an instrument once even when two are on stage', () => {
  const twice = { ...demoVenue, instruments: [...demoVenue.instruments, { ...demoVenue.instruments[0]!, id: 'again' }] };
  expect(instrumentsAt(42.9, twice)).toHaveLength(1);
});
