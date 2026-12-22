// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as live from '../../audio/live';
import type { Microphone } from '../../audio/microphone';
import { LiveAnalyzer } from './LiveAnalyzer';

vi.mock('../../audio/live', async (original) => ({ ...(await original<typeof live>()), startLive: vi.fn() }));
const mic = { stream: {} } as Microphone;
const stop = vi.fn();
let send: (levels: number[]) => void;
const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
const loudAt = (i: number) => live.LIVE_HZ.map((_, k) => (k === i ? -20 : -80));

beforeEach(() => {
  vi.clearAllMocks();
  motion(false);
  vi.mocked(live.startLive).mockImplementation((_m, _o, onLevels) => ((send = onLevels), stop));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const start = () => userEvent.click(screen.getByRole('button', { name: 'Start live view' }));

it('starts only when asked, and always says what it can’t do', async () => {
  render(<LiveAnalyzer mic={mic} busy={false} />);
  expect(live.startLive).not.toHaveBeenCalled();
  expect(screen.getByText(/This shows the room and the music together, so it can’t tell you what to EQ/)).toBeTruthy();
  await start();
  expect(live.startLive).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole('button', { name: 'Stop live view' }));
  expect(stop).toHaveBeenCalled();
});

it('needs the microphone', () => {
  render(<LiveAnalyzer mic={null} busy={false} />);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start live view' }).disabled).toBe(true);
});

it('offers three smoothing speeds', async () => {
  render(<LiveAnalyzer mic={mic} busy={false} />);
  await start();
  const seconds = [];
  for (const name of ['Fast', 'Medium', 'Slow']) {
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Smoothing' }), name);
    seconds.push(vi.mocked(live.startLive).mock.lastCall![1].smoothingS);
  }
  expect(seconds[0]).toBeLessThan(seconds[1]);
  expect(seconds[1]).toBeLessThan(seconds[2]);
});

it('updates at most twice a second with reduced motion', async () => {
  motion(true);
  render(<LiveAnalyzer mic={mic} busy={false} />);
  await start();
  expect(vi.mocked(live.startLive).mock.lastCall![1].everyMs).toBeGreaterThanOrEqual(500);
});

it('updates the words every 2 seconds, without interrupting screen readers', async () => {
  render(<LiveAnalyzer mic={mic} busy={false} />);
  await start();
  vi.useFakeTimers();
  vi.setSystemTime(Date.now() + 10_000);
  act(() => send(loudAt(3)));
  const words = () => screen.getByTestId('summary').textContent!;
  const first = words();
  expect(first).toContain(`${live.LIVE_HZ[3].toFixed(0)} Hz`);
  act(() => send(loudAt(12)));
  expect(words()).toBe(first);
  vi.setSystemTime(Date.now() + 2100);
  act(() => send(loudAt(12)));
  expect(words()).toContain(`${live.LIVE_HZ[12].toFixed(0)} Hz`);
  expect(screen.getByTestId('summary').closest('[aria-live], [role="status"]')).toBeNull();
});

it('stops for a sweep, and when the microphone goes', async () => {
  const { rerender } = render(<LiveAnalyzer mic={mic} busy={false} />);
  await start();
  rerender(<LiveAnalyzer mic={mic} busy />);
  expect(stop).toHaveBeenCalledTimes(1);
  rerender(<LiveAnalyzer mic={mic} busy={false} />);
  await start();
  rerender(<LiveAnalyzer mic={null} busy={false} />);
  expect(stop).toHaveBeenCalledTimes(2);
});
