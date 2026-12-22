import type { Page } from '@playwright/test';

export type Side = { delayMs: number; mode?: { hz: number; gainDb: number; decayS: number } };

/**
 * Feeds whatever the page plays through a pretend room and back in as the microphone.
 * Each side has a direct sound and, if given, one ringing pitch.
 */
export async function simulateRoom(page: Page, left: Side, right: Side) {
  await page.addInitScript(({ sides }) => {
    const shared: { output?: MediaStreamAudioDestinationNode; silent: number } = { silent: 0 };
    Object.assign(window, { room: shared });
    // The page's microphone stays open while playback contexts come and go, so a permanent context carries the sound.
    let hub: AudioContext | undefined;
    const microphone = () => {
      hub ??= new AudioContext();
      void hub.resume();
      shared.output ??= hub.createMediaStreamDestination();
      return shared.output.stream;
    };
    navigator.mediaDevices.getUserMedia = async () => microphone();

    const connect = AudioNode.prototype.connect;
    const join = (from: AudioNode, to: AudioNode, channel = 0) => (connect as (to: AudioNode, channel: number) => AudioNode).call(from, to, channel);
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode | AudioParam, ...rest: number[]) {
      const result = (connect as (...a: unknown[]) => unknown).call(this, to, ...rest);
      if (!(to instanceof AudioDestinationNode) || !hub || this.context === hub) return result;
      const { context } = this;
      const splitter = context.createChannelSplitter(2);
      const sum = (context as AudioContext).createMediaStreamDestination();
      join(this, splitter);
      const meter = context.createAnalyser();
      join(this, meter);
      Object.assign(window, { meter });
      sides.forEach((side, channel) => {
        const seconds = side.mode ? 2.5 : 0.2;
        const impulse = context.createBuffer(1, Math.ceil(seconds * context.sampleRate), context.sampleRate);
        const h = impulse.getChannelData(0);
        const start = Math.round((side.delayMs / 1000) * context.sampleRate);
        h[start] = 1;
        if (side.mode) {
          const { hz, gainDb, decayS } = side.mode;
          const k = 6.9078 / decayS;
          const scale = (2 * k * 10 ** (gainDb / 20)) / context.sampleRate;
          for (let i = start; i < h.length; i++) {
            const t = (i - start) / context.sampleRate;
            h[i] += scale * Math.exp(-k * t) * Math.cos(2 * Math.PI * hz * t);
          }
        }
        const room = context.createConvolver();
        room.normalize = false;
        room.buffer = impulse;
        join(splitter, room, channel);
        join(room, sum);
      });
      join(hub.createMediaStreamSource(sum.stream), shared.output!);
      return result;
    } as typeof AudioNode.prototype.connect;
  }, { sides: [left, right] });
}

/** The loudest sample the page is playing right now. */
export const playingNow = (page: Page) =>
  page.evaluate(() => {
    const meter = (window as unknown as { meter?: AnalyserNode }).meter;
    if (!meter || meter.context.state === 'closed') return 0;
    const wave = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(wave);
    // Only the newest few milliseconds. The rest of the meter still holds sound from before a stop.
    return Math.max(...wave.slice(-256).map(Math.abs));
  });

export const microphoneState = (page: Page) =>
  page.evaluate(() => (window as unknown as { room: { output: MediaStreamAudioDestinationNode } }).room.output.stream.getAudioTracks()[0].readyState);
