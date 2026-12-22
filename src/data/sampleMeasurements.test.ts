import { beforeAll, expect, it } from 'vitest';
import { measuredFindings, type Measurements } from '../advice/measured';
import { demoVenue } from './demoVenue';
import { sampleMeasurements } from './sampleMeasurements';

let sample: Measurements;
beforeAll(() => void (sample = sampleMeasurements()), 30_000);

it('is labeled as simulated throughout', () => {
  expect(sample.seats).toHaveLength(3);
  expect([...sample.seats, ...sample.pairs].map((m) => m.source)).toEqual(Array(4).fill('simulated'));
});
it('shows the two examples from the design', () => {
  const { findings } = measuredFindings(sample, demoVenue);
  expect(findings.every((f) => f.label === 'Simulated')).toBe(true);
  const cuts = findings.filter((f) => f.eq);
  expect(cuts).toHaveLength(1);
  expect(Math.abs(Math.log2(cuts[0].eq!.hz / 42.9))).toBeLessThan(1 / 12);
  expect(sample.pairs[0].timing.offsetMs).toBeCloseTo(9.9, 1);
  expect(findings.find((f) => f.delay)!.delay!.side).toBe('left');
});
it('times the boom’s ringing at the 2 seconds built into the sample', () => {
  const why = measuredFindings(sample, demoVenue).findings.find((f) => f.title.includes('keeps ringing'))!.why;
  expect(Math.abs(Number(/about ([\d.]+) seconds to die away/.exec(why)![1]) - 2)).toBeLessThanOrEqual(0.1);
});
