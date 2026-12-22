// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

const go = (hash: string) =>
  act(() => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

it('opens from the bottom of every page and from the directions, and moves focus to it', () => {
  render(<App />);
  for (const hash of ['#predict', '#measure', '#fix', '#help']) {
    go(hash);
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'The math' });
    expect(link.getAttribute('href')).toBe('#math');
  }
  expect(within(screen.getByRole('main')).getByRole('link', { name: 'See the math' }).getAttribute('href')).toBe('#math');
  go('#math');
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'The math' }));
  expect(document.title).toBe('The math | Room Analyzer');
  expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'The math' }).getAttribute('aria-current')).toBe('page');
});

it('gives each formula plain words, a spoken version, an example from this room and its source', () => {
  location.hash = '#math';
  render(<App />);
  const waves = screen.getByRole('article', { name: 'Pitch of a standing wave' });
  expect(within(waves).getByText(/speed of sound divided by two/).className).toBe('sr-only');
  expect(waves.querySelector('.formula [aria-hidden="true"]')!.textContent).toContain('√');
  expect(waves.textContent).toContain('42.9 Hz');
  const source = within(waves).getByRole('link');
  expect(source.getAttribute('href')).toMatch(/^https:/);
  expect(source.getAttribute('rel')).toBe('noreferrer');
});

it('follows the units setting, and says which limits are the app’s own', () => {
  location.hash = '#math';
  render(<App />);
  fireEvent.click(screen.getByText('Settings'));
  fireEvent.click(screen.getByRole('radio', { name: 'Feet' }));
  expect(screen.getByRole('article', { name: 'Pitch of a standing wave' }).textContent).toContain('13.1 ft (4 m)');
  expect(within(screen.getByRole('region', { name: 'Limits we chose' })).getAllByRole('listitem').length).toBeGreaterThanOrEqual(5);
});
