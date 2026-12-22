// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeatResult } from '../measure/analyze';
import { WATERFALL_HZ } from '../measure/curves';
import { demoVenue } from '../data/demoVenue';
import { App } from './App';
import { autosave } from './storage';

const seat: SeatResult = {
  id: 'a', name: 'Center', source: 'measured', output: 'both', calibrated: true, processed: false, signalToNoiseDb: 40, position: { x: 9, y: 5 },
  clearDb: Array(240).fill(60), levelDb: Array(240).fill(0), phaseDeg: Array(240).fill(0), impulse: Array(400).fill(0),
  waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) },
  decay: { 125: null, 250: null, 500: null, 1000: null, 2000: null, 4000: null },
};
beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn();
  autosave({ venue: demoVenue, measurements: { seats: [seat], pairs: [] } }, 'm');
});
afterEach(cleanup);

it('moving a seat on the room plan updates its fields on Measure', () => {
  render(<App />);
  fireEvent.keyDown(screen.getByRole('button', { name: /^1 Center, measured seat/ }), { key: 'ArrowRight' });
  act(() => {
    location.hash = '#measure';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(screen.getByText('9.1 m from the upstage wall, 5 m from the house left wall')).toBeTruthy();
  expect(screen.getByDisplayValue('9.1')).toBeTruthy();
});
