// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_MEASUREMENTS, type Measurements } from '../../advice/measured';
import * as analysis from '../../audio/analysis';
import * as microphone from '../../audio/microphone';
import * as session from '../../audio/session';
import { demoVenue } from '../../data/demoVenue';
import { WATERFALL_HZ } from '../../measure/curves';
import type { SeatResult } from '../../measure/analyze';
import { App } from '../App';
import { exportProject } from '../storage';
import { MeasureView } from './MeasureView';
import { MESSAGES } from './messages';
import * as sonify from '../sonify';

vi.mock('../../audio/analysis');
vi.mock('../../audio/microphone');
vi.mock('../../audio/session');
vi.mock('../sonify');

const seat = (id: string, name: string): SeatResult => ({
  id, name, source: 'measured', output: 'both', calibrated: false, processed: false, clearDb: Array(240).fill(60), signalToNoiseDb: 40,
  levelDb: Array(240).fill(0), phaseDeg: Array(240).fill(0), impulse: [...Array(10).fill(0), 1, ...Array(389).fill(0)],
  waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) },
  decay: { 125: null, 250: null, 500: { seconds: 1, method: 'T30' }, 1000: { seconds: 1, method: 'T30' }, 2000: null, 4000: null },
});

const sample: Measurements = { seats: [{ ...seat('x', 'Sample seat'), source: 'simulated' }], pairs: [] };

const track = Object.assign(new EventTarget(), { label: 'USB mic' });
const mic = {
  stream: { getAudioTracks: () => [track] } as unknown as MediaStream,
  id: 'usb', label: 'USB mic', processing: { echo: 'off', noise: 'unknown', gain: 'on' }, stop: vi.fn(),
} satisfies microphone.Microphone;
let endRun: (r: session.RunResult) => void;
const stopRun = vi.fn(() => endRun({ ok: false, reason: 'stopped' }));
const recorded = { ok: true, recording: { samples: new Float32Array(1), sampleRate: 48000 }, timeline: {} } as unknown as session.RunResult;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  location.hash = '';
  vi.mocked(microphone.canMeasure).mockReturnValue(true);
  vi.mocked(microphone.openMicrophone).mockResolvedValue({ ok: true, mic });
  vi.mocked(microphone.listMicrophones).mockResolvedValue([{ id: 'usb', label: 'USB mic' }, { id: 'in', label: 'Built-in' }]);
  vi.mocked(session.playAndRecord).mockImplementation(() => ({ result: new Promise((r) => (endRun = r)), stop: stopRun }));
  vi.mocked(session.playCheck).mockResolvedValue(undefined);
  vi.mocked(sonify.playCurve).mockReturnValue(() => {});
  vi.mocked(analysis.analyzeSeatInWorker).mockImplementation(async (_r, _t, o) => ({ ok: true, seat: seat(o.id, o.name) }));
  vi.mocked(analysis.sampleInWorker).mockResolvedValue(sample);
  vi.mocked(analysis.analyzePairInWorker).mockImplementation(async (_r, _t, o) => ({
    ok: true, pair: { ...o, timing: { ok: true, offsetMs: 9.9, driftPpm: 10, identical: false } },
  }));
});
afterEach(cleanup);

