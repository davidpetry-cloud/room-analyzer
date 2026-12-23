// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { SeatResult } from '../../measure/analyze';
import { sampleMeasurements } from '../../data/sampleMeasurements';
import { GRID, levels, WATERFALL_HZ, waterfall } from '../../measure/curves';
import { simulatedImpulse } from '../../measure/simulate';
import { playCurve } from '../sonify';
import { SeatGraphs } from './SeatGraphs';

vi.mock('../sonify', () => ({ playCurve: vi.fn(() => vi.fn()) }));
afterEach(cleanup);

const FS = 48000;
const empty = { 125: null, 250: null, 500: null, 1000: null, 2000: null, 4000: null };
const seat = (id: string, name: string, patch: Partial<SeatResult> = {}): SeatResult => ({
  id, name, source: 'measured', output: 'both', calibrated: true, processed: false, clearDb: Array(240).fill(60), signalToNoiseDb: 40,
  levelDb: GRID.map(() => -20), phaseDeg: GRID.map(() => 10),
  impulse: Array.from({ length: 400 }, (_, i) => (i === 10 ? 1 : i === 40 ? -0.5 : 0)),
  waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) },
  decay: { ...empty, 500: { seconds: 1.04, method: 'T30' } },
  ...patch,
});
const impulse = simulatedImpulse({ delayMs: 20, decayS: 1, modes: [{ hz: 42.9, gainDb: 14, decayS: 2 }], seed: 4 }, FS, 2.5);
const boomy = seat('boom', 'Boomy corner', { levelDb: levels(impulse, FS), waterfall: waterfall(impulse, 960, FS) });

const figure = (name: string) => within(screen.getByRole('group', { name }));
const pitchIn = (text: string) => Number(/([\d.]+) Hz/.exec(text)![1]);
const show = (seats: SeatResult[], quiet = false) => render(<SeatGraphs seats={seats} findings={[]} quiet={quiet} levelDb={-40} />);

it.each(['Frequency response', 'Phase', 'Reflections', 'Fading sound'])('gives %s a summary, a name and a table', (name) => {
  show([boomy]);
  const chart = figure(name);
  expect(chart.getByRole('img').getAttribute('aria-label')!.length).toBeGreaterThan(20);
  expect(chart.getByTestId('summary').textContent!.length).toBeGreaterThan(20);
  expect(chart.getByText('Show as a table')).toBeTruthy();
  expect(chart.getByRole('table', { hidden: true })).toBeTruthy();
});

it('names the boom in words', () => {
  show([boomy]);
  for (const name of ['Frequency response', 'Fading sound']) {
    const hz = pitchIn(figure(name).getByTestId('summary').textContent!);
    expect(Math.abs(Math.log2(hz / 42.9)), name).toBeLessThan(1 / 6);
  }
});

it('admits when noise hides which pitch fades last', () => {
  show([seat('a', 'Bar', { clearDb: Array(240).fill(20) })]);
  expect(figure('Fading sound').getByTestId('summary').textContent).toBe('At Bar, the room was too noisy to say which pitch fades last.');
});

it('names the boom, not a pitch beside it that only seems to ring longer', () => {
  const { seats } = sampleMeasurements();
  for (const s of seats) {
    show([s]);
    const text = figure('Fading sound').getByTestId('summary').textContent!;
    expect(Math.abs(Math.log2(pitchIn(text) / 42.9)), text).toBeLessThan(1 / 6);
    expect(Math.abs(Number(/about ([\d.]+) seconds/.exec(text)![1]) - 2), text).toBeLessThanOrEqual(0.2);
    cleanup();
  }
}, 30_000);

it('says when phase is too weak to show', () => {
  show([seat('a', 'Bar', { phaseDeg: GRID.map((hz) => (hz < 40 ? null : 10)) })]);
  const phase = figure('Phase');
  expect(phase.getAllByText('Too weak to show').length).toBeGreaterThan(0);
  expect(phase.getByTestId('summary').textContent).toMatch(/gaps.*too weak/i);
});

it('reads out the strongest reflection', () => {
  show([seat('a', 'Bar')]);
  expect(figure('Reflections').getByTestId('summary').textContent).toContain('15.0 ms after the direct sound, 6 dB quieter');
});

it('lists decay by band, and admits when it can’t', () => {
  show([seat('a', 'Bar')]);
  const table = screen.getByRole('table', { name: /How long sound lingers/ });
  expect(within(table).getByRole('row', { name: '500 Hz 1.0 seconds T30' })).toBeTruthy();
  expect(within(table).getAllByText('Not enough signal')).toHaveLength(5);
});

it('averages the seats, and follows when one is removed', () => {
  const peak = (id: string, at: number) => seat(id, id, { levelDb: GRID.map((_, i) => (i === at ? 0 : -20)) });
  const { rerender } = show([peak('A', 30), peak('B', 100), peak('C', 100)]);
  const summary = () => figure('Frequency response').getByTestId('summary').textContent!;
  expect(summary()).toContain('Across 3 seats');
  expect(pitchIn(summary())).toBeCloseTo(GRID[100], -1);
  rerender(<SeatGraphs seats={[peak('A', 30)]} findings={[]} quiet={false} levelDb={-40} />);
  expect(summary()).toContain('At A');
  expect(pitchIn(summary())).toBeCloseTo(GRID[30], 0);
});

it('shows the seat you pick', async () => {
  const user = userEvent.setup();
  const { rerender } = show([seat('a', 'Bar'), seat('b', 'Door')]);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Seat to show' }), 'Door');
  expect(figure('Phase').getByTestId('summary').textContent).toContain('Door');
  rerender(<SeatGraphs seats={[seat('a', 'Bar')]} findings={[]} quiet={false} levelDb={-40} />);
  expect(figure('Phase').getByTestId('summary').textContent).toContain('Bar');
});

it('never averages seats measured with different speakers', async () => {
  const user = userEvent.setup();
  show([seat('a', 'Bar', { output: 'left' }), seat('b', 'Door', { output: 'right' }), seat('c', 'Desk', { output: 'left' })]);
  const summary = () => figure('Frequency response').getByTestId('summary').textContent!;
  expect(summary()).toContain('Across 2 seats');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Speakers played' }), 'Right speaker');
  expect(summary()).toContain('At Door');
});

it('marks each suggested cut', () => {
  render(<SeatGraphs seats={[seat('a', 'Bar')]} quiet={false} levelDb={-40} findings={[{
    id: 'eq', verdict: 'EQ', label: 'Measured', title: '', why: '', action: '', limits: '', safety: [], output: 'both', eq: { hz: 120, gainDb: -6, q: 5 },
  }]} />);
  expect(figure('Frequency response').getByText('Cut 120 Hz')).toBeTruthy();
});

it('can be listened to, but not during a sweep', async () => {
  const user = userEvent.setup();
  const { rerender } = show([boomy]);
  await user.click(screen.getByRole('button', { name: 'Listen to this graph' }));
  expect(playCurve).toHaveBeenCalledOnce();
  const stop = vi.mocked(playCurve).mock.results[0].value;
  rerender(<SeatGraphs seats={[boomy]} findings={[]} quiet levelDb={-40} />);
  expect(stop).toHaveBeenCalled();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /Listen to this graph|Stop/ }).disabled).toBe(true);
});
