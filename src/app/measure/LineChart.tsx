import { useId, useState, type PointerEvent, type ReactNode } from 'react';
import { linePath, nearestIndex, scale, type XY } from '../chart';
import { useWidth } from '../useWidth';

const HEIGHT = 240;
const PAD = { left: 44, right: 12, top: 28, bottom: 34 };

type Tick = { at: number; text: string };
type Axis = { from: number; to: number; ticks: Tick[]; unit: string };
export type Series = { points: XY[]; className: string };
type Props = {
  title: string;
  summary: string;
  /** What the picture shows, for people who can't see it. */
  picture: string;
  x: Omit<Axis, 'ticks'> & { log?: boolean; ticks: (width: number) => Tick[] };
  y: Axis & { base?: number };
  /** Drawn in order. The last one answers the pointer. */
  series: Series[];
  marks?: { at: number; text: string }[];
  /** Breaks the line instead of drawing a jump this large. */
  jump?: number;
  tip: (x: number, y: number) => [string, string];
  table: ReactNode;
  children?: ReactNode;
};

export function LineChart({ title, summary, picture, x, y, series, marks = [], jump, tip, table, children }: Props) {
  const id = useId();
  const [box, width] = useWidth<HTMLDivElement>(640);
  const [hover, setHover] = useState<number | null>(null);
  const across = scale(x.from, x.to, PAD.left, width - PAD.right, x.log);
  const down = scale(y.to, y.from, PAD.top, HEIGHT - PAD.bottom);
  const yAt = (v: number) => down.at(Math.min(y.to, Math.max(y.from, v)));
  const main = series.at(-1)!.points;
  const point = hover === null ? null : main[hover];

  const track = (e: PointerEvent<SVGSVGElement>) => {
    const value = across.invert(e.clientX - e.currentTarget.getBoundingClientRect().left);
    setHover(nearestIndex(main.map((p) => p.x), value));
  };
  // Labels take turns on two rows, so neighbors don't overlap.
  const labels = [...marks].sort((a, b) => a.at - b.at).map((m, i, all) => ({ ...m, low: i % 2 === 1 && across.at(m.at) - across.at(all[i - 1].at) < 90 }));

  return (
    <div className="graph" role="group" aria-labelledby={id} ref={box}>
      <h3 id={id}>{title}</h3>
      <p data-testid="summary">{summary}</p>
      <div className="plot">
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={`${picture} The same data is in the table below.`} onPointerMove={track} onPointerDown={track} onPointerLeave={() => setHover(null)}>
          {y.ticks.map((t) => (
            <g key={t.at}>
              <line className={t.at === y.base ? 'axis' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={yAt(t.at)} y2={yAt(t.at)} />
              <text className="tick" x={PAD.left - 6} y={yAt(t.at) + 4} textAnchor="end">{t.text}</text>
            </g>
          ))}
          <text className="tick" x={PAD.left - 6} y={14} textAnchor="end">{y.unit}</text>
          {x.ticks(width).map((t) => <text key={t.at} className="tick" x={across.at(t.at)} y={HEIGHT - 14} textAnchor="middle">{t.text}</text>)}
          <text className="tick" x={width - PAD.right} y={HEIGHT - 1} textAnchor="end">{x.unit}</text>
          {series.map((s, i) => <path key={i} className={s.className} d={linePath(s.points, across.at, yAt, jump)} />)}
          {labels.map((m) => {
            const at = across.at(m.at);
            return (
              <g className="chosen" key={m.text}>
                <line x1={at} x2={at} y1={PAD.top - 6 + (m.low ? 16 : 0)} y2={HEIGHT - PAD.bottom} />
                <text x={at} y={m.low ? 32 : 14} textAnchor={at > width - 90 ? 'end' : at < 90 ? 'start' : 'middle'}>{m.text}</text>
              </g>
            );
          })}
          {point && point.y !== null && (
            <g className="hover">
              <line x1={across.at(point.x)} x2={across.at(point.x)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
              <circle cx={across.at(point.x)} cy={yAt(point.y)} r="5" />
            </g>
          )}
        </svg>
        {point && point.y !== null && (
          <p className="tooltip" aria-hidden="true" style={{ left: Math.min(Math.max(across.at(point.x) - 60, 0), width - 150) }}>
            <strong>{tip(point.x, point.y)[0]}</strong> {tip(point.x, point.y)[1]}
          </p>
        )}
      </div>
      {children}
      <details className="data-table">
        <summary>Show as a table</summary>
        {table}
      </details>
    </div>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="wide-table">
      <table>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(([first, ...rest]) => (
            <tr key={first}><th scope="row">{first}</th>{rest.map((v, i) => <td key={i}>{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