function Page({ start = NO_MEASUREMENTS }: { start?: Measurements }) {
  const [measurements, setMeasurements] = useState(start);
  return <MeasureView venue={demoVenue} units="m" measurements={measurements} onChange={setMeasurements} onSample={setMeasurements} />;
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
async function ready(start?: Measurements) {
  const user = userEvent.setup();
  const view = render(<Page {...(start ? { start } : {})} />);
  await user.click(button('Turn on microphone'));
  return { user, ...view };
}
const finish = (r: session.RunResult) => act(async () => endRun(r));

it('does nothing with sound or the microphone until asked', () => {
  render(<Page />);
  expect(microphone.openMicrophone).not.toHaveBeenCalled();
  expect(session.playAndRecord).not.toHaveBeenCalled();
  expect(session.playCheck).not.toHaveBeenCalled();
  expect(button('Measure this seat').disabled).toBe(true);
  expect(screen.getByText(/Turn your system down first/)).toBeTruthy();
});

it('shows that the microphone is on, and what the browser is doing to it', async () => {
  const { user } = await ready();
  expect(screen.getByText('Microphone is on')).toBeTruthy();
  expect(screen.getByText(/automatic gain is still on/i)).toBeTruthy();
  expect(screen.getByText(/can’t confirm that noise suppression is off/i)).toBeTruthy();
  expect(screen.queryByText(/echo cancellation/i)).toBeNull();
  await user.click(button('Turn off'));
  expect(mic.stop).toHaveBeenCalled();
  expect(screen.queryByText('Microphone is on')).toBeNull();
});

it('sums up several unknown settings in one line', async () => {
  vi.mocked(microphone.openMicrophone).mockResolvedValue({ ok: true, mic: { ...mic, processing: { echo: 'off', noise: 'unknown', gain: 'unknown' } } });
  await ready();
  expect(screen.getByText(/can’t confirm that noise suppression and automatic gain are off/)).toBeTruthy();
});

it('switches to another microphone', async () => {
  const { user } = await ready();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Microphone' }), 'Built-in');
  expect(mic.stop).toHaveBeenCalled();
  expect(microphone.openMicrophone).toHaveBeenLastCalledWith('in');
});

it('starts at the quietest level and moves one step at a time', async () => {
  const { user } = await ready();
  expect(screen.getByText('Level 1 of 6, very quiet')).toBeTruthy();
  expect(button('Quieter').disabled).toBe(true);
  await user.click(button('A little louder'));
  expect(screen.getByText('Level 2 of 6, quiet')).toBeTruthy();
  for (let i = 0; i < 4; i++) await user.click(button('A little louder'));
  expect(button('A little louder').disabled).toBe(true);
});

it('measures a seat, with Stop in reach the whole time', async () => {
  const { user } = await ready();
  await user.clear(screen.getByRole('textbox', { name: 'Seat name' }));
  await user.type(screen.getByRole('textbox', { name: 'Seat name' }), 'Front row');
  await user.click(button('Measure this seat'));
  expect(document.activeElement).toBe(button('Stop'));
  expect(screen.getByRole('progressbar', { name: 'Measuring Front row' })).toBeTruthy();
  expect(button('A little louder').disabled).toBe(true);
  await finish(recorded);
  expect(screen.getByRole('status').textContent).toContain('Front row is measured.');
  expect(within(screen.getByRole('list', { name: 'Measured seats' })).getByText('Front row')).toBeTruthy();
  expect(document.activeElement).toBe(button('Measure this seat'));
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Seat name' }).value).toBe('Seat 2');
});

it('stops on Escape and saves nothing', async () => {
  const { user } = await ready();
  await user.click(button('Measure this seat'));
  await user.keyboard('{Escape}');
  expect(stopRun).toHaveBeenCalled();
  expect(analysis.analyzeSeatInWorker).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toContain('Stopped. Nothing was saved.');
});

it('can be canceled while the result is being worked out', async () => {
  let done!: (r: { ok: true; seat: SeatResult }) => void;
  vi.mocked(analysis.analyzeSeatInWorker).mockReturnValue(new Promise((r) => (done = r)));
  const { user } = await ready();
  await user.click(button('Measure this seat'));
  await finish(recorded);
  await user.click(button('Stop'));
  await act(async () => done({ ok: true, seat: seat('late', 'Late') }));
  expect(screen.queryByText('Late')).toBeNull();
});

it.each(['unplugged', 'sampleRate', 'lowRate', 'lost'] as const)('explains %s and keeps earlier results', async (reason) => {
  const { user } = await ready({ seats: [seat('a', 'Bar')], pairs: [] });
  await user.click(button('Measure this seat'));
  await finish({ ok: false, reason });
  expect(screen.getByRole('alert').textContent).toBe(MESSAGES[reason]);
  expect(screen.getByRole('heading', { name: 'Bar' })).toBeTruthy();
});

it.each(['silent', 'clipped', 'noisy', 'unheard'] as const)('refuses a %s recording and says what to do', async (reason) => {
  vi.mocked(analysis.analyzeSeatInWorker).mockResolvedValue({ ok: false, reason });
  const { user } = await ready();
  await user.click(button('Measure this seat'));
  await finish(recorded);
  expect(screen.getByRole('alert').textContent).toBe(MESSAGES[reason]);
  expect(screen.queryByRole('list', { name: 'Measured seats' })).toBeNull();
});

it.each(['refused', 'none', 'busy', 'unsupported'] as const)('explains a microphone that won’t open: %s', async (reason) => {
  vi.mocked(microphone.openMicrophone).mockResolvedValue({ ok: false, reason });
  await ready();
  expect(screen.getByRole('alert').textContent).toBe(MESSAGES[reason]);
});

it('notices the microphone being unplugged between measurements', async () => {
  await ready();
  act(() => void track.dispatchEvent(new Event('ended')));
  expect(screen.queryByText('Microphone is on')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('disconnected');
});

it('repeats and removes a seat', async () => {
  const { user } = await ready({ seats: [seat('a', 'Bar'), seat('b', 'Door')], pairs: [] });
  await user.click(button('Repeat Bar'));
  await finish(recorded);
  expect(vi.mocked(analysis.analyzeSeatInWorker).mock.calls[0][2]).toMatchObject({ id: 'a', name: 'Bar', output: 'both' });
  const list = screen.getByRole('list', { name: 'Measured seats' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  await user.click(button('Remove Door'));
  expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  expect(document.activeElement).not.toBe(document.body);
});

it('explains why a ninth seat can’t be added', async () => {
  await ready({ seats: Array.from({ length: 8 }, (_, i) => seat(`${i}`, `Seat ${i + 1}`)), pairs: [] });
  expect(screen.queryByRole('button', { name: 'Measure this seat' })).toBeNull();
  expect(screen.getByText(/measured 8 seats, the most this app compares/)).toBeTruthy();
});

it('compares left and right, and says what to do', async () => {
  const { user } = await ready();
  await user.click(button('Play left'));
  expect(session.playCheck).toHaveBeenCalledWith('left', -40);
  await user.click(button('Compare timing'));
  expect(vi.mocked(session.playAndRecord).mock.calls[0][3]).toBe(true);
  await finish(recorded);
  expect(screen.getByText('The right speaker arrives 9.9 ms later.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'The left speaker arrives 9.9 ms early' })).toBeTruthy();
});

it('loads a calibration file, and explains a bad one', async () => {
  const { user } = await ready();
  const input = screen.getByLabelText('Load calibration file');
  await user.upload(input, new File(['20 1\n20000 2'], 'umik.txt', { type: 'text/plain' }));
  expect(await screen.findByText('Calibrated with umik.txt')).toBeTruthy();
  await user.click(button('Measure this seat'));
  await finish(recorded);
  expect(vi.mocked(analysis.analyzeSeatInWorker).mock.calls[0][2].calibration?.name).toBe('umik.txt');
  await user.upload(input, new File(['hello'], 'notes.txt', { type: 'text/plain' }));
  expect((await screen.findByRole('alert')).textContent).toContain('notes.txt can’t be used');
  expect(screen.getByText('Calibrated with umik.txt')).toBeTruthy();
});

it('explains that phones can’t measure, but still shows results', () => {
  vi.mocked(microphone.canMeasure).mockReturnValue(false);
  render(<Page start={{ seats: [seat('a', 'Bar')], pairs: [] }} />);
  expect(screen.getByText(/Measuring needs a laptop or desktop/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Turn on microphone' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Bar' })).toBeTruthy();
});

it('turns everything off when the view closes', async () => {
  const { user, unmount } = await ready();
  await user.click(button('Measure this seat'));
  unmount();
  expect(stopRun).toHaveBeenCalled();
  expect(mic.stop).toHaveBeenCalled();
});

it('switches between Predict and Measure', async () => {
  const user = userEvent.setup();
  render(<App />);
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  expect(within(nav).getByRole('link', { name: 'Predict' }).getAttribute('aria-current')).toBe('page');
  await user.click(within(nav).getByRole('link', { name: 'Measure' }));
  act(() => {
    location.hash = '#measure';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  expect(within(nav).getByRole('link', { name: 'Measure' }).getAttribute('aria-current')).toBe('page');
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Set up' }));
  expect(screen.queryByRole('heading', { name: 'Room plan' })).toBeNull();
});

it('loads sample measurements, with a way back to your own', async () => {
  const user = userEvent.setup();
  localStorage.setItem('room-analyzer.project', exportProject({ venue: demoVenue, measurements: { seats: [seat('a', 'Bar')], pairs: [] } }));
  location.hash = '#measure';
  render(<App />);
  await user.click(button('Load sample measurements'));
  expect(await screen.findByRole('heading', { name: 'Sample seat' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Bar' })).toBeNull();
  expect(screen.getAllByText(/^Simulated\./).length).toBeGreaterThan(0);
  await user.click(button('Go back to your measurements'));
  expect(screen.getByRole('heading', { name: 'Bar' })).toBeTruthy();
});

it('never mixes sample and real measurements', async () => {
  const { user } = await ready(sample);
  await user.click(button('Measure this seat'));
  await finish(recorded);
  const list = screen.getByRole('list', { name: 'Measured seats' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  expect(within(list).queryByText('Sample seat')).toBeNull();
});

it('never plays a graph louder than the level you set', async () => {
  const { user } = await ready({ seats: [seat('a', 'Bar')], pairs: [] });
  await user.click(button('Listen to this graph'));
  expect(vi.mocked(sonify.playCurve).mock.calls[0][3]).toBe(-40);
  expect(screen.getByText(/no louder than the level you set/)).toBeTruthy();
});

it('tells the analysis when the computer is changing the sound', async () => {
  const { user } = await ready();
  await user.click(button('Measure this seat'));
  await finish(recorded);
  expect(vi.mocked(analysis.analyzeSeatInWorker).mock.calls[0][2].processed).toBe(true);
});

it('keeps the microphone list and its focus while switching', async () => {
  const { user } = await ready();
  let opened!: (r: Awaited<ReturnType<typeof microphone.openMicrophone>>) => void;
  vi.mocked(microphone.openMicrophone).mockReturnValue(new Promise((r) => (opened = r)));
  const list = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Microphone' });
  list.focus();
  await user.selectOptions(list, 'Built-in');
  expect(document.activeElement).toBe(list);
  expect(list.value).toBe('in');
  expect(screen.queryByText('Microphone is on')).toBeNull();
  expect(button('Measure this seat').disabled).toBe(true);
  await act(async () => opened({ ok: true, mic: { ...mic, id: 'in', label: 'Built-in' } }));
  expect(document.activeElement).toBe(list);
  expect(list.value).toBe('in');
  expect(screen.getByText('Microphone is on')).toBeTruthy();
});

it('keeps focus on the page when the other microphone won’t open', async () => {
  const { user } = await ready();
  vi.mocked(microphone.openMicrophone).mockResolvedValue({ ok: false, reason: 'busy' });
  const list = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Microphone' });
  list.focus();
  await user.selectOptions(list, 'Built-in');
  expect(screen.getByRole('alert').textContent).toBe(MESSAGES.busy);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Microphone' }));
});

it('uses the last microphone chosen, even if an earlier one opens later', async () => {
  const { user } = await ready();
  const opened: ((r: Awaited<ReturnType<typeof microphone.openMicrophone>>) => void)[] = [];
  vi.mocked(microphone.openMicrophone).mockImplementation(() => new Promise((r) => opened.push(r)));
  const list = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Microphone' });
  await user.selectOptions(list, 'Built-in');
  await user.selectOptions(list, 'USB mic');
  const stopEarly = vi.fn();
  await act(async () => opened[1]({ ok: true, mic }));
  await act(async () => opened[0]({ ok: true, mic: { ...mic, id: 'in', label: 'Built-in', stop: stopEarly } }));
  expect(stopEarly).toHaveBeenCalled();
  expect(list.value).toBe('usb');
});

async function openApp(own: SeatResult[]) {
  const user = userEvent.setup();
  localStorage.setItem('room-analyzer.project', exportProject({ venue: demoVenue, measurements: { seats: own, pairs: [] } }));
  location.hash = '#measure';
  render(<App />);
  await user.click(button('Load sample measurements'));
  await screen.findByRole('heading', { name: 'Sample seat' });
  await user.click(button('Turn on microphone'));
  await user.click(button('Measure this seat'));
  await finish(recorded);
  return user;
}

it('stops offering to remove the sample once a real seat has replaced it', async () => {
  await openApp([]);
  expect(screen.queryByRole('heading', { name: 'Sample seat' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Remove sample measurements' })).toBeNull();
});

it('puts your own seats back when a real seat replaces the sample', async () => {
  await openApp([seat('a', 'Bar'), seat('b', 'Door')]);
  const list = screen.getByRole('list', { name: 'Measured seats' });
  expect(within(list).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Bar', 'Door', expect.stringMatching(/^Seat/)]);
  expect(screen.queryByRole('button', { name: 'Go back to your measurements' })).toBeNull();
});

it('announces when the latest result could not be saved', async () => {
  const user = userEvent.setup();
  location.hash = '#measure';
  render(<App />);
  await user.click(button('Turn on microphone'));
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await user.click(button('Measure this seat'));
  await finish(recorded);
  const warning = await screen.findByText(/latest changes aren’t saved in this browser/, {}, { timeout: 2000 });
  expect(warning.closest('[aria-live="assertive"]')).toBeTruthy();
  full.mockRestore();
});

const field = (name: string, within_: HTMLElement) => within(within_).getByRole<HTMLInputElement>('textbox', { name });
const newSeat = () => screen.getByRole('group', { name: 'Position of this seat, optional' });
const placeOf = (name: string) => screen.getByRole('group', { name: `Position of ${name}`, hidden: true });

it('saves a seat’s position when one was given, and starts the next seat without one', async () => {
  const seen: Measurements[] = [];
  const Spy = () => {
    const [m, set] = useState(NO_MEASUREMENTS);
    seen.push(m);
    return <MeasureView venue={demoVenue} units="ft" measurements={m} onChange={set} onSample={set} />;
  };
  const user = userEvent.setup();
  render(<Spy />);
  await user.click(button('Turn on microphone'));
  await user.type(field('From upstage wall', newSeat()), '20');
  await user.type(field('From house left wall', newSeat()), '10');
  await user.click(button('Measure this seat'));
  await finish(recorded);
  const { position } = seen.at(-1)!.seats[0];
  expect(position!.x).toBeCloseTo(6.096);
  expect(position!.y).toBeCloseTo(3.048);
  expect(field('From upstage wall', newSeat()).value).toBe('');

  await user.click(button('Measure this seat'));
  await finish(recorded);
  expect(seen.at(-1)!.seats[1].position).toBeUndefined();

  // Repeating a seat measures the same place again.
  await user.click(button('Repeat Seat 1'));
  await finish(recorded);
  expect(seen.at(-1)!.seats[0].position).toEqual(position);
});

it('takes a position after measuring, and only uses it once both distances are in', async () => {
  let latest: Measurements = NO_MEASUREMENTS;
  const Spy = () => {
    const [m, set] = useState<Measurements>({ seats: [seat('a', 'Center')], pairs: [] });
    latest = m;
    return <MeasureView venue={demoVenue} units="m" measurements={m} onChange={set} onSample={set} />;
  };
  const user = userEvent.setup();
  render(<Spy />);
  await user.click(screen.getByText('Add a position'));
  await user.type(field('From upstage wall', placeOf('Center')), '9');
  expect(latest.seats[0].position).toBeUndefined();
  await user.type(field('From house left wall', placeOf('Center')), '5.4');
  expect(latest.seats[0].position).toEqual({ x: 9, y: 5.4 });
  expect(screen.getByText('9 m from the upstage wall, 5.4 m from the house left wall')).toBeTruthy();
  await user.clear(field('From house left wall', placeOf('Center')));
  expect(latest.seats[0].position).toBeUndefined();
  expect(field('From upstage wall', placeOf('Center')).value).toBe('9');
});

it('refuses a position outside the room and gives the range', async () => {
  const { user } = await ready();
  await user.type(field('From upstage wall', newSeat()), '16');
  expect(within(newSeat()).getByText(/Enter a distance between 0 and 15 m/)).toBeTruthy();
});

it('says when a room change left a seat outside', () => {
  render(<Page start={{ seats: [{ ...seat('a', 'Back row'), position: { x: 20, y: 5 } }], pairs: [] }} />);
  expect(screen.getByText('20 m from the upstage wall, 5 m from the house left wall. Outside the room, so it isn’t used.')).toBeTruthy();
});
