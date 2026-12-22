import { sweep, type Timeline } from '../measure/signals';
import { CHIRP, type Recording, type Side } from '../measure/types';
import { collector } from './collector';
import type { Microphone } from './microphone';

export type RunError = 'stopped' | 'unplugged' | 'sampleRate' | 'lowRate' | 'mono' | 'lost';
export type RunResult = { ok: true; recording: Recording; timeline: Timeline } | { ok: false; reason: RunError };
export type Run = { result: Promise<RunResult>; stop(): void };

const START_S = 0.3;
/** Sound can take this long to get through the computer. */
const LATENCY_S = 1;
const FADE_S = 0.03;
const STALLED_S = 5;
/** Slower than this, the top of the sweep would fold back into lower pitches. */
const LEAST_RATE_HZ = 44100;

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
    if (context.sampleRate < LEAST_RATE_HZ) return finish({ ok: false, reason: 'lowRate' });
    // Some browsers say 0, which means they don't know. If both sides do mix, the result says they sound the same.
    if (stereo && context.destination.maxChannelCount === 1) return finish({ ok: false, reason: 'mono' });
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

    const firstFrame = Math.round((context.currentTime + START_S) * sampleRate);
    const recorded = collector(timeline.left.length + Math.round(LATENCY_S * sampleRate), firstFrame);
    let blocks = 0;
    recorder.port.onmessage = ({ data }: MessageEvent<{ frame: number; samples: Float32Array }>) => {
      blocks++;
      const state = recorded.add(data.frame, data.samples);
      if (state === 'lost') finish({ ok: false, reason: 'lost' });
      if (state === 'done') finish({ ok: true, recording: { samples: recorded.samples, sampleRate }, timeline });
    };
    player.start(firstFrame / sampleRate);

    let before = -1;
    let still = 0;
    timer = setInterval(() => {
      still = blocks === before ? still + 0.2 : 0;
      before = blocks;
      if (still >= STALLED_S) return finish({ ok: false, reason: 'lost' });
      onProgress(recorded.share());
    }, 200);
  };
  run().catch((error: unknown) => {
    console.error(error);
    finish({ ok: false, reason: 'lost' });
  });

  return { result, stop: () => finish({ ok: false, reason: 'stopped' }) };
}

/** Plays one short chirp, so people can hear which speaker is which. */
export async function playCheck(side: Side, levelDb: number): Promise<void> {
  const context = new AudioContext();
  try {
    await context.resume();
    const sound = sweep(context.sampleRate, CHIRP).map((v) => v * 10 ** (levelDb / 20));
    const buffer = context.createBuffer(2, sound.length, context.sampleRate);
    buffer.copyToChannel(Float32Array.from(sound), side === 'left' ? 0 : 1);
    const player = context.createBufferSource();
    player.buffer = buffer;
    player.connect(context.destination);
    await new Promise((done) => {
      player.onended = done;
      player.start();
    });
  } finally {
    await context.close();
  }
}
