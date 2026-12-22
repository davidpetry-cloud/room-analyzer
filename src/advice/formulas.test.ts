import { describe, expect, it } from 'vitest';
import type { Venue } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import { emptyVenue } from '../data/emptyVenue';
import { formulaDocument, formulas } from './formulas';

const all = (venue: Venue, units: 'm' | 'ft' = 'm') => formulas(venue, units).flatMap((s) => s.formulas);
const example = (id: string, venue: Venue = demoVenue, units: 'm' | 'ft' = 'm') => all(venue, units).find((f) => f.id === id)!.example;

describe('formulas', () => {
  it('works each one through with the room’s own numbers', () => {
    expect(example('speed')).toContain('= 343.2 m/s');
    expect(example('waves')).toContain('= 42.9 Hz');
    expect(example('schroeder')).toContain('= 89.4 Hz');
    expect(example('delay')).toContain('2.9 ms');
    expect(example('comb')).toContain('171.6 Hz');
    expect(example('wall')).toContain('85.8 Hz');
    const taller = { ...demoVenue, room: { ...demoVenue.room, heightM: 5 } };
    expect(example('waves', taller)).toContain('= 34.3 Hz');
  });

  it('gives lengths in the chosen units, beside the meters the formula needs', () => {
    expect(example('waves', demoVenue, 'ft')).toContain('13.1 ft (4 m)');
    expect(example('waves')).not.toContain('ft');
  });

  it('says which decay formula this room uses, and when a typed time replaces both', () => {
    const both = `${example('sabine')} ${example('eyring')}`;
    expect(both).toMatch(/= \d+\.\d seconds\./);
    expect(both).toContain('You typed 1.2 seconds on Predict, so the app uses that instead.');
    const { knownDecayS: _, ...open } = demoVenue;
    const bare: Venue = { ...open, audience: { ...open.audience, x1: open.audience.x0 } };
    expect(example('sabine', bare)).toMatch(/= \d+\.\d seconds/);
    expect(example('eyring', bare)).toContain('doesn’t need this');
    const soft = Object.fromEntries(Object.keys(open.surfaces).map((s) => [s, 'panel_fabric_covered_6pcf'])) as Venue['surfaces'];
    expect(example('eyring', { ...bare, surfaces: soft })).toMatch(/= \d+\.\d seconds/);
    expect(example('sabine', { ...bare, surfaces: soft })).toContain('more accurate formula below');
  });

  it('still makes sense in an empty room', () => {
    for (const f of all(emptyVenue)) {
      expect(f.example, f.id).not.toMatch(/NaN|Infinity|undefined/);
      expect(f.example.length, f.id).toBeGreaterThan(20);
    }
    expect(example('bounce', emptyVenue)).toContain('Add a main speaker on Predict');
  });

  it('has a source for each, and words for screen readers without any symbols', () => {
    const list = all(demoVenue);
    expect(new Set(list.map((f) => f.id)).size).toBe(list.length);
    for (const f of list) {
      expect(f.source.text.length, f.id).toBeGreaterThan(10);
      if (f.source.url) expect(f.source.url, f.id).toMatch(/^https:\/\//);
      expect(f.words, f.id).not.toMatch(/[×√²³/=^|]/);
    }
  });

  it('matches the document in the repository', async () => {
    // After changing a formula, run `npx vitest run src/advice/formulas.test.ts -u` and read the new document.
    await expect(formulaDocument()).toMatchFileSnapshot('../../docs/FORMULAS.md');
  });
});

it('shows the temperature in the units you chose', () => {
  const speed = (units: 'ft' | 'm') => formulas(demoVenue, units).flatMap((s) => s.formulas).find((f) => f.id === 'speed')!;
  expect(speed('ft').formula).toBe('speed = 331.3 × √(1 + (temperature in °F − 32) / 491.67)');
  expect(speed('ft').words).toContain('degrees Fahrenheit');
  expect(speed('ft').example).toBe('At 68 °F (20 °C): 331.3 × √(1 + (68 − 32) / 491.67) = 343.2 m/s, or 1126 ft/s.');
  expect(speed('m').formula).toBe('speed = 331.3 × √(1 + temperature in °C / 273.15)');
  expect(speed('m').example).toBe('At 20 °C: 331.3 × √(1 + 20 / 273.15) = 343.2 m/s.');
  expect(formulaDocument()).toContain('(temperature in °F − 32) / 491.67');
});
