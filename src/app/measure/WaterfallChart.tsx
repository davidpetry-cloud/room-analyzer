import { useId, type CSSProperties } from 'react';
import type { SeatResult } from '../../measure/analyze';
import { ringTimes } from '../../measure/curves';
import { linePath, pitchTicks, scale } from '../chart';
import { useWidth } from '../useWidth';
import { DataTable } from './LineChart';

const HEIGHT = 300;
const PAD = { left: 12, right: 64, top: 14, bottom: 34 };
const DEPTH = 9;
const FLOOR_DB = -45;

export function WaterfallChart({ seat }: { seat: SeatResult }) {
  const id = useId();
  const [box, width] = useWidth<HTMLDivElement>(640);
  const { hz, db, stepMs } = seat.waterfall;
  const x = scale(20, 20000, PAD.left, width - PAD.right, true).at;
  const bottom = HEIGHT - PAD.bottom;
  const tall = bottom - PAD.top - DEPTH * (db.length - 1);

  // Not simply the longest time: a boom spills into the pitches beside it, and the mix there gives odd times.
  const atEnd = db[db.length - 1];
  const last = ringTimes(seat.waterfall, seat.clearDb).reduce<{ at: number; seconds: number } | null>(
    (best, seconds, at) => (seconds !== null && (!best || atEnd[at] > atEnd[best.at]) ? { at, seconds } : best),
    null,
  );

  return (
    <div className="graph" role="group" aria-labelledby={id} ref={box}>
      <h3 id={id}>Fading sound</h3>
      <p data-testid="summary">
        {last
          ? `At ${seat.name}, the last sound to fade is around ${hz[last.at].toFixed(0)} Hz. It takes ${last.seconds > 10 ? 'more than 10' : `about ${last.seconds.toFixed(1)}`} seconds to die away.`
          : `At ${seat.name}, the room was too noisy to say which pitch fades last.`}
      </p>
      <svg width={width} height={HEIGHT} role="img" aria-label={`Waterfall plot at ${seat.name}: how each pitch fades over ${(db.length - 1) * stepMs} milliseconds. The same data is in the table below.`}>
        {db.map((slice, k) => {
          const base = bottom - DEPTH * (db.length - 1 - k);
          const y = (v: number) => base - ((Math.max(FLOOR_DB, v) - FLOOR_DB) / -FLOOR_DB) * tall;
          const line = linePath(hz.map((f, i) => ({ x: f, y: slice[i] })), x, y);
          return (
            <g key={k} className="slice" style={{ '--share': `${100 - k * 4}%` } as CSSProperties}>
              <path className="slice-fill" d={`${line}L${x(hz.at(-1)!)} ${base}L${x(hz[0])} ${base}Z`} />
              <path className="slice-line" d={`M${x(hz[0])} ${base}L${line.slice(1)}L${x(hz.at(-1)!)} ${base}`} />
              {k % 5 === 0 && <text className="tick" x={width - PAD.right + 8} y={base + 2}>{k * stepMs} ms</text>}
            </g>
          );
        })}
        {pitchTicks(width).map((t) => <text key={t.at} className="tick" x={x(t.at)} y={HEIGHT - 14} textAnchor="middle">{t.text}</text>)}
        <text className="tick" x={width - PAD.right} y={HEIGHT - 1} textAnchor="end">Hz</text>
      </svg>
      <p className="graph-note">The back line is the first moment. Each line in front is 50 ms later. Ridges that reach the front are pitches that ring.</p>
      <details className="data-table">
        <summary>Show as a table</summary>
        <DataTable
          head={['Pitch', 'Start', '200 ms', '400 ms', '600 ms']}
          rows={hz.flatMap((f, i) => (i % 2 ? [] : [[`${f.toFixed(0)} Hz`, ...[0, 4, 8, 12].map((k) => `${db[k][i].toFixed(0)} dB`)]]))}
        />
      </details>
    </div>
  );
}
