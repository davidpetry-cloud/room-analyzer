import type { Source } from '../../measure/analyze';
import type { Output } from '../../measure/types';

export const SOURCE_LABELS: Record<Source, string> = { measured: 'Measured', simulated: 'Simulated' };

export const OUTPUTS: Record<Output, string> = { both: 'Both speakers', left: 'Left speaker', right: 'Right speaker' };

export const newId = () => `m${Date.now().toString(36)}`;

/** "Seat 1", "Seat 2" and so on, skipping names already used. */
export function nextName(word: string, used: { name: string }[]): string {
  let n = used.length + 1;
  while (used.some((u) => u.name === `${word} ${n}`)) n++;
  return `${word} ${n}`;
}
