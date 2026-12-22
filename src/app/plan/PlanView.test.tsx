// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Venue } from '../../acoustics/types';
import type { Measurements } from '../../advice/measured';
import { analyze } from '../../advice/problems';
import { demoVenue } from '../../data/demoVenue';
import { emptyVenue } from '../../data/emptyVenue';
import type { PairResult } from '../../measure/analyze';
import { GRID } from '../../measure/curves';
import { REAL, seatIn } from '../../measure/seatFixture';
import { App } from '../App';
import { autosave, loadAutosave } from '../storage';
import { PlanView } from './PlanView';

const seats = [0, 1, 2].map((i) => seatIn(REAL, i));
const pair: PairResult = { id: 'p', name: 'Middle', source: 'measured', timing: { ok: true, offsetMs: 9.9, driftPpm: 0, identical: false } };
const measured: Measurements = { seats, pairs: [pair] };
const none: Measurements = { seats: [], pairs: [] };
const show = (measurements = measured, venue: Venue = demoVenue) =>
  render(<PlanView venue={venue} analysis={analyze(venue)} measurements={measurements} units="m" onDecay={vi.fn()} />);
const item = (title: string | RegExp) => screen.getByRole('heading', { level: 3, name: title }).closest('li')!;

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

it('puts the best supported problem first and says how sure it is in words', () => {
  show();
  const first = document.querySelector<HTMLElement>('.plan-list > li')!;
  expect(within(first).getByText('Confirmed by both')).toBeTruthy();
  expect(within(item('Boom at 42.9 Hz')).getByText('High')).toBeTruthy();
  expect(screen.getByText(/The prediction fits this room well at 3 seats/)).toBeTruthy();
});

it('suggests checking the room when the prediction doesn’t fit', () => {
  show(measured, { ...demoVenue, room: { ...demoVenue.room, lengthM: 19, widthM: 12 } });
  expect(screen.getByText(/Check the room’s size/)).toBeTruthy();
  expect(screen.queryByText('Confirmed by both')).toBeNull();
  expect(screen.queryByText(/fits this room well/)).toBeNull();
});

it('lists the settings to enter, from measurements only', () => {
  show();
  const settings = within(screen.getByRole('region', { name: 'Settings to enter' }));
  expect(settings.getByText(/^Cut [\d.]+ dB at 4\d\.?\d* Hz with a Q of [\d.]+$/)).toBeTruthy();
  expect(settings.getByText('Add 9.9 ms to the left speaker')).toBeTruthy();
  cleanup();
  show(none);
  expect(within(screen.getByRole('region', { name: 'Settings to enter' })).getByText(/Measure at least three seats/)).toBeTruthy();
});

it('opens a preview from the keyboard, with a summary, a key and a table', async () => {
  show(none);
  const user = userEvent.setup();
  const boom = item('Boom at 80.1 Hz');
  expect(within(boom).getByText(/80\.1 Hz should be about \d+ dB quieter/)).toBeTruthy();
  const open = within(boom).getAllByText('Show preview')[0];
  open.closest('summary')!.focus();
  await user.click(open);
  const details = open.closest('details')!;
  expect(details.open).toBe(true);
  expect(within(details).getByRole('img', { name: /before and after/i })).toBeTruthy();
  expect(within(details).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Now', 'After, estimated']);
  expect(within(details).getAllByRole('columnheader', { hidden: true }).map((h) => h.textContent)).toEqual(['Pitch', 'Now', 'After, estimated']);
});

it('marks a move that wouldn’t help, instead of recommending it', () => {
  show(none);
  expect(within(item('Boom at 51.5 Hz')).getByText('Not worth it here')).toBeTruthy();
  expect(within(item('Boom at 80.1 Hz')).queryByText('Not worth it here')).toBeNull();
});

it('keeps each problem short: the first fix shows, and the rest open on request', () => {
  show(none);
  const boom = item('Boom at 80.1 Hz');
  const more = within(boom).getByText(/^Other options \(\d+\)$/).closest('details')!;
  expect(more.open).toBe(false);
  expect(within(boom).getByRole('heading', { name: 'Placement' }).closest('details')).toBeNull();
  expect(within(more).getByRole('heading', { name: 'Materials', hidden: true })).toBeTruthy();
});

it('puts pitches to leave alone after everything there is to fix', () => {
  const dip = seats.map((s, i) => ({ ...s, levelDb: s.levelDb.map((v, k) => (Math.abs(k - 60 - i) < 4 ? v - 30 : v)) }));
  show({ seats: dip, pairs: [] });
  const alone = screen.getByText(/^Leave alone \(\d\)$/).closest('details')!;
  expect(within(alone).getAllByText(/^(Weak spot|Cancellation) at/).length).toBeGreaterThan(0);
  expect(document.querySelector('section > .plan-list')!.textContent).not.toMatch(/Weak spot|Cancellation/);
});

it('uses the measured decay in the prediction, and can go back', async () => {
  autosave({ venue: demoVenue, measurements: { seats: seats.map((s) => ({ ...s, decay: { ...s.decay, 500: { seconds: 1.6, method: 'T30' }, 1000: { seconds: 1.6, method: 'T30' } } })), pairs: [] } }, 'm');
  location.hash = '#fix';
  render(<App />);
  const user = userEvent.setup();
  expect(screen.getByText('Your measurements say sound lingers for 1.6 seconds. The prediction uses 1.2.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Use the measured time' }));
  expect(screen.getByText('The prediction now uses the measured 1.6 seconds.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Go back to 1.2 seconds' }));
  await user.click(screen.getByRole('button', { name: 'Go back to 1.2 seconds' }));
  expect(screen.getByRole('button', { name: 'Use the measured time' })).toBeTruthy();
  await vi.waitFor(() => expect(loadAutosave().project!.venue.knownDecayS).toBe(1.2), { timeout: 2000 });
});

