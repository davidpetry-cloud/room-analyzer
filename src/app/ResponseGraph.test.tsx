// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { lowResponse } from '../acoustics/response';
import { demoVenue } from '../data/demoVenue';
import { ResponseGraph } from './ResponseGraph';

afterEach(cleanup);
const points = lowResponse(demoVenue.room, 343.2, 1.2, { x: 2, y: 3.5, z: 0.3 }, { x: 9.5, y: 5, z: 1.6 }, 89);

it('names the loudest pitch in a sentence', () => {
  render(<ResponseGraph points={points} problems={[]} />);
  const loudest = points.reduce((a, b) => (b.db > a.db ? b : a));
  expect(screen.getByTestId('response-summary').textContent).toContain(`${loudest.hz.toFixed(0)} Hz`);
});

it('offers the same data as a table, one row per third octave', () => {
  render(<ResponseGraph points={points} problems={[]} />);
  const summary = screen.getByText('Show as a table');
  expect(summary.tagName).toBe('SUMMARY');
  const table = summary.parentElement!.querySelector('table')!;
  const rows = [...table.querySelectorAll('tbody th')].map((th) => th.textContent);
  expect(rows).toEqual(['20 Hz', '25 Hz', '31.5 Hz', '40 Hz', '50 Hz', '63 Hz', '80 Hz']);
});

it('asks for a speaker when there is none', () => {
  render(<ResponseGraph points={null} problems={[]} />);
  expect(screen.getByText('Add a speaker to see this graph.')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('explains the listening mode next to its button', () => {
  const { container } = render(<ResponseGraph points={points} problems={[]} />);
  expect(within(container).getByRole('button', { name: 'Listen to this graph' })).toBeTruthy();
  expect(container.textContent).toContain('A higher tone means louder bass.');
});
