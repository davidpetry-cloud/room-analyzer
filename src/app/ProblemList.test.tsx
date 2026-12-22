// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_MEASUREMENTS } from '../advice/measured';
import { demoVenue } from '../data/demoVenue';
import { App } from './App';
import { exportProject } from './storage';

const start = (venue = demoVenue) => {
  localStorage.setItem('room-analyzer.project', exportProject({ venue, measurements: NO_MEASUREMENTS }));
  localStorage.setItem('room-analyzer.units', 'm');
  render(<App />);
  return userEvent.setup();
};
beforeEach(() => localStorage.clear());
afterEach(cleanup);

const boomItem = () => screen.getByRole('button', { name: /Boom at 42\.9 Hz/ }).closest('li')!;

it('shows severity, estimate label, cause and who hears it', () => {
  start();
  const text = boomItem().textContent!;
  expect(text).toContain('High');
  expect(text).toContain('Estimate');
  expect(text).toContain('Sound builds up between the floor and ceiling.');
  expect(text).toContain('Mostly quiet at audience ear height.');
});

it('moves focus to the chosen problem’s fixes, in order', async () => {
  const user = start();
  await user.click(screen.getByRole('button', { name: /Boom at 42\.9 Hz/ }));
  const heading = screen.getByRole('heading', { name: /Boom at 42\.9 Hz/ });
  expect(document.activeElement).toBe(heading);
  const list = screen.getByRole('list', { name: 'Fixes, in the order to try them' });
  expect(within(list).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Placement', 'Materials', 'Angles', 'EQ']);
  const angles = within(list).getByRole('heading', { name: 'Angles' }).closest('li')!;
  expect(angles.textContent).toContain('Won’t solve this');
  expect(list.textContent).toContain('Have a qualified rigger install anything overhead.');
});

it('opens with the top problem selected and leaves focus alone', () => {
  start();
  const first = within(screen.getByRole('list', { name: 'Likely problems' })).getAllByRole('button')[0]!;
  expect(first.getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement).toBe(document.body);
});

it('tucks low-priority problems behind a button', async () => {
  const user = start({ ...demoVenue, speakers: [], instruments: [] });
  const toggle = screen.getByRole('button', { name: /^Show \d+ low-priority problems?$/ });
  const shown = () => screen.getAllByRole('button', { name: /Boom at/ }).length;
  const before = shown();
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  await user.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(shown()).toBeGreaterThan(before);
});

it('announces a new count, but only after a change', async () => {
  const user = start();
  const live = screen.getByTestId('live');
  expect(live.getAttribute('aria-live')).toBe('polite');
  expect(live.textContent).toBe('');
  const length = screen.getByRole('textbox', { name: 'Length' });
  await user.clear(length);
  await user.type(length, '22');
  await vi.waitFor(() => expect(live.textContent).toMatch(/^\d+ likely problems$/), { timeout: 2000 });
});

it('shows warnings about the setup', () => {
  start({ ...demoVenue, irregular: true });
  expect(screen.getByText(/isn’t a simple box, so treat/)).toBeTruthy();
});

it('says what to do when nothing was found', () => {
  start({
    ...demoVenue, knownDecayS: 0.2, speakers: [], instruments: [],
    room: { lengthM: 60, widthM: 40, heightM: 15 },
    surfaces: Object.fromEntries(Object.keys(demoVenue.surfaces).map((s) => [s, 'curtains_velvet'])) as typeof demoVenue.surfaces,
  });
  expect(screen.getByText('No likely problems found. Measure the room to be sure.')).toBeTruthy();
});
