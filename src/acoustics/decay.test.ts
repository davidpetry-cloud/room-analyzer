import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../data/materials';
import { absorptionNeededM2, decayTimes, midDecay, panelAreaM2, schroederHz, surfaceAlpha } from './decay';
import type { Venue } from './types';

const all = (materialId: string) => ({
  floor: materialId, ceiling: materialId, stageWall: materialId,
  backWall: materialId, leftWall: materialId, rightWall: materialId,
});

/** Hard 15 x 10 x 4 m room with no audience area. */
const venueA: Venue = {
  name: 'A', room: { lengthM: 15, widthM: 10, heightM: 4 }, irregular: false, temperatureC: 20,
  surfaces: all('hard_surface'), patches: [],
  stage: { x0: 0, x1: 4, y0: 1, y1: 9, heightM: 1 },
  audience: { x0: 0, x1: 0, y0: 0, y1: 0, earHeightM: 1.6, materialId: 'audience_2_m2' },
  speakers: [], instruments: [],
};
/** The same room with a 72 m² standing audience. */
const venueB: Venue = { ...venueA, audience: { ...venueA.audience, x0: 5, x1: 14, y0: 1, y1: 9 } };

describe('decayTimes', () => {
  it('uses the Sabine formula in a live room', () => {
    expect(decayTimes(venueA)[125]).toBeCloseTo(9.66, 2);
    expect(decayTimes(venueA)[1000]).toBeCloseTo(6.44, 2);
  });

  it('counts the audience as absorption on the floor', () => {
    expect(decayTimes(venueB)[1000]).toBeCloseTo(1.148, 3);
  });

  it('switches to the Eyring formula when average absorption passes 0.2', () => {
    const soft = { ...venueA, surfaces: all('curtains_velvet') };
    const alpha = MATERIALS.curtains_velvet!.alpha[1000];
    expect(alpha).toBeGreaterThan(0.2);
    expect(decayTimes(soft)[1000]).toBeCloseTo((0.161 * 600) / (-500 * Math.log(1 - alpha)), 6);
  });

  it('uses a known decay time in every band', () => {
    const known = { ...venueB, knownDecayS: 1.2 };
    expect(Object.values(decayTimes(known))).toEqual([1.2, 1.2, 1.2, 1.2, 1.2, 1.2]);
    expect(midDecay(known)).toBe(1.2);
  });
});

describe('surfaceAlpha', () => {
  const patch = (areaM2: number) => ({
    ...venueA,
    patches: [{ id: 'p', surface: 'stageWall' as const, materialId: 'panel_fabric_covered_6pcf', areaM2 }],
  });

  it('averages a patch with the surface behind it', () => {
    expect(surfaceAlpha(patch(20), 'stageWall')[1000]).toBeCloseTo((20 * 1 + 20 * 0.03) / 40, 6);
  });

  it('limits a patch to the size of its surface', () => {
    expect(surfaceAlpha(patch(500), 'stageWall')[1000]).toBeCloseTo(1, 6);
  });
});

describe('treatment sizing', () => {
  it('matches the reference values for the sample venue', () => {
    expect(schroederHz(1.2, 600)).toBeCloseTo(89.4, 1);
    expect(absorptionNeededM2(600, 1.2, 0.8)).toBeCloseTo(40.25, 2);
    expect(panelAreaM2(40.25, 0.9, 0)).toBeCloseTo(44.7, 1);
  });

  it('asks for more panel when the covered surface already absorbs', () => {
    expect(panelAreaM2(10, 0.9, 0.4)).toBeCloseTo(20, 6);
  });
});
