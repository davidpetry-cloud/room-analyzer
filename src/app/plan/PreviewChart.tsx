import { BANDS } from '../../acoustics/decay';
import type { Preview } from '../../advice/preview';
import { DataTable, LineChart } from '../measure/LineChart';
import { PITCH_AXIS, TABLE_PITCHES } from '../measure/SeatGraphs';
import type { XY } from '../chart';

const HEAD = ['Now', 'After, estimated'];
const db = (v: number) => `${v.toFixed(1)} dB`;

type Curves = { title: string; before: XY[]; after: XY[]; bass: boolean; marks: { at: number; text: string }[] };

/** Before is dashed and after is solid, so color isn't the only difference. */
export function BeforeAfter({ title, before, after, bass, marks }: Curves) {
  const all = [...before, ...after].map((p) => p.y!);
  const top = Math.max(12, Math.ceil(Math.max(...all) / 6) * 6);
  const to = before.at(-1)!.x;
  const ticks = [24, 12, 0, -12, -24].filter((v) => v <= top).map((at) => ({ at, text: at > 0 ? `+${at}` : String(at) }));
  const rows = bass
    ? before.map((p, i) => ({ hz: p.x, i })).filter(({ hz }) => hz % 5 === 0)
    : TABLE_PITCHES;
  return (
    <LineChart
      title={title}
      summary="Levels are compared with the average before the change."
      picture={`Level at each pitch, before and after the change, from 20 Hz to ${bass ? `${to.toFixed(0)} Hz` : '20 kHz'}.`}
      x={bass ? { from: 20, to, log: true, unit: 'Hz', ticks: () => [20, 30, 40, 60, 80, 120, 200].filter((v) => v <= to).map((at) => ({ at, text: String(at) })) } : PITCH_AXIS}
      y={{ from: -30, to: top, base: 0, unit: 'dB', ticks }}
      series={[{ points: before, className: 'curve before' }, { points: after, className: 'curve' }]}
      marks={marks}
      tip={(hz, level) => [db(level), `after, at ${hz.toFixed(0)} Hz`]}
      table={<DataTable head={['Pitch', ...HEAD]} rows={rows.map(({ hz, i }) => [`${hz.toFixed(0)} Hz`, db(before[i].y!), db(after[i].y!)])} />}
    >
      <ul className="line-key">
        <li><i className="before" />Now</li>
        <li><i />After, estimated</li>
      </ul>
    </LineChart>
  );
}

const gap = (ms: number, [first, second]: [string, string]) =>
  Math.abs(ms) < 0.05 ? 'Together' : `${ms > 0 ? first : second} ${Math.abs(ms).toFixed(1)} ms early`;

export function PreviewChart({ preview, title, sides = ['Left', 'Right'] }: { preview: Preview; title: string; sides?: [string, string] }) {
  if (preview.kind === 'none') return null;
  return (
    <details className="preview">
      <summary>Show preview</summary>
      {preview.kind === 'bass' && (
        <BeforeAfter
          title={title}
          before={preview.before.map((p) => ({ x: p.hz, y: p.db }))}
          after={preview.after.map((p) => ({ x: p.hz, y: p.db }))}
          bass
          marks={[{ at: preview.atHz, text: `${preview.atHz.toFixed(1)} Hz` }]}
        />
      )}
      {preview.kind === 'decay' && (
        <DataTable head={['Pitch', ...HEAD]} rows={BANDS.map((b) => [`${b} Hz`, `${preview.before[b].toFixed(1)} s`, `${preview.after[b].toFixed(1)} s`])} />
      )}
      {preview.kind === 'delay' && (
        <DataTable head={['Seat', ...HEAD]} rows={preview.seats.map((s) => [s.name, gap(s.beforeMs, sides), gap(s.afterMs, sides)])} />
      )}
    </details>
  );
}
