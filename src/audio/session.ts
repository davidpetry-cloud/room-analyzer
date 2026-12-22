import type { Timeline } from '../measure/signals';
import type { Recording } from '../measure/types';
import type { Microphone } from './microphone';

export type RunError = 'stopped' | 'unplugged' | 'sampleRate' | 'mono' | 'lost';
export type RunResult = { ok: true; recording: Recording; timeline: Timeline } | { ok: false; reason: RunError };
export type Run = { result: Promise<RunResult>; stop(): void };

const START_S = 0.2;
/** Sound can take this long to get through the computer. */
const LATENCY_S = 1;
const FADE_S = 0.03;
const STALLED_S = 5;

/**
 * Plays a timeline while recording the microphone. The recording starts when playback does and stays in memory only.
 * `stereo` refuses computers that would mix both sides together.
 */
export function playAndRecord(
  mic: Microphone,
  build: (sampleRate: number) => Timeline,
  onProgress: (share: number) => void,
  stereo = false,
): Run {
  const context = new AudioContext();
  const volume = context.createGain();
  volume.connect(context.destination);
  const player = context.createBufferSource();
  const track = mic.stream.getAudioTracks()[0];

  let finish!: (result: RunResult) => void;
  let finished = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let recorder: AudioWorkletNode | undefined;
  const result = new Promise<RunResult>((resolve) => {
    finish = (outcome) => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      track.removeEventListener('ended', unplugged);
      if (recorder) recorder.port.onmessage = null;
      resolve(outcome);
      if (outcome.ok) return void context.close();
      const now = context.currentTime;
      volume.gain.setValueAtTime(1, now);
      volume.gain.linearRampToValueAtTime(0, now + FADE_S);
      setTimeout(() => void context.close(), 2 * FADE_S * 1000);
    };
  });
  const unplugged = () => finish({ ok: false, reason: 'unplugged' });

  const run = async () => {
    if (track.readyState === 'ended') return unplugged();
    if (stereo && context.destination.maxChannelCount < 2) return finish({ ok: false, reason: 'mono' });
    track.addEventListener('ended', unplugged);
    await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}recorder.js`);
    if (finished) return;
    recorder = new AudioWorkletNode(context, 'recorder', { numberOfOutputs: 0 });
    try {
      context.createMediaStreamSource(mic.stream).connect(recorder);
    } catch {
      return finish({ ok: false, reason: 'sampleRate' });
    }
    await context.resume();
    if (finished) return;

    const { sampleRate } = context;
    const timeline = build(sampleRate);
    const buffer = context.createBuffer(2, timeline.left.length, sampleRate);
    buffer.copyToChannel(timeline.left as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(timeline.right as Float32Array<ArrayBuffer>, 1);
    player.buffer = buffer;
    player.connect(volume);

    const samples = new Float32Array(timeline.left.length + Math.round(LATENCY_S * sampleRate));
    const firstFrame = Math.round((context.currentTime + START_S) * sampleRate);
    let nextFrame: number | undefined;
    recorder.port.onmessage = ({ data }: MessageEvent<{ frame: number; samples: Float32Array }>) => {
      if (nextFrame !== undefined && data.frame !== nextFrame) return finish({ ok: false, reason: 'lost' });
      nextFrame = data.frame + data.samples.length;
      for (let i = 0; i < data.samples.length; i++) {
        const at = data.frame + i - firstFrame;
        if (at >= 0 && at < samples.length) samples[at] = data.samples[i];
      }
      if (nextFrame - firstFrame >= samples.length) finish({ ok: true, recording: { samples, sampleRate }, timeline });
    };
    player.start(firstFrame / sampleRate);

    let lastFrame = -1;
    let still = 0;
    timer = setInterval(() => {
      still = nextFrame === lastFrame ? still + 0.2 : 0;
      lastFrame = nextFrame ?? -1;
      if (still >= STALLED_S) return finish({ ok: false, reason: 'lost' });
      onProgress(Math.min(1, Math.max(0, ((nextFrame ?? 0) - firstFrame) / samples.length)));
    }, 200);
  };
  run().catch(() => finish({ ok: false, reason: 'lost' }));

  return { result, stop: () => finish({ ok: false, reason: 'stopped' }) };
}
