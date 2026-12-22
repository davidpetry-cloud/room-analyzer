import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { modePressure, nullPositions, type Mode } from '../acoustics/modes';
import type { Room, SurfaceId, Vec3, Venue } from '../acoustics/types';
import { audienceCenter, type Problem } from '../advice/problems';
import { INSTRUMENTS } from '../data/instruments';
import type { SeatResult } from '../measure/analyze';
import { areaOf, hasStage } from './stagePlan';
import { StagePlot } from './StagePlot';
import { formatLength, type Units } from './units';
import { useWidth } from './useWidth';

type Seat = Pick<SeatResult, 'id' | 'name' | 'position'>;
type Props = {
  venue: Venue;
  problem: Problem | undefined;
  units: Units;
  onMove: (venue: Venue) => void;
  /** Measured seats. The ones with a position are drawn by number. */
  seats?: Seat[];
  onMoveSeat?: (id: string, place: { x: number; y: number }) => void;
};
export type Item = { id: string; list: 'speakers' | 'instruments' | 'seats'; name: string; kind: string; mark: string; pos: Vec3 };
type View = 'top' | 'side';

const PAD = 22;
const CELL = 4;
const LEVELS = 6;
const STEP_M = 0.1;
const MARK = 13;

const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
const tidy = (v: number) => Math.round(v * 100) / 100;

/** Two letters, as on a stage plot: "Left main" becomes LM. */
export function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  const letters = words.length > 1 ? words[0]!.charAt(0) + words[1]!.charAt(0) : (words[0] ?? '').slice(0, 2);
  return letters.toUpperCase() || '?';
}

function itemsOf(venue: Venue, seats: Seat[] = []): Item[] {
  const { z } = audienceCenter(venue);
  const items: Omit<Item, 'mark'>[] = [
    ...venue.instruments.map((i) => ({ id: i.id, list: 'instruments' as const, name: INSTRUMENTS[i.instrumentId]!.label, kind: 'instrument', pos: i.pos })),
    ...venue.speakers.map((s) => ({ id: s.id, list: 'speakers' as const, name: s.name || 'Speaker', kind: s.kind, pos: s.pos })),
  ];
  return [
    ...items.map((i) => ({ ...i, mark: initials(i.name) })),
    ...seats.flatMap((s, i) => (s.position ? [{ id: s.id, list: 'seats' as const, name: s.name, kind: 'seat', mark: `${i + 1}`, pos: { ...s.position, z } }] : [])),
  ];
}

function keepInside({ lengthM, widthM, heightM }: Room, to: Vec3): Vec3 {
  return { x: tidy(clamp(to.x, lengthM)), y: tidy(clamp(to.y, widthM)), z: tidy(clamp(to.z, heightM)) };
}

function moveItem(venue: Venue, item: Item, to: Vec3): Venue {
  const pos = keepInside(venue.room, to);
  return item.list === 'speakers'
    ? { ...venue, speakers: venue.speakers.map((s) => (s.id === item.id ? { ...s, pos } : s)) }
    : { ...venue, instruments: venue.instruments.map((i) => (i.id === item.id ? { ...i, pos } : i)) };
}

/** Average strength of standing waves that share a pitch: 1 only where all of them are loud. */
export function combinedPressure(modes: Mode[], room: Room, p: Vec3): number {
  return Math.sqrt(modes.reduce((sum, m) => sum + modePressure(m, room, p) ** 2, 0) / modes.length);
}

/** One SVG path per loudness level, built from horizontal runs of cells. */
function pressurePaths(venue: Venue, problem: Problem, view: View, scale: number, w: number, h: number): string[] {
  const center = audienceCenter(venue);
  const paths = Array.from({ length: LEVELS }, () => '');
  for (let py = 0; py < h; py += CELL) {
    let runStart = 0;
    let runLevel = -1;
    const flush = (end: number) => {
      if (runLevel >= 0) paths[runLevel] += `M${runStart} ${py}H${end}V${Math.min(py + CELL, h)}H${runStart}Z`;
    };
    for (let px = 0; px < w; px += CELL) {
      const across = Math.min(px + CELL / 2, w) / scale;
      const down = Math.min(py + CELL / 2, h) / scale;
      const y = venue.room.widthM - down;
      const p: Vec3 =
        view === 'top' ? { x: across, y, z: center.z } : { x: across, y: center.y, z: venue.room.heightM - down };
      const pressure = combinedPressure(problem.modes!, venue.room, p);
      const level = Math.min(LEVELS - 1, Math.floor(pressure * LEVELS));
      if (level !== runLevel) {
        flush(px);
        runStart = px;
        runLevel = level;
      }
    }
    flush(w);
  }
  return paths;
}

