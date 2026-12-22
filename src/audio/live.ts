import type { Microphone } from './microphone';

const FFT_SIZE = 32768;
const QUIETEST_DB = -120;
/** Third-octave bands from 20 Hz to 20 kHz. */
export const LIVE_HZ: readonly number[] = Array.from({ length: 31 }, (_, i) => 1000 * 2 ** ((i - 17) / 3));

/** Adds up a spectrum in dB into LIVE_HZ bands. */
export function bandLevels(bins: Float32Array, sampleRate: number): number[] {
  const width = sampleRate / 2 / bins.length;
  return LIVE_HZ.map((hz) => {
    const from = Math.max(1, Math.ceil((hz * 2 ** (-1 / 6)) / width));
    const to = Math.min(bins.length - 1, Math.max(from, Math.ceil((hz * 2 ** (1 / 6)) / width) - 1));
    let power = 0;
    for (let i = from; i <= to; i++) power += 10 ** (bins[i] / 10);
    return Math.max(QUIETEST_DB, 10 * Math.log10(power));
  });
}

type LiveOptions = { smoothingS: number; everyMs: number };

/** Reports what the microphone hears, without recording it. Returns a function that stops. */
export function startLive(mic: Microphone, { smoothingS, everyMs }: LiveOptions, onLevels: (levelDb: number[]) => void): () => void {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = FFT_SIZE;
  analyser.smoothingTimeConstant = Math.exp(-everyMs / 1000 / smoothingS);
  context.createMediaStreamSource(mic.stream).connect(analyser);
  void context.resume();
  const bins = new Float32Array(analyser.frequencyBinCount);
  const timer = setInterval(() => {
    analyser.getFloatFrequencyData(bins);
    onLevels(bandLevels(bins, context.sampleRate));
  }, everyMs);
  return () => {
    clearInterval(timer);
    void context.close();
  };
}
