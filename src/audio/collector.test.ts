import { expect, it } from 'vitest';
import { collector } from './collector';

const block = (from: number, size = 4) => Float32Array.from({ length: size }, (_, i) => from + i);

it('puts blocks together from the exact starting frame', () => {
  const c = collector(6, 10);
  expect(c.add(8, block(8))).toBe('more'); // 8 to 11
  expect(c.add(12, block(12))).toBe('done'); // 12 to 15
  expect([...c.samples]).toEqual([10, 11, 12, 13, 14, 15]);
});

it('ignores a gap while the audio engine starts up', () => {
  const c = collector(4, 20);
  expect(c.add(0, block(0))).toBe('more');
  expect(c.add(16, block(16))).toBe('more');
  expect(c.add(20, block(20))).toBe('done');
});

it('reports sound lost during the recording', () => {
  const c = collector(20, 0);
  c.add(0, block(0));
  expect(c.add(8, block(8))).toBe('lost');
});

it('reports a recording that began too late', () => {
  expect(collector(20, 0).add(8, block(8))).toBe('lost');
});

it('shows how far along it is', () => {
  const c = collector(8, 0);
  expect(c.share()).toBe(0);
  c.add(0, block(0));
  expect(c.share()).toBe(0.5);
});
