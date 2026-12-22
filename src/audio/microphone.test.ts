import { afterEach, describe, expect, it, vi } from 'vitest';
import { canMeasure, listMicrophones, openMicrophone } from './microphone';

const track = (settings: object) => ({ label: 'USB mic', getSettings: () => settings, stop: vi.fn(), kind: 'audio' });
function browser(getUserMedia: unknown, devices: object[] = []) {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices: async () => devices } });
}
const giving = (t: object) => vi.fn(async (_: MediaStreamConstraints) => ({ getAudioTracks: () => [t], getTracks: () => [t] }));
afterEach(() => vi.unstubAllGlobals());

describe('opening the microphone', () => {
  it('asks for unprocessed sound without demanding it', async () => {
    const ask = giving(track({}));
    browser(ask);
    await openMicrophone('usb-1');
    const constraints = ask.mock.calls[0][0];
    expect(constraints.audio).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: 'usb-1' });
    expect(constraints.video).toBeUndefined();
    expect(JSON.stringify(constraints)).not.toContain('exact');
  });

  it('reports what the browser really did', async () => {
    browser(giving(track({ echoCancellation: false, noiseSuppression: true })));
    const result = await openMicrophone();
    expect(result).toMatchObject({ ok: true, mic: { label: 'USB mic', processing: { echo: 'off', noise: 'on', gain: 'unknown' } } });
  });

  it.each([
    ['NotAllowedError', 'refused'],
    ['SecurityError', 'refused'],
    ['NotFoundError', 'none'],
    ['NotReadableError', 'busy'],
    ['AbortError', 'busy'],
  ])('explains %s', async (name, reason) => {
    browser(async () => Promise.reject(new DOMException('', name)));
    expect(await openMicrophone()).toEqual({ ok: false, reason });
  });

  it('explains a browser that cannot record', async () => {
    vi.stubGlobal('navigator', {});
    expect(await openMicrophone()).toEqual({ ok: false, reason: 'unsupported' });
    expect(canMeasure()).toBe(false);
  });

  it('turns the microphone off completely', async () => {
    const t = track({});
    browser(giving(t));
    const result = await openMicrophone();
    if (!result.ok) throw new Error(result.reason);
    result.mic.stop();
    expect(t.stop).toHaveBeenCalledOnce();
  });

  it('lists microphones only', async () => {
    browser(null, [
      { kind: 'audioinput', deviceId: 'a', label: 'Built-in' },
      { kind: 'audiooutput', deviceId: 'b', label: 'Speakers' },
      { kind: 'audioinput', deviceId: 'c', label: '' },
    ]);
    expect(await listMicrophones()).toEqual([{ id: 'a', label: 'Built-in' }, { id: 'c', label: 'Microphone 2' }]);
  });
});

describe('measuring', () => {
  const device = (fine: boolean) => {
    browser(vi.fn());
    vi.stubGlobal('AudioWorkletNode', class {});
    vi.stubGlobal('matchMedia', () => ({ matches: fine }));
  };
  it('needs a laptop or desktop', () => {
    device(true);
    expect(canMeasure()).toBe(true);
    device(false);
    expect(canMeasure()).toBe(false);
  });
});
