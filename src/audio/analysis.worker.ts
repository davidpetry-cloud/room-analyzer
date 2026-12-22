import { sampleMeasurements } from '../data/sampleMeasurements';
import { analyzePair, analyzeSeat } from '../measure/analyze';

export type Job =
  | { kind: 'seat'; input: Parameters<typeof analyzeSeat> }
  | { kind: 'pair'; input: Parameters<typeof analyzePair> }
  | { kind: 'sample' };

addEventListener('message', ({ data }: MessageEvent<Job>) => {
  if (data.kind === 'seat') postMessage(analyzeSeat(...data.input));
  else if (data.kind === 'pair') postMessage(analyzePair(...data.input));
  else postMessage(sampleMeasurements());
});
