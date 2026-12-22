// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Venue } from '../acoustics/types';
import { analyze } from '../advice/problems';
import { demoVenue } from '../data/demoVenue';
import { combinedPressure, RoomView } from './RoomView';

afterEach(cleanup);
const problems = analyze(demoVenue).problems;
const wave = (n: string) => problems.find((p) => p.modes?.[0]?.n.join() === n)!;
const show = (problem = wave('4,0,0'), onMove = vi.fn<(v: Venue) => void>()) => {
  render(<RoomView venue={demoVenue} problem={problem} units="m" onMove={onMove} />);
  return onMove;
};

it('moves an item with the arrow keys', () => {
  const onMove = show();
  const main = screen.getByRole('button', { name: /^LM Left main, downstage right, 3 m from the upstage wall, 1.5 m from the house left wall, 2.5 m above the house floor/ });
  fireEvent.keyDown(main, { key: 'ArrowRight' });
  expect(onMove.mock.lastCall![0].speakers[0]!.pos).toEqual({ x: 3.1, y: 1.5, z: 2.5 });
  fireEvent.keyDown(main, { key: 'PageUp' });
  expect(onMove.mock.lastCall![0].speakers[0]!.pos).toEqual({ x: 3, y: 1.5, z: 2.6 });
});

it('stops items at the walls', () => {
  const onMove = vi.fn<(v: Venue) => void>();
  const venue = { ...demoVenue, instruments: [{ ...demoVenue.instruments[0]!, pos: { x: 0.05, y: 3, z: 1 } }] };
  render(<RoomView venue={venue} problem={undefined} units="m" onMove={onMove} />);
  fireEvent.keyDown(screen.getByRole('button', { name: /^BG Bass guitar/ }), { key: 'ArrowLeft' });
  expect(onMove.mock.lastCall![0].instruments[0]!.pos.x).toBe(0);
});

it('marks the quiet lines of a standing wave', () => {
  show();
  expect(document.querySelectorAll('.top-view .quiet-line')).toHaveLength(4);
  expect(document.querySelectorAll('.side-view .quiet-line')).toHaveLength(4);
});

it('shows a floor-to-ceiling wave in the side view only', () => {
  show(wave('0,0,1'));
  expect(document.querySelectorAll('.top-view .quiet-line')).toHaveLength(0);
  expect(document.querySelectorAll('.side-view .quiet-line')).toHaveLength(1);
});

it('drops the pressure map for other kinds of problem', () => {
  show(problems.find((p) => p.kind === 'flutter')!);
  expect(document.querySelector('.pressure')).toBeNull();
});

it('draws no quiet lines when two waves share a pitch, because neither line is quiet', () => {
  show(problems.find((p) => p.modes?.length === 2)!);
  expect(document.querySelectorAll('.quiet-line')).toHaveLength(0);
  expect(document.querySelector('.pressure')).toBeTruthy();
  expect(screen.queryByText('Quietest line')).toBeNull();
});

it('averages two waves, so only spots where both are loud look loudest', () => {
  const stacked = problems.find((p) => p.modes?.length === 2)!;
  const corner = { x: 0, y: 0, z: 1.6 };
  expect(combinedPressure(stacked.modes!, demoVenue.room, corner)).toBeCloseTo(1, 6);
  const quietAlongLength = { x: 1.25, y: 0, z: 1.6 };
  expect(combinedPressure(stacked.modes!, demoVenue.room, quietAlongLength)).toBeCloseTo(Math.SQRT1_2, 6);
});

it('shows placed seats by number and moves them with the arrow keys', () => {
  const onMoveSeat = vi.fn();
  const seats = [
    { id: 'a', name: 'Front', position: { x: 6, y: 2.5 } },
    { id: 'b', name: 'No place yet' },
    { id: 'c', name: 'Back', position: { x: 14.95, y: 5 } },
    { id: 'd', name: 'Outside', position: { x: 40, y: 5 } },
  ];
  render(<RoomView venue={demoVenue} problem={undefined} units="m" onMove={vi.fn()} seats={seats} onMoveSeat={onMoveSeat} />);
  fireEvent.keyDown(screen.getByRole('button', { name: /^1 Front, measured seat, house left, 6 m from the upstage wall, 2.5 m from the house left wall/ }), { key: 'ArrowDown' });
  expect(onMoveSeat).toHaveBeenLastCalledWith('a', { x: 6, y: 2.4 });
  fireEvent.keyDown(screen.getByRole('button', { name: /^3 Back/ }), { key: 'ArrowRight' });
  expect(onMoveSeat).toHaveBeenLastCalledWith('c', { x: 15, y: 5 });
  expect(screen.queryByRole('button', { name: /No place yet|Outside/ })).toBeNull();
  expect(screen.getByRole('list', { name: 'Items in the drawing' }).textContent).toContain('1 Front');
});

