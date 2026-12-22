export type Check = 'off' | 'on' | 'unknown';
export type Microphone = {
  stream: MediaStream;
  id: string;
  label: string;
  /** What the browser says it is still doing to the sound, whatever we asked for. */
  processing: { echo: Check; noise: Check; gain: Check };
  stop(): void;
};
export type MicError = 'refused' | 'none' | 'busy' | 'unsupported';

/** Phones and tablets process sound too heavily to measure with, so a mouse or trackpad is required. */
export function canMeasure(): boolean {
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioWorkletNode === 'function' &&
    matchMedia('(any-pointer: fine)').matches
  );
}

const check = (value: boolean | string | undefined): Check => (value === undefined ? 'unknown' : value === false ? 'off' : 'on');

/** Asks for permission, so call it only when the user presses a button. */
export async function openMicrophone(deviceId?: string): Promise<{ ok: true; mic: Microphone } | { ok: false; reason: MicError }> {
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return { ok: false, reason: 'unsupported' };
  try {
    // Requests, not demands: Safari can reject a demand it doesn't support.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(deviceId ? { deviceId } : {}) },
    });
    const track = stream.getAudioTracks()[0];
    const settings = track.getSettings();
    return {
      ok: true,
      mic: {
        stream,
        id: settings.deviceId ?? '',
        label: track.label || 'Microphone',
        processing: {
          echo: check(settings.echoCancellation),
          noise: check(settings.noiseSuppression),
          gain: check(settings.autoGainControl),
        },
        stop: () => stream.getTracks().forEach((t) => t.stop()),
      },
    };
  } catch (error) {
    const name = error instanceof Error || error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return { ok: false, reason: 'refused' };
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return { ok: false, reason: 'none' };
    return { ok: false, reason: 'busy' };
  }
}

/** Names appear only after permission is given. */
export async function listMicrophones(): Promise<{ id: string; label: string }[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}
