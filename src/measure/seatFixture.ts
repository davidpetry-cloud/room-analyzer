import { mapBands } from '../acoustics/decay';
import { lowLevels } from '../acoustics/response';
import type { Band, Room } from '../acoustics/types';
import { demoVenue } from '../data/demoVenue';
import type { SeatResult } from './analyze';
import { GRID, WATERFALL_HZ } from './curves';
import type { MeasuredDecay } from './decay';
import { seededNoise } from './simulate';

const SPOTS = [{ x: 6, y: 2.5 }, { x: 9, y: 5.4 }, { x: 12, y: 7.8 }, { x: 13, y: 3 }];
const subs = demoVenue.speakers.filter((s) => s.kind === 'sub').map((s) => s.pos);

/** What a seat would read in a room of this size, with a boom at 42.9 Hz and a little roughness. */
export function seatIn(room: Room, i: number, patch: Partial<SeatResult> = {}): SeatResult {
  const rough = seededNoise(i + 1);
  const low = lowLevels(room, 343.2, 1.2, subs, { ...SPOTS[i], z: 1.6 }, 200);
  const mean = low.reduce((sum, p) => sum + p.db, 0) / low.length;
  const levelDb = GRID.map((hz) => {
    const near = low.filter((p) => Math.abs(Math.log2(p.hz / hz)) <= 1 / 48);
    const bass = near.length ? near.reduce((sum, p) => sum + p.db, 0) / near.length - mean : 0;
    return bass + 14 * Math.exp(-((Math.log2(hz / 42.9) * 24) ** 2) / 4) + 0.5 * rough();
  });
  const decay = {} as Record<Band, MeasuredDecay>;
  mapBands((b) => ((decay[b] = { seconds: 1.2, method: 'T30' }), 0));
  return {
    id: `s${i}`, name: `Seat ${i + 1}`, source: 'measured', output: 'both', calibrated: true, processed: false, signalToNoiseDb: 40,
    levelDb, clearDb: GRID.map(() => 60), phaseDeg: GRID.map(() => 0), impulse: Array(400).fill(0), decay, position: SPOTS[i],
    waterfall: { stepMs: 50, hz: WATERFALL_HZ, db: Array.from({ length: 16 }, (_, k) => Array(60).fill(-3 * k)) }, ...patch,
  };
}

/** The real room is 2% longer and 2% narrower than the tape measure said. */
export const REAL: Room = { lengthM: 15.3, widthM: 9.8, heightM: 4 };
