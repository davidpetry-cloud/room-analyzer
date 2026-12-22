import { analyzePair, analyzeSeat } from '../measure/analyze';

export type Job =
  | { kind: 'seat'; input: Parameters<typeof analyzeSeat> }
  | { kind: 'pair'; input: Parameters<typeof analyzePair> };

addEventListener('message', ({ data }: MessageEvent<Job>) => {
  postMessage(data.kind === 'seat' ? analyzeSeat(...data.input) : analyzePair(...data.input));
});