it('never offers a simulated decay as the real one, and says the results are simulated', () => {
  show({ seats: seats.map((s) => ({ ...s, source: 'simulated' as const })), pairs: [] });
  expect(screen.queryByRole('button', { name: 'Use the measured time' })).toBeNull();
  expect(screen.getByText(/These measurements are simulated/)).toBeTruthy();
  expect(screen.queryByText('Confirmed by both')).toBeNull();
});

it('shows a plan for a described room, even with nothing placed in it', () => {
  show(none, { ...emptyVenue, room: { lengthM: 20, widthM: 12, heightM: 5 } });
  expect(screen.queryByText(/nothing to plan yet/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Print plan' })).toBeTruthy();
  expect(document.querySelectorAll('.plan-list > li').length).toBeGreaterThan(3);
});

it('doesn’t suggest moving the subwoofer when the preview says that won’t help', () => {
  const ringing = [0, 1, 2].map((i) => {
    const s = seatIn(REAL, i);
    const at = (hz: number) => 14 * Math.exp(-((Math.log2(hz / 51.5) * 24) ** 2) / 4);
    return { ...s, levelDb: GRID.map(at), waterfall: { ...s.waterfall, db: s.waterfall.db.map((_, k) => Array(60).fill(-1 * k)) } };
  });
  show({ seats: ringing, pairs: [] });
  const boom = item('Boom at 51.5 Hz');
  expect(within(boom).getByRole('heading', { name: 'Treatment' })).toBeTruthy();
  expect(within(boom).getByText('Not worth it here')).toBeTruthy();
  expect(boom.textContent).not.toContain('Try moving the subwoofer first');
});

it('says what it can’t tell yet, instead of saying no settings are needed', () => {
  const flat = seats.map((s) => ({ ...s, levelDb: GRID.map(() => 0) }));
  const settings = () => screen.getByRole('region', { name: 'Settings to enter' }).textContent;
  show({ seats: flat, pairs: [] });
  expect(settings()).toContain('Your measurements don’t call for any EQ.');
  expect(settings()).toContain('Compare timing on Measure to get a delay.');
  cleanup();
  show({ seats: flat.map((s, i) => ({ ...s, output: (['both', 'left', 'right'] as const)[i] })), pairs: [{ ...pair, timing: { ...pair.timing, offsetMs: 0 } }] });
  expect(settings()).toContain('Measure at least three seats with the same speakers to get EQ settings.');
  expect(settings()).toContain('Your measurements don’t call for a delay.');
});

it('tells an empty project where to start', () => {
  show(none, emptyVenue);
  expect(screen.getByRole('link', { name: 'Describe your room' }).getAttribute('href')).toBe('#predict');
  expect(screen.getByRole('link', { name: 'Measure a seat' }).getAttribute('href')).toBe('#measure');
  expect(document.querySelector('.plan-list')).toBeNull();
});

it('is the third step in the menu', () => {
  location.hash = '#fix';
  render(<App />);
  const nav = within(screen.getByRole('navigation', { name: 'Pages' }));
  expect(nav.getAllByRole('link').map((l) => l.textContent)).toEqual(['Predict', 'Measure', 'Fix', 'How to use']);
  expect(document.title).toBe('Fix | Room Analyzer');
  expect(screen.getByRole('heading', { level: 2, name: 'Your plan for Sample club' })).toBeTruthy();
});
