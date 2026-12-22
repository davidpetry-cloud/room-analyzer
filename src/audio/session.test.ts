import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Microphone } from './microphone';
import { playAndRecord } from './session';

const close = vi.fn();
const build = vi.fn();
let rate = 48000;
class FakeContext {
  sampleRate = rate;
  currentTime = 0;
  destination = { maxChannelCount: 2 };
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
afterEach(() => vi.unstubAllGlobals());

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