it('draws stage left above stage right, as seen from above with the audience on the right', () => {
  show(undefined);
  const down = (name: RegExp) => Number(/ ([\d.]+)\)$/.exec(screen.getByRole('button', { name }).getAttribute('transform')!)![1]);
  expect(down(/^RM Right main, downstage left/)).toBeLessThan(down(/^LM Left main, downstage right/));
  const label = (text: string) => Number([...document.querySelectorAll('.top-view text')].find((t) => t.textContent === text)!.getAttribute('y'));
  expect(label('Stage left')).toBeLessThan(label('Stage right'));
  expect(label('House right')).toBeLessThan(label('House left'));
});

it('moves items the way the arrow points', () => {
  const onMove = show();
  const main = screen.getByRole('button', { name: /^LM Left main/ });
  fireEvent.keyDown(main, { key: 'ArrowUp' });
  expect(onMove.mock.lastCall![0].speakers[0]!.pos.y).toBe(1.6);
  fireEvent.keyDown(main, { key: 'ArrowDown' });
  expect(onMove.mock.lastCall![0].speakers[0]!.pos.y).toBe(1.4);
});

it('highlights the stage right wall at the bottom of the top view', () => {
  render(<RoomView venue={demoVenue} problem={{ ...wave('4,0,0'), surfaces: ['leftWall'] }} units="m" onMove={vi.fn()} />);
  expect(document.querySelector('.top-view .problem-edge')!.getAttribute('d')).not.toMatch(/^M0 0H/);
});

it('shows and announces the size of the stage', () => {
  show(undefined);
  for (const word of ['Upstage', 'Downstage']) expect(document.querySelector('.top-view')!.textContent).toContain(word);
  const plot = screen.getByRole('img', { name: /The stage is 8 m wide, 4 m deep and 1 m high\. .*On it: .*Kick drum, center stage/ });
  for (const word of ['8 m wide', '4 m deep', 'Upstage', 'Downstage', 'Stage right', 'Stage left', 'House (audience)']) expect(plot.textContent).toContain(word);
});

it('shows how far each side of the stage is from its wall', () => {
  render(<RoomView venue={{ ...demoVenue, stage: { ...demoVenue.stage, y0: 0.5, y1: 8 } }} problem={undefined} units="m" onMove={vi.fn()} />);
  const plot = screen.getByRole('img', { name: /Stage right is 0\.5 m from the house left wall, and stage left is 2 m from the house right wall/ });
  expect(plot.textContent).toContain('0.5 m to wall');
  expect(plot.textContent).toContain('2 m to wall');
});

it('leaves out the stage plot when there is no stage', () => {
  render(<RoomView venue={{ ...demoVenue, stage: { x0: 0, x1: 0, y0: 0, y1: 0, heightM: 0 } }} problem={undefined} units="m" onMove={vi.fn()} />);
  expect(document.querySelector('.stage-plot')).toBeNull();
});

it('stacks the side view as seen from house left, with the nearest item in front', () => {
  show(undefined);
  const marks = [...document.querySelectorAll('.side-view .marker')].map((m) => m.textContent);
  expect(marks.indexOf('LM')).toBeGreaterThan(marks.indexOf('RM'));
});

it('keeps the name of each stage area clear of the markers', () => {
  show(undefined);
  const markers = [...document.querySelectorAll('.stage-plot .marker')].map((m) => /translate\(([\d.]+) ([\d.]+)\)/.exec(m.getAttribute('transform')!)!.slice(1).map(Number));
  const names = [...document.querySelectorAll('.stage-area')];
  expect(names).toHaveLength(9);
  for (const name of names) {
    const [x, y] = [Number(name.getAttribute('x')), Number(name.getAttribute('y'))];
    const left = name.getAttribute('text-anchor') === 'end' ? x - 62 : x;
    for (const [mx, my] of markers) expect(mx! + 13 < left || mx! - 13 > left + 62 || my! + 13 < y - 11 || my! - 13 > y + 17).toBe(true);
  }
});
