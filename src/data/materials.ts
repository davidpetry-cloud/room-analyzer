import type { BandValues } from '../acoustics/types';

/**
 * Absorption coefficients by octave band, 125 Hz to 4 kHz.
 *
 * Source: pyroomacoustics `data/materials.json` (MIT license, see THIRD_PARTY_NOTICES.md).
 * That table takes its values from the annex of Michael Vorländer, "Auralization:
 * Fundamentals of Acoustics, Modelling, Simulation, Algorithms and Acoustic Virtual Reality".
 */
export type Material = { id: string; label: string; group: string; alpha: BandValues };

const bands = (a: number, b: number, c: number, d: number, e: number, f: number): BandValues => ({
  125: a, 250: b, 500: c, 1000: d, 2000: e, 4000: f,
});

const list: Material[] = [
  { id: 'hard_surface', label: 'Hard surface (average)', group: 'Hard walls', alpha: bands(0.02, 0.02, 0.03, 0.03, 0.04, 0.05) },
  { id: 'brickwork', label: 'Brick, plastered', group: 'Hard walls', alpha: bands(0.01, 0.02, 0.02, 0.03, 0.03, 0.04) },
  { id: 'unpainted_concrete', label: 'Concrete, smooth', group: 'Hard walls', alpha: bands(0.01, 0.01, 0.02, 0.02, 0.02, 0.05) },
  { id: 'glass_window', label: 'Glass window', group: 'Hard walls', alpha: bands(0.1, 0.05, 0.04, 0.03, 0.03, 0.03) },
  { id: 'plasterboard', label: 'Drywall on steel frame', group: 'Light walls', alpha: bands(0.15, 0.1, 0.06, 0.04, 0.04, 0.05) },
  { id: 'wooden_lining', label: 'Wood lining on frame, 12 mm', group: 'Light walls', alpha: bands(0.27, 0.23, 0.22, 0.15, 0.1, 0.07) },
  { id: 'concrete_floor', label: 'Concrete floor', group: 'Floors', alpha: bands(0.01, 0.03, 0.05, 0.02, 0.02, 0.02) },
  { id: 'stage_floor', label: 'Wood stage floor', group: 'Floors', alpha: bands(0.1, 0.07, 0.06, 0.06, 0.06, 0.06) },
  { id: 'audience_floor', label: 'Wood audience floor', group: 'Floors', alpha: bands(0.09, 0.06, 0.05, 0.05, 0.05, 0.04) },
  { id: 'carpet_thin', label: 'Thin carpet on concrete', group: 'Floors', alpha: bands(0.02, 0.04, 0.08, 0.2, 0.35, 0.4) },
  { id: 'ceiling_plasterboard', label: 'Drywall ceiling with air space', group: 'Ceilings', alpha: bands(0.2, 0.15, 0.1, 0.08, 0.04, 0.02) },
  { id: 'ceiling_fissured_tile', label: 'Fissured ceiling tile', group: 'Ceilings', alpha: bands(0.49, 0.53, 0.53, 0.75, 0.92, 0.99) },
  { id: 'curtains_cotton_0.5', label: 'Cotton curtains, draped, 130 mm from wall', group: 'Curtains', alpha: bands(0.3, 0.45, 0.65, 0.56, 0.59, 0.71) },
  { id: 'curtains_velvet', label: 'Velvet curtains, hung flat', group: 'Curtains', alpha: bands(0.05, 0.12, 0.35, 0.45, 0.38, 0.36) },
  { id: 'audience_1_m2', label: 'Audience, 1 person per m²', group: 'Audience and seating', alpha: bands(0.16, 0.29, 0.55, 0.8, 0.92, 0.9) },
  { id: 'audience_2_m2', label: 'Audience, 2 people per m²', group: 'Audience and seating', alpha: bands(0.26, 0.46, 0.87, 0.99, 0.99, 0.99) },
  { id: 'chairs_wooden', label: 'Empty wooden chairs', group: 'Audience and seating', alpha: bands(0.05, 0.08, 0.1, 0.12, 0.12, 0.12) },
  { id: 'rockwool_50mm_40kgm3', label: 'Rockwool, 50 mm', group: 'Absorbers', alpha: bands(0.23, 0.59, 0.86, 0.86, 0.86, 0.86) },
  { id: 'mineral_wool_50mm_70kgm3', label: 'Mineral wool, 50 mm, 300 mm from wall', group: 'Absorbers', alpha: bands(0.7, 0.45, 0.65, 0.6, 0.75, 0.65) },
  { id: 'panel_fabric_covered_6pcf', label: 'Fabric-covered rockwool panel', group: 'Absorbers', alpha: bands(0.46, 0.93, 1.0, 1.0, 1.0, 1.0) },
];

export const MATERIALS: Record<string, Material> = Object.fromEntries(list.map((m) => [m.id, m]));
