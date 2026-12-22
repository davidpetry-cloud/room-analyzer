import { describe, expect, it } from 'vitest';
import { defaultUnits, formatArea, formatLength, parseLength } from './units';

describe('parseLength', () => {
  it.each([
    ["49' 2\"", 'ft', 14.986],
    ['49.2', 'ft', 14.996],
    ['49.2 ft', 'ft', 14.996],
    ["13'", 'ft', 3.962],
    ['4,5', 'm', 4.5],
    [' 4.5 m ', 'm', 4.5],
    ['-1', 'm', -1],
  ] as const)('reads %s in %s', (text, units, meters) => {
    expect(parseLength(text, units)).toBeCloseTo(meters, 2);
  });

  it.each(['', '   ', 'abc', '4.5.6', '1e9x', "'"])('rejects %j', (text) => {
    expect(parseLength(text, 'm')).toBeNull();
    expect(parseLength(text, 'ft')).toBeNull();
  });
});

it('formats lengths and areas', () => {
  expect(formatLength(4, 'm')).toBe('4 m');
  expect(formatLength(4, 'ft')).toBe('13.1 ft');
  expect(formatLength(2.456, 'm')).toBe('2.46 m');
  expect(formatArea(44.7, 'm')).toBe('45 m²');
  expect(formatArea(44.7, 'ft')).toBe('480 sq ft');
});

it('starts in feet only where feet are customary', () => {
  expect(defaultUnits('en-US')).toBe('ft');
  expect(defaultUnits('en-GB')).toBe('m');
  expect(defaultUnits('fr')).toBe('m');
});
