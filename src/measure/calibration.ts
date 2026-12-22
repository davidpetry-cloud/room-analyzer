import { GRID } from './curves';

/** How a microphone's own response differs from flat. */
export type Calibration = { name: string; points: { hz: number; db: number }[] };

const NUMBER = '[+-]?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?';
const ROW = new RegExp(`^\\s*(${NUMBER})[\\s,;]+(${NUMBER})(?:[\\s,;]|$)`);
const MOST_DB = 30;

/** Reads the plain-text files that come with measurement microphones. Lines that aren't numbers are treated as comments. */
export function parseCalibration(name: string, text: string): { ok: true; calibration: Calibration } | { ok: false; reason: string } {
  const byPitch = new Map<number, number>();
  for (const line of text.split(/\r\n|\r|\n/)) {
    // With a tab or semicolon between columns, a comma inside a number is a decimal comma.
    const row = ROW.exec(/[;\t]/.test(line) ? line.replace(/(\d),(\d)/g, '$1.$2') : line);
    if (!row) continue;
    const hz = Number(row[1]);
    const db = Number(row[2]);
    if (!(hz > 0 && hz <= 100000)) continue;
    if (Math.abs(db) > MOST_DB) {
      return { ok: false, reason: `It lists ${db} dB at ${hz} Hz, which is too far off for a microphone.` };
    }
    byPitch.set(hz, db);
  }
  if (byPitch.size < 2) return { ok: false, reason: 'It needs rows with a frequency and a dB value.' };
  const points = [...byPitch].map(([hz, db]) => ({ hz, db })).sort((a, b) => a.hz - b.hz);
  return { ok: true, calibration: { name, points } };
}

function responseAt(points: Calibration['points'], hz: number): number {
  if (hz <= points[0].hz) return points[0].db;
  const next = points.findIndex((p) => p.hz >= hz);
  if (next < 0) return points[points.length - 1].db;
  const [a, b] = [points[next - 1], points[next]];
  return a.db + ((b.db - a.db) * Math.log(hz / a.hz)) / Math.log(b.hz / a.hz);
}

/** Takes the microphone's own response out of levels on GRID. */
export function applyCalibration(levelDb: readonly number[], { points }: Calibration): number[] {
  return levelDb.map((db, i) => db - responseAt(points, GRID[i]));
}
