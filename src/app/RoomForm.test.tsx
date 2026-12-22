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

  it('sets the stage by width and depth, and moves it without resizing it', async () => {
    const user = start();
    await retype(user, box('Width, stage right to stage left'), '6');
    await retype(user, box('Depth, upstage to downstage'), '3');
    await vi.waitFor(() => expect(saved().stage).toMatchObject({ x0: 0, x1: 3, y0: 1, y1: 7 }), { timeout: 2000 });
    await retype(user, box('Upstage edge, from upstage wall'), '2');
    await retype(user, box('Stage right edge to house left wall'), '1.5');
    await vi.waitFor(() => expect(saved().stage).toMatchObject({ x0: 2, x1: 5, y0: 1.5, y1: 7.5, heightM: 1 }), { timeout: 2000 });
  });

  it('asks for the gap on both sides of the stage, and keeps its width when either changes', async () => {
    const user = start();
    const right = () => box('Stage right edge to house left wall');
    const left = () => box('Stage left edge to house right wall');
    expect([right().value, left().value]).toEqual(['1', '1']);
    await retype(user, left(), '0.5');
    expect(right().value).toBe('1.5');
    await vi.waitFor(() => expect(saved().stage).toMatchObject({ y0: 1.5, y1: 9.5 }), { timeout: 2000 });
    await retype(user, right(), '0.25');
    expect(left().value).toBe('1.75');
    await retype(user, box('Width, stage right to stage left'), '6');
    expect([right().value, left().value]).toEqual(['0.25', '3.75']);
  });

  it('shows no gap when the stage is wider than the room', async () => {
    const user = start();
    await retype(user, box('Width, stage right to stage left'), '20');
    expect(box('Stage left edge to house right wall').value).toBe('0');
    await retype(user, box('Stage left edge to house right wall'), '3');
    expect(errorOf(box('Stage left edge to house right wall'))).toContain('Enter a distance');
  });

  it('uses a depth that becomes valid when the stage moves', async () => {
    const user = start();
    await retype(user, box('Upstage edge, from upstage wall'), '50');
    await retype(user, box('Depth, upstage to downstage'), '20');
    expect(errorOf(box('Depth, upstage to downstage'))).toContain('Enter a depth');
    await retype(user, box('Upstage edge, from upstage wall'), '5');
    expect(errorOf(box('Depth, upstage to downstage'))).toBeNull();
    await vi.waitFor(() => expect(saved().stage).toMatchObject({ x0: 5, x1: 25 }), { timeout: 2000 });
  });

  it('moves the audience without resizing it', async () => {
    const user = start();
    await retype(user, box('Front row, from upstage wall'), '16');
    await vi.waitFor(() => expect(saved().audience).toMatchObject({ x0: 16, x1: 25, y0: 1, y1: 9 }), { timeout: 2000 });
  });

  it('says where each speaker and instrument stands', () => {
    start();
    expect(screen.getByRole('group', { name: 'Left main' }).textContent).toContain('Downstage right');
    expect(screen.getByRole('group', { name: 'Kick drum' }).textContent).toContain('Center stage');
  });

  it.each([['Length', 0, '197'], ['Height', 0, '66'], ['Depth, upstage to downstage', 0, '197']] as const)(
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
