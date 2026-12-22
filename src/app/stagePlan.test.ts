import { expect, it } from 'vitest';
import { demoVenue } from '../data/demoVenue';
import { areaOf } from './stagePlan';

const at = (x: number, y: number, venue = demoVenue) => areaOf(venue, { x, y });

it('names the nine stage areas from the performer’s point of view', () => {
  expect([at(0.5, 2), at(0.5, 5), at(0.5, 8)]).toEqual(['upstage right', 'upstage center', 'upstage left']);
  expect([at(2, 2), at(2, 5), at(2, 8)]).toEqual(['stage right', 'center stage', 'stage left']);
  expect([at(3.5, 2), at(3.5, 5), at(3.5, 8)]).toEqual(['downstage right', 'downstage center', 'downstage left']);
});

it('names places off the stage', () => {
  expect([at(2, 0.5), at(2, 9.5)]).toEqual(['offstage right', 'offstage left']);
  expect(at(0.5, 5, { ...demoVenue, stage: { ...demoVenue.stage, x0: 1 } })).toBe('behind the stage');
});

it('names the house from the audience’s point of view', () => {
  expect([at(10, 1), at(10, 5), at(10, 9)]).toEqual(['house left', 'house center', 'house right']);
});

it('uses house terms when there is no stage', () => {
  expect(at(0.5, 1, { ...demoVenue, stage: { x0: 0, x1: 0, y0: 0, y1: 0, heightM: 0 } })).toBe('house left');
});
