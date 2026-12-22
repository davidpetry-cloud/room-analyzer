import type { Venue } from '../acoustics/types';
import { INSTRUMENTS, type Instrument } from '../data/instruments';

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** Allows for rounding in the published range limits. */
const EDGE_HZ = 0.1;

export function nearestNote(hz: number): { name: string; hz: number } {
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return { name: `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`, hz: 440 * 2 ** ((midi - 69) / 12) };
}

/** Instruments on stage whose range includes the note closest to this frequency. */
export function instrumentsAt(hz: number, venue: Venue): Instrument[] {
  const note = nearestNote(hz).hz;
  return [...new Set(venue.instruments.map((i) => i.instrumentId))]
    .map((id) => INSTRUMENTS[id]!)
    .filter((i) => note >= i.lowHz - EDGE_HZ && note <= i.highHz + EDGE_HZ);
}
