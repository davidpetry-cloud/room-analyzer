import type { analyzePair, analyzeSeat } from '../measure/analyze';
import type { Measurements } from '../advice/measured';
import type { Job } from './analysis.worker';

/** Runs the math away from the page, so the page stays responsive. */
function work<T>(job: Job): Promise<T> {
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<T>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<T>) => resolve(data);
    worker.onerror = (event) => reject(new Error(event.message || 'The analysis stopped unexpectedly.'));
    worker.postMessage(job);
  }).finally(() => worker.terminate());
}

export const analyzeSeatInWorker = (...input: Parameters<typeof analyzeSeat>) => work<ReturnType<typeof analyzeSeat>>({ kind: 'seat', input });
export const analyzePairInWorker = (...input: Parameters<typeof analyzePair>) => work<ReturnType<typeof analyzePair>>({ kind: 'pair', input });
export const sampleInWorker = () => work<Measurements>({ kind: 'sample' });
