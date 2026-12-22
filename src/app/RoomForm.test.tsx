// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoVenue } from '../data/demoVenue';
import { App } from './App';
import { exportProject } from './storage';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('room-analyzer.units', 'm');
});
afterEach(cleanup);

const count = () => screen.getByRole('heading', { name: /likely problems?$/ }).textContent;
const length = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Length' });

it('keeps the last prediction and explains an empty length', async () => {
  const user = userEvent.setup();
  render(<App />);
  const before = count();
  await user.clear(length());
  expect(length()).toHaveProperty('ariaInvalid', 'true');
  expect(document.getElementById(length().getAttribute('aria-describedby')!)!.textContent).toBe(
    'Enter a length between 2 and 60 m (6.6 and 197 ft).',
  );
  expect(count()).toBe(before);
});

it('updates the prediction for a valid length', async () => {
  const user = userEvent.setup();
  render(<App />);
  const before = count();
  await user.clear(length());
  await user.type(length(), '22');
  expect(count()).not.toBe(before);
});

it('shows feet or meters', async () => {
  const user = userEvent.setup();
  render(<App />);
  const height = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Height' }).value;
  expect(height()).toBe('4');
  await user.click(screen.getByRole('radio', { name: 'Feet' }));
  expect(height()).toBe('13.1');
});

it('keeps the current project when a file can’t be opened', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.upload(screen.getByLabelText('Open project'), new File(['{broken'], 'venue.json', { type: 'application/json' }));
  expect((await screen.findByRole('alert')).textContent).toContain('This file is damaged');
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Venue name' }).value).toBe('Sample club');
});

it('opens a project and can undo it', async () => {
  const user = userEvent.setup();
  render(<App />);
  const text = exportProject({ ...demoVenue, name: 'The Basement' });
  await user.upload(screen.getByLabelText('Open project'), new File([text], 'venue.json', { type: 'application/json' }));
  const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Venue name' }).value;
  await vi.waitFor(() => expect(name()).toBe('The Basement'));
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  expect(name()).toBe('Sample club');
});

it('adds, names and removes a speaker', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByText('Speakers', { selector: 'summary *' }));
  await user.click(screen.getByRole('button', { name: 'Add speaker' }));
  const added = screen.getByRole('group', { name: 'Speaker 5' });
  await user.type(within(added).getByRole('textbox', { name: 'Name' }), '!');
  expect(screen.getByRole('group', { name: 'Speaker 5!' })).toBeTruthy();
  await user.click(within(screen.getByRole('group', { name: 'Speaker 5!' })).getByRole('button', { name: /^Remove/ }));
  expect(screen.queryByRole('group', { name: 'Speaker 5!' })).toBeNull();
});

it('says so when the browser won’t save', () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  render(<App />);
  expect(screen.getByText('Autosave is off in this browser. Export your project to keep it.')).toBeTruthy();
  blocked.mockRestore();
});

it('reopens the autosaved room', () => {
  localStorage.setItem('room-analyzer.project', exportProject({ ...demoVenue, name: 'Saved hall' }));
  render(<App />);
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Venue name' }).value).toBe('Saved hall');
});
