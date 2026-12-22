// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_MEASUREMENTS } from '../advice/measured';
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
  const text = exportProject({ venue: { ...demoVenue, name: 'The Basement' }, measurements: NO_MEASUREMENTS });
  await user.upload(screen.getByLabelText('Open project'), new File([text], 'venue.json', { type: 'application/json' }));
  const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Venue name' }).value;
  await vi.waitFor(() => expect(name()).toBe('The Basement'));
  await user.click(screen.getByRole('button', { name: 'Go back to Sample club' }));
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
  expect(screen.getByText('Your latest changes aren’t saved in this browser. Export your project to keep them.')).toBeTruthy();
  blocked.mockRestore();
});

it('reopens the autosaved room', () => {
  localStorage.setItem('room-analyzer.project', exportProject({ venue: { ...demoVenue, name: 'Saved hall' }, measurements: NO_MEASUREMENTS }));
  render(<App />);
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Venue name' }).value).toBe('Saved hall');
});

describe('after review', () => {
  const box = (name: string, i = 0) => screen.getAllByRole<HTMLInputElement>('textbox', { name })[i]!;
  const retype = async (user: ReturnType<typeof userEvent.setup>, field: HTMLInputElement, text: string) => {
    await user.clear(field);
    await user.type(field, text);
  };
  const start = (units = 'm') => {
    localStorage.setItem('room-analyzer.units', units);
    render(<App />);
    document.querySelectorAll('details').forEach((d) => (d.open = true));
    return userEvent.setup();
  };
  const saved = () => JSON.parse(localStorage.getItem('room-analyzer.project')!).venue;
  const errorOf = (field: HTMLInputElement) =>
    field.ariaInvalid === 'true' ? document.getElementById(field.getAttribute('aria-describedby')!)!.textContent : null;

  it('uses an edge that becomes valid when its partner changes', async () => {
    const user = start();
    const front = () => box('Front edge, from stage wall', 1);
    await retype(user, front(), '16');
    expect(errorOf(front())).toContain('Enter a distance');
    await vi.waitFor(() => expect(saved().audience.x0).toBe(5));
    await retype(user, box('Rear edge, from stage wall', 1), '25');
    expect(errorOf(front())).toBeNull();
    await vi.waitFor(() => expect(saved().audience).toMatchObject({ x0: 16, x1: 25 }), { timeout: 2000 });
  });

  it.each([['Length', 0, '197'], ['Height', 0, '66'], ['Front edge, from stage wall', 1, '46']] as const)(
    'accepts the limit it states for %s', async (name, i, text) => {
      const user = start('ft');
      await retype(user, box(name, i), text);
      expect(errorOf(box(name, i))).toBeNull();
    },
  );

  it('announces field errors', async () => {
    const user = start();
    const live = box('Length').closest('.field')!.querySelector('[aria-live="polite"]')!;
    expect(live.textContent).toBe('');
    await user.clear(box('Length'));
    expect(live.textContent).toContain('Enter a length');
  });

  it('reads 1,200 as twelve hundred square feet', async () => {
    const user = start('ft');
    await user.click(screen.getByRole('button', { name: 'Add panel or curtain' }));
    await retype(user, box('Area'), '1,200');
    await user.tab();
    expect(box('Area').value).toBe('1200');
  });

  it('explains what a known decay time overrides', async () => {
    const user = start();
    const decay = box('Known decay time (RT60), optional');
    const hint = () => document.getElementById(decay.getAttribute('aria-describedby')!)!.textContent;
    expect(hint()).toContain('panels won’t change it');
    await user.clear(decay);
    expect(hint()).toBe('Leave empty to estimate it from the surfaces.');
  });

  it('never loses a room when going back', async () => {
    const user = start();
    await user.click(screen.getByRole('button', { name: 'New room' }));
    await retype(user, box('Venue name'), 'My hall');
    await user.upload(screen.getByLabelText('Open project'), new File(['x'], 'x.json', { type: 'application/json' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Go back to Sample club' }));
    expect(box('Venue name').value).toBe('Sample club');
    await user.click(screen.getByRole('button', { name: 'Go back to My hall' }));
    expect(box('Venue name').value).toBe('My hall');
  });

  it('keeps focus nearby when something is removed', async () => {
    const user = start();
    await user.click(screen.getByRole('button', { name: 'Remove Left sub' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add speaker' }));
    await user.click(screen.getByRole('button', { name: 'Remove kick drum' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add instrument' }));
    await user.click(screen.getByRole('button', { name: 'Add panel or curtain' }));
    await user.click(screen.getByRole('button', { name: 'Remove panel 1' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add panel or curtain' }));
    await user.click(screen.getByRole('button', { name: 'New room' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your venue' }));
  });

  it('stays on the problem while its speaker moves', async () => {
    const user = start();
    await user.click(screen.getByRole('button', { name: /^Missing sound near 57/ }));
    screen.getByRole('button', { name: /^LM Left main/ }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('heading', { name: /^How to fix: Missing sound/ })).toBeTruthy();
  });
});
