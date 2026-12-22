import { useState, type PointerEvent } from 'react';
import type { Point } from '../acoustics/response';
import type { Problem } from '../advice/problems';
import { linePath, relative, scale } from './chart';
import { Listen } from './Listen';
import { useWidth } from './useWidth';

type Props = { points: Point[] | null; problems: Problem[]; selectedId?: string | undefined };

const HEIGHT = 240;
const PAD = { left: 44, right: 12, top: 28, bottom: 34 };
const TICKS = [20, 30, 40, 50, 60, 80, 100, 150, 200, 300];
const THIRD_OCTAVES = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315];

const nearest = (points: Point[], hz: number) =>
  points.reduce((best, p) => (Math.abs(p.hz - hz) < Math.abs(best.hz - hz) ? p : best));

export function ResponseGraph({ points, problems, selectedId }: Props) {
  if (!points) return <p>Add a speaker to see this graph.</p>;
  return <Graph points={points} problems={problems} selectedId={selectedId} />;
}

function Graph({ points, problems, selectedId }: Props & { points: Point[] }) {
  const [box, width] = useWidth<HTMLDivElement>(640);
  const [hover, setHover] = useState<Point | null>(null);

  const loudest = points.reduce((a, b) => (b.db > a.db ? b : a));
  const quietest = points.reduce((a, b) => (b.db < a.db ? b : a));
  const minHz = points[0]!.hz;
  const maxHz = points.at(-1)!.hz;
  const top = Math.max(12, Math.ceil(loudest.db / 6) * 6);
  const bottom = -30;

  const across = scale(minHz, maxHz, PAD.left, width - PAD.right, true);
  const down = scale(top, bottom, PAD.top, HEIGHT - PAD.bottom);
  const x = across.at;
  const y = (db: number) => down.at(Math.max(db, bottom));
  const line = linePath(points.map((p) => ({ x: p.hz, y: p.db })), x, y);
  const levels = Array.from({ length: Math.floor((top - bottom) / 12) + 1 }, (_, i) => 12 - i * 12).filter((v) => v >= bottom);
  const waves = problems.filter((p) => p.kind === 'standingWave' && p.hz! >= minHz && p.hz! <= maxHz);
  const chosen = waves.find((p) => p.id === selectedId);

  const track = (e: PointerEvent<SVGSVGElement>) => {
    setHover(nearest(points, across.invert(e.clientX - e.currentTarget.getBoundingClientRect().left)));
  };

  return (
    <div className="graph" ref={box}>
      <p data-testid="response-summary">
        In the middle of the audience, the loudest bass is at {loudest.hz.toFixed(0)} Hz ({relative(loudest.db)}) and the
        weakest is at {quietest.hz.toFixed(0)} Hz ({relative(quietest.db)}).
      </p>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Predicted bass level from ${minHz} to ${maxHz.toFixed(0)} Hz. The same data is in the table below.`}
        onPointerMove={track}
        onPointerDown={track}
        onPointerLeave={() => setHover(null)}
      >
        {levels.map((db) => (
          <g key={db}>
            <line className={db === 0 ? 'axis' : 'grid'} x1={PAD.left} x2={width - PAD.right} y1={y(db)} y2={y(db)} />
            <text className="tick" x={PAD.left - 6} y={y(db) + 4} textAnchor="end">{db > 0 ? `+${db}` : db}</text>
          </g>
        ))}
        <text className="tick" x={PAD.left - 6} y={14} textAnchor="end">dB</text>
        {TICKS.filter((hz) => hz >= minHz && hz <= maxHz).map((hz) => (
          <text key={hz} className="tick" x={x(hz)} y={HEIGHT - 14} textAnchor="middle">{hz}</text>
        ))}
        <text className="tick" x={width - PAD.right} y={HEIGHT - 1} textAnchor="end">Hz</text>
        {waves.map((p) => (
          <path key={p.id} className="wave-tick" d={`M${x(p.hz!)} ${HEIGHT - PAD.bottom}v-7`} />
        ))}
        {chosen && (
          <g className="chosen">
            <line x1={x(chosen.hz!)} x2={x(chosen.hz!)} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} />
            <text x={x(chosen.hz!)} y={14} textAnchor={x(chosen.hz!) > width - 60 ? 'end' : x(chosen.hz!) < 90 ? 'start' : 'middle'}>
              {chosen.hz!.toFixed(1)} Hz
            </text>
          </g>
        )}
        <path className="curve" d={line} />
        {hover && (
          <g className="hover">
            <line x1={x(hover.hz)} x2={x(hover.hz)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
            <circle cx={x(hover.hz)} cy={y(hover.db)} r="5" />
          </g>
        )}
      </svg>
      {hover && (
        <p className="tooltip" aria-hidden="true" style={{ left: Math.min(Math.max(x(hover.hz) - 60, 0), width - 130) }}>
          <strong>{hover.db.toFixed(1)} dB</strong> {hover.hz.toFixed(1)} Hz
        </p>
      )}
      <p className="graph-note">Small ticks along the bottom mark predicted standing waves. Levels are relative, not loudness readings.</p>
      <Listen points={points} louder="louder bass" />
      <details className="data-table">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr><th scope="col">Pitch</th><th scope="col">Predicted level</th></tr>
          </thead>
          <tbody>
            {THIRD_OCTAVES.filter((hz) => hz >= minHz && hz <= maxHz).map((hz) => (
              <tr key={hz}><th scope="row">{hz} Hz</th><td>{nearest(points, hz).db.toFixed(1)} dB</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
