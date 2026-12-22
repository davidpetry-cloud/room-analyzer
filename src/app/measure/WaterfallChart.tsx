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
/** Pitches this far below the loudest are too quiet for their ringing to matter. */
const AUDIBLE_DB = -20;

export function WaterfallChart({ seat }: { seat: SeatResult }) {
  const id = useId();
  const [box, width] = useWidth<HTMLDivElement>(640);
  const { hz, db, stepMs } = seat.waterfall;
  const x = scale(20, 20000, PAD.left, width - PAD.right, true).at;
  const bottom = HEIGHT - PAD.bottom;
  const tall = bottom - PAD.top - DEPTH * (db.length - 1);

  const rings = ringTimes(seat.waterfall);
  const longest = rings.reduce((best, s, i) => (db[0][i] >= AUDIBLE_DB && (best < 0 || s > rings[best]) ? i : best), -1);
  const seconds = rings[longest];

  return (
    <div className="graph" role="group" aria-labelledby={id} ref={box}>
      <h3 id={id}>Fading sound</h3>
      <p data-testid="summary">
        {`At ${seat.name}, sound around ${hz[longest].toFixed(0)} Hz rings longest, for ${seconds > 10 ? 'more than 10' : `about ${seconds.toFixed(1)}`} seconds.`}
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
