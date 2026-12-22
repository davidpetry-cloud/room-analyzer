import { expect, type Page } from '@playwright/test';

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

/** Opens Measure and turns the microphone on. */
export async function start(page: Page, address = '/') {
  await page.goto(`${address}#measure`);
  await page.getByRole('button', { name: 'Turn on microphone' }).click();
  await expect(page.getByText('Microphone is on')).toBeVisible();
}

/** What the app says when a stutter drops some sound, or shifts it in time. Both ask for a repeat. */
const STUTTERED = /^(Some of the sound was lost|The timing between your microphone and speakers was unstable)/;
/**
 * Waits for a result. These tests play sound in real time, so a busy computer can stutter. The app then refuses
 * the recording, so this repeats, as a person would, up to twice. Any other message is a failure.
 */
export async function finish(page: Page, begin: () => Promise<void>, done: string) {
  const dock = page.locator('.dock');
  for (let tries = 1; ; tries++) {
    await begin();
    await expect(dock.getByRole('button', { name: 'Stop' })).toBeFocused();
    await expect(dock.getByRole('button', { name: 'Dismiss' })).toBeVisible({ timeout: 40_000 });
    const said = await dock.locator('p').allTextContents();
    if (tries < 3 && said.some((text) => STUTTERED.test(text))) continue;
    expect(said.join('')).toBe(done);
    return;
  }
}
