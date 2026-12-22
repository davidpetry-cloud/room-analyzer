// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

it('opens the directions from the steps at the top and moves focus to them', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: 'How to use' }).getAttribute('href')).toBe('#help');
  act(() => {
    location.hash = '#help';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(screen.getByRole('link', { name: 'How to use' }).getAttribute('aria-current')).toBe('page');
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'How to use Room Analyzer' }));
});

it('gives numbered directions for predicting and measuring, with the safety advice', () => {
  location.hash = '#help';
  render(<App />);
  for (const name of ['Predict problems without a microphone', 'Measure the real room']) {
    const part = screen.getByRole('region', { name });
    expect(within(part).getByRole('list').tagName).toBe('OL');
    expect(within(part).getAllByRole('listitem').length).toBeGreaterThanOrEqual(4);
  }
  expect(screen.getByText(/Turn your system down before the first sweep/)).toBeTruthy();
  expect(screen.getByText(/at least three seats/)).toBeTruthy();
});

it('credits David Petry on every page', () => {
  for (const hash of ['', '#measure', '#help']) {
    location.hash = hash;
    render(<App />);
    expect(within(screen.getByRole('contentinfo')).getByText(/Created by David Petry/)).toBeTruthy();
    cleanup();
  }
});

it('explains stage directions, and that house left is stage right', () => {
  location.hash = '#help';
  render(<App />);
  const part = screen.getByRole('region', { name: 'Stage directions' });
  for (const term of ['Upstage', 'Downstage', 'Center stage', 'Offstage', 'Apron', 'House']) expect(within(part).getByText(term)).toBeTruthy();
  expect(part.textContent).toContain('House left is stage right, and it’s where the left main speaker goes');
});
