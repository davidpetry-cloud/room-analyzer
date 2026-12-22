// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

const go = (hash: string) => act(() => {
  location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
});
const menu = (name: string) => screen.getByText(name, { selector: 'summary span' }).closest('details')!;

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  delete document.documentElement.dataset.theme;
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

it('names each page in the browser tab', () => {
  render(<App />);
  expect(document.title).toBe('Predict | Room Analyzer');
  go('#measure');
  expect(document.title).toBe('Measure | Room Analyzer');
  go('#help');
  expect(document.title).toBe('How to use | Room Analyzer');
});

it('lets keyboard users skip the header', async () => {
  render(<App />);
  const user = userEvent.setup();
  await user.tab();
  expect(document.activeElement?.textContent).toBe('Skip to main content');
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your venue' }));
});

it('closes a menu with Escape, by pressing elsewhere, and after a choice, without losing focus', async () => {
  render(<App />);
  const user = userEvent.setup();
  const project = menu('Project');
  const summary = project.querySelector('summary')!;
  await user.click(summary);
  expect(project.open).toBe(true);
  await user.keyboard('{Escape}');
  expect(project.open).toBe(false);
  expect(document.activeElement).toBe(summary);

  await user.click(summary);
  await user.click(screen.getByRole('heading', { name: 'Room plan' }));
  expect(project.open).toBe(false);

  await user.click(summary);
  await user.click(within(project).getByText('New room'));
  expect(project.open).toBe(false);
  expect(document.activeElement).toBe(summary);
  expect(screen.getByText('Started a new room.')).toBeTruthy();
});

it('follows the device until a theme is chosen, then remembers the choice', async () => {
  render(<App />);
  const user = userEvent.setup();
  const theme = () => within(within(menu('Settings')).getByRole('group', { name: 'Theme', hidden: true }));
  await user.click(menu('Settings').querySelector('summary')!);
  expect((theme().getByLabelText('Auto') as HTMLInputElement).checked).toBe(true);
  expect(document.documentElement.dataset.theme).toBeUndefined();
  await user.click(theme().getByLabelText('Dark'));
  expect(document.documentElement.dataset.theme).toBe('dark');
  cleanup();
  delete document.documentElement.dataset.theme;
  render(<App />);
  expect(document.documentElement.dataset.theme).toBe('dark');
  await user.click(theme().getByLabelText('Auto'));
  expect(document.documentElement.dataset.theme).toBeUndefined();
});

it('points from Predict to the next step', () => {
  render(<App />);
  expect(screen.getByRole('link', { name: 'Next: measure the real room' }).getAttribute('href')).toBe('#measure');
});
