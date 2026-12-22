import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Microphone } from './microphone';
import { playAndRecord } from './session';

const close = vi.fn();
const build = vi.fn();
let rate = 48000;
let channels = 2;
class FakeContext {
  sampleRate = rate;
  currentTime = 0;
  destination = { maxChannelCount: channels };
  audioWorklet = { addModule: () => new Promise(() => {}) };
  createGain = () => ({ connect: vi.fn(), gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() } });
  createBufferSource = () => ({ connect: vi.fn() });
  close = close;
}
const track = Object.assign(new EventTarget(), { readyState: 'live' });
const mic = { stream: { getAudioTracks: () => [track] } } as unknown as Microphone;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('AudioContext', FakeContext);
});
afterEach(() => {
  rate = 48000;
  channels = 2;
  vi.unstubAllGlobals();
});

it('refuses phone-call sound quality, which can’t carry the whole sweep', async () => {
  rate = 16000;
  const { result } = playAndRecord(mic, build, () => {});
  expect(await result).toEqual({ ok: false, reason: 'lowRate' });
  expect(build).not.toHaveBeenCalled();
});

it('accepts CD quality', async () => {
  rate = 44100;
  const { result, stop } = playAndRecord(mic, build, () => {});
  stop();
  expect(await result).toEqual({ ok: false, reason: 'stopped' });
});

it('refuses to compare speakers when the computer plays one channel', async () => {
  channels = 1;
  const { result } = playAndRecord(mic, build, () => {}, true);
  expect(await result).toEqual({ ok: false, reason: 'mono' });
});

it('compares speakers when the browser doesn’t say how many channels there are', async () => {
  channels = 0;
  const { result, stop } = playAndRecord(mic, build, () => {}, true);
  stop();
  expect(await result).toEqual({ ok: false, reason: 'stopped' });
});