const EDGES: Record<View, Partial<Record<SurfaceId, (w: number, h: number) => string>>> = {
  top: {
    stageWall: (_, h) => `M0 0V${h}`,
    backWall: (w, h) => `M${w} 0V${h}`,
    leftWall: (w, h) => `M0 ${h}H${w}`,
    rightWall: (w) => `M0 0H${w}`,
  },
  side: {
    stageWall: (_, h) => `M0 0V${h}`,
    backWall: (w, h) => `M${w} 0V${h}`,
    ceiling: (w) => `M0 0H${w}`,
    floor: (w, h) => `M0 ${h}H${w}`,
  },
};

function Drawing({ venue, problem, units, onMove, seats: placed, onMoveSeat, view, scale }: Props & { view: View; scale: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const { room, stage, audience } = venue;
  const top = view === 'top';
  const depth = top ? room.widthM : room.heightM;
  const w = room.lengthM * scale;
  const h = depth * scale;
  const down = (p: Vec3) => (top ? room.widthM - p.y : room.heightM - p.z) * scale;
  const isWave = problem?.kind === 'standingWave';

  const move = (item: Item, to: Vec3) => {
    if (item.list !== 'seats') return onMove(moveItem(venue, item, to));
    const { x, y } = keepInside(room, to);
    onMoveSeat?.(item.id, { x, y });
  };
  const drag = (item: Item) => (e: PointerEvent<SVGGElement>) => {
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = svg.current!.getBoundingClientRect();
    const x = (e.clientX - box.left - PAD) / scale;
    const d = (e.clientY - box.top - PAD) / scale;
    move(item, top ? { ...item.pos, x, y: room.widthM - d } : { ...item.pos, x, z: room.heightM - d });
  };
  const nudge = (item: Item) => (e: KeyboardEvent) => {
    const { x, y, z } = item.pos;
    const to: Record<string, Vec3> = {
      ArrowLeft: { x: x - STEP_M, y, z },
      ArrowRight: { x: x + STEP_M, y, z },
      ArrowUp: { x, y: y + STEP_M, z },
      ArrowDown: { x, y: y - STEP_M, z },
      PageUp: { x, y, z: z + STEP_M },
      PageDown: { x, y, z: z - STEP_M },
    };
    const target = to[e.key];
    if (!target) return;
    e.preventDefault();
    move(item, target);
  };

  /** From house left, the items nearest house left are in front. */
  const shown = top ? itemsOf(venue, placed) : itemsOf(venue).sort((a, b) => b.pos.y - a.pos.y);

  const rect = (x0: number, x1: number, d0: number, d1: number) => ({
    x: clamp(x0, room.lengthM) * scale,
    y: clamp(d0, depth) * scale,
    width: Math.max(0, clamp(x1, room.lengthM) - clamp(x0, room.lengthM)) * scale,
    height: Math.max(0, clamp(d1, depth) - clamp(d0, depth)) * scale,
  });
  const stageBox = top ? rect(stage.x0, stage.x1, room.widthM - stage.y1, room.widthM - stage.y0) : rect(stage.x0, stage.x1, room.heightM - stage.heightM, room.heightM);
  const seats = top
    ? rect(audience.x0, audience.x1, room.widthM - audience.y1, room.widthM - audience.y0)
    : rect(audience.x0, audience.x1, room.heightM - audience.earHeightM, room.heightM);

  const quietLines = isWave && problem.modes!.length === 1
    ? problem.modes!.flatMap((m) => [
        ...(m.n[0] ? nullPositions(room.lengthM, m.n[0]).map((v) => `M${v * scale} 0V${h}`) : []),
        ...(top && m.n[1] ? nullPositions(room.widthM, m.n[1]).map((v) => `M0 ${(room.widthM - v) * scale}H${w}`) : []),
        ...(!top && m.n[2] ? nullPositions(room.heightM, m.n[2]).map((v) => `M0 ${(room.heightM - v) * scale}H${w}`) : []),
      ])
    : [];

  const what = isWave
    ? `Shows where ${problem.hz!.toFixed(1)} Hz is loud and quiet ${top ? 'at ear height' : 'through the middle of the audience'}. ${problem.who}`
    : '';
  return (
    <svg ref={svg} className={`${view}-view`} width={w + PAD * 2} height={h + PAD * 2} role="group" aria-label={`${top ? 'Top' : 'Side'} view of the room. ${what}`}>
      <g transform={`translate(${PAD} ${PAD})`}>
        <rect className="room-fill" width={w} height={h} />
        {isWave && (
          <g className="pressure" aria-hidden="true">
            {pressurePaths(venue, problem, view, scale, w, h).map((d, i) => <path key={i} className={`level-${i}`} d={d} />)}
          </g>
        )}
        {quietLines.map((d, i) => <path key={i} className="quiet-line" d={d} />)}
        {seats.width > 0 && seats.height > 0 && (
          <g aria-hidden="true">
            <rect className="audience" {...seats} />
            <text className="area-label" x={seats.x + seats.width - 8} y={seats.y + (top ? 18 : Math.min(18, seats.height - 4))} textAnchor="end">Audience</text>
          </g>
        )}
        {stageBox.width > 0 && stageBox.height > 0 && <StageTape {...stageBox} />}
        {stageBox.width > 0 && stageBox.height > 0 && (top ? <StageLabels {...stageBox} /> : <SideLabels {...stageBox} floor={h} height={formatLength(stage.heightM, units)} />)}
        {top && (
          <g aria-hidden="true">
            <text className="area-label" x={(Math.max(stageBox.x + stageBox.width, 0) + w) / 2} y={14} textAnchor="middle">House right</text>
            <text className="area-label" x={(Math.max(stageBox.x + stageBox.width, 0) + w) / 2} y={h - 6} textAnchor="middle">House left</text>
          </g>
        )}
        <rect className="room-edge" width={w} height={h} />
        {problem?.surfaces.map((s) => EDGES[view][s] && <path key={s} className="problem-edge" d={EDGES[view][s]!(w, h)} />)}
        <text className="dimension" x={w / 2} y={-8} textAnchor="middle">{formatLength(room.lengthM, units)}</text>
        <text className="dimension" transform={`translate(${w + 15} ${h / 2}) rotate(-90)`} textAnchor="middle">{formatLength(depth, units)}</text>
        {shown.filter((item) => item.pos.x <= room.lengthM && item.pos.y <= room.widthM && item.pos.z <= room.heightM).map((item) => (
          <g
            key={item.id}
            className={`marker ${item.kind}${problem?.itemIds.includes(item.id) ? ' involved' : ''}`}
            transform={`translate(${item.pos.x * scale} ${down(item.pos)})`}
            onPointerDown={drag(item)}
            onPointerMove={drag(item)}
            {...(top
              ? {
                  role: 'button',
                  tabIndex: 0,
                  onKeyDown: nudge(item),
                  'aria-label': `${item.mark} ${item.name}, ${item.list === 'seats' ? 'measured seat, ' : ''}${areaOf(venue, item.pos)}, ${formatLength(item.pos.x, units)} from the upstage wall, ${formatLength(item.pos.y, units)} from the house left wall${item.list === 'seats' ? '. Arrow keys move it.' : `, ${formatLength(item.pos.z, units)} above the house floor. Arrow keys move it, Page Up and Page Down change its height.`}`,
                }
              : { 'aria-hidden': true })}
          >
            {item.kind === 'seat' ? <path d={`M0 ${-MARK - 4}L${MARK + 4} 0L0 ${MARK + 4}L${-MARK - 4} 0Z`} /> : item.kind === 'instrument' ? <circle r={MARK} /> : <rect x={-MARK} y={-MARK} width={MARK * 2} height={MARK * 2} rx={item.kind === 'sub' ? 0 : 5} />}
            <text y="4" textAnchor="middle">{item.mark}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Stage corners marked the way crews mark them: with short strips of tape. */
function StageTape({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const arm = Math.min(14, width / 3, height / 3);
  const r = x + width;
  const b = y + height;
  return (
    <g className="stage" aria-hidden="true">
      <path className="stage-outline" d={`M${x} ${y}H${r}V${b}H${x}Z`} />
      <path
        className="tape"
        d={`M${x} ${y + arm}V${y}H${x + arm}M${r - arm} ${y}H${r}V${y + arm}M${r} ${b - arm}V${b}H${r - arm}M${x + arm} ${b}H${x}V${b - arm}`}
      />
    </g>
  );
}

/** Names each side of the stage. On a small screen, only the stage plot has room for all four. */
function StageLabels({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const middle = y + height / 2;
  return (
    <g aria-hidden="true">
      <text className="area-label" x={x + width / 2} y={y > 16 ? y - 5 : y + 18} textAnchor="middle">Stage left</text>
      <text className="area-label" x={x + width / 2} y={y > 16 ? y + height + 14 : y + height - 9} textAnchor="middle">Stage right</text>
      {width >= 130 && (
        <>
          <text className="area-label" transform={`translate(${x + 16} ${middle}) rotate(-90)`} textAnchor="middle">Upstage</text>
          <text className="area-label" transform={`translate(${x + width - 7} ${middle}) rotate(-90)`} textAnchor="middle">Downstage</text>
        </>
      )}
    </g>
  );
}

/** Under the floor in the side view, where they can't cover the stage. */
function SideLabels({ x, width, floor, height }: { x: number; width: number; floor: number; height: string }) {
  if (width < 130) return null;
  return (
    <g aria-hidden="true">
      <text className="area-label" x={x} y={floor + 16}>Upstage</text>
      <text className="area-label" x={x + width} y={floor + 16} textAnchor="end">Downstage</text>
      <text className="dimension" x={x + width + 16} y={floor + 16}>Stage {height} high</text>
    </g>
  );
}

export function RoomView({ venue, problem, units, onMove, seats, onMoveSeat }: Props) {
  const [box, width] = useWidth<HTMLDivElement>(640);
  const { lengthM, widthM, heightM } = venue.room;
  const scale = Math.min((width - PAD * 2) / lengthM, 420 / widthM, 260 / heightM);
  const isWave = problem?.kind === 'standingWave';
  const shared = { venue, problem, units, onMove, scale, ...(seats && { seats }), ...(onMoveSeat && { onMoveSeat }) };
  const seen = new Set<string>();
  const key = itemsOf(venue, seats).filter(({ mark, name }) => !seen.has(`${mark} ${name}`) && seen.add(`${mark} ${name}`));

  return (
    <div className="room-view" ref={box}>
      <figure>
        <figcaption>Room, seen from above{isWave && `, ${problem.hz!.toFixed(1)} Hz at ear height`}</figcaption>
        <Drawing {...shared} view="top" />
      </figure>
      <figure>
        <figcaption>Seen from the side, standing at house left{isWave && `, ${problem.hz!.toFixed(1)} Hz through the middle of the audience`}</figcaption>
        <Drawing {...shared} view="side" />
      </figure>
      {isWave && (
        <p className="legend">
          <span>Quiet</span>
          <span className="swatches" aria-hidden="true">{Array.from({ length: LEVELS }, (_, i) => <i key={i} className={`level-${i}`} />)}</span>
          <span>Loud</span>
          {problem.modes!.length === 1 && (
            <>
              <span className="legend-line" aria-hidden="true" />
              <span>Quietest line</span>
            </>
          )}
        </p>
      )}
      {hasStage(venue) && (
        <figure>
          <figcaption>Stage up close, seen from above</figcaption>
          <StagePlot venue={venue} items={itemsOf(venue)} units={units} width={width} />
        </figure>
      )}
      {key.length > 0 && (
        <ul className="marker-key" aria-label="Items in the drawing">
          {key.map((i) => <li key={i.id}><b>{i.mark}</b> {i.name}</li>)}
        </ul>
      )}
      <p className="graph-note">Drag an item in the room drawings to move it, or select it in the top one and use the arrow keys.</p>
    </div>
  );
}
