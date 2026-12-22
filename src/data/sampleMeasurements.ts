import type { Measurements } from '../advice/measured';
import { analyzePair, analyzeSeat } from '../measure/analyze';
import { pairTimeline, seatTimeline } from '../measure/signals';
import { simulateRecording, type SimRoom } from '../measure/simulate';

const LEVEL_DB = -22;
const CONDITIONS = { noise: 1e-4, driftPpm: 40 };
/** The boom from the sample venue: the first standing wave between floor and ceiling. */
const MODE = { hz: 42.9, gainDb: 12, decayS: 2 };
const SEATS = [
  { id: 'sample-1', name: 'Front row', delayMs: 12 },
  { id: 'sample-2', name: 'Mixing desk', delayMs: 27 },
  { id: 'sample-3', name: 'Bar', delayMs: 35 },
];

/** Pretend recordings, run through the same analysis as real ones. */
export function sampleMeasurements(sampleRate = 48000): Measurements {
  const room = (delayMs: number, seed: number): SimRoom => ({ delayMs, decayS: 1.1, modes: [MODE], seed });
  const seats = SEATS.map(({ delayMs, ...label }, i) => {
    const timeline = seatTimeline(sampleRate, 'both', LEVEL_DB, 3);
    const heard = simulateRecording(timeline, { left: room(delayMs, 2 * i + 1), right: room(delayMs, 2 * i + 2) }, { ...CONDITIONS, seed: 50 + i });
    const result = analyzeSeat(heard, timeline, { ...label, source: 'simulated', output: 'both', processed: false });
    if (!result.ok) throw new Error(`Sample seat failed: ${result.reason}`);
    return result.seat;
  });
  const timeline = pairTimeline(sampleRate, LEVEL_DB);
  const heard = simulateRecording(timeline, { left: room(10, 7), right: room(19.9, 8) }, { ...CONDITIONS, seed: 60 });
  const result = analyzePair(heard, timeline, { id: 'sample-pair', name: 'Center line', source: 'simulated' });
  if (!result.ok) throw new Error(`Sample timing failed: ${result.reason}`);
  return { seats, pairs: [result.pair] };
}
