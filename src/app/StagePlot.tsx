import type { Venue } from '../acoustics/types';
import type { Item } from './RoomView';
import { areaOf, sentence, STAGE_AREAS } from './stagePlan';
import { formatLength, type Units } from './units';

const PAD = { left: 30, right: 58, top: 50, bottom: 66 };
const MARK = 13;

/** Words of an area on two lines, so they fit a narrow third of the stage. */
const twoLines = (area: string) => {
  const cut = area.lastIndexOf(' ');
  return [sentence(area.slice(0, cut)), area.slice(cut + 1)];
};

const NAME = { w: 62, h: 28 };
/** The first corner of a cell where an area's name isn't under a marker, or none. */
function freeCorner(cell: { x: number; y: number; w: number; h: number }, markers: { x: number; y: number }[]) {
  const [top, bottom] = [cell.y + 15, cell.y + cell.h - 20];
  const [left, right] = [cell.x + 6, cell.x + cell.w - 6];
  const corners = [{ x: left, y: top }, { x: right, y: top }, { x: left, y: bottom }, { x: right, y: bottom }];
  return corners.map((at, i) => ({ ...at, anchor: i % 2 ? ('end' as const) : ('start' as const) })).find(({ x, y, anchor }) => {
    const from = anchor === 'end' ? x - NAME.w : x;
    return markers.every((m) => m.x + MARK < from || m.x - MARK > from + NAME.w || m.y + MARK < y - 11 || m.y - MARK > y - 11 + NAME.h);
  });
}

/** The stage up close, laid out like a crew's stage plot: the audience is at the bottom. */
export function StagePlot({ venue, items, units, width }: { venue: Venue; items: Item[]; units: Units; width: number }) {
  const { stage } = venue;
  const across = stage.y1 - stage.y0;
  const deep = stage.x1 - stage.x0;
  const scale = Math.min((width - PAD.left - PAD.right) / across, 300 / deep);
  const w = across * scale;
  const h = deep * scale;
  const cell = { w: w / 3, h: h / 3 };
  const onStage = items.filter(({ list, pos }) => list !== 'seats' && pos.x >= stage.x0 && pos.x <= stage.x1 && pos.y >= stage.y0 && pos.y <= stage.y1);
  const at = ({ pos }: Item) => ({ x: (pos.y - stage.y0) * scale, y: (pos.x - stage.x0) * scale });
  const names = STAGE_AREAS.flatMap((row, r) =>
    row.map((area, c) => ({ area, corner: freeCorner({ x: c * cell.w, y: r * cell.h, ...cell }, onStage.map(at)) })),
  );
  const size = `The stage is ${formatLength(across, units)} wide, ${formatLength(deep, units)} deep and ${formatLength(stage.heightM, units)} high.`;
  const gaps = { right: formatLength(Math.max(0, stage.y0), units), left: formatLength(Math.max(0, venue.room.widthM - stage.y1), units) };
  const walls = `Stage right is ${gaps.right} from the house left wall, and stage left is ${gaps.left} from the house right wall.`;
  const contents = onStage.map((i) => `${i.name}, ${areaOf(venue, i.pos)}`).join('; ');

  return (
    <svg className="stage-plot" width={w + PAD.left + PAD.right} height={h + PAD.top + PAD.bottom} role="img" aria-label={`Stage plot. ${size} ${walls}${contents && ` On it: ${contents}.`}`}>
      <g transform={`translate(${PAD.left} ${PAD.top})`}>
        <rect className="stage-floor" width={w} height={h} />
        <path className="stage-thirds" d={`M${cell.w} 0V${h}M${2 * cell.w} 0V${h}M0 ${cell.h}H${w}M0 ${2 * cell.h}H${w}`} />
        {cell.w >= 70 && cell.h >= 35 && names.map(({ area, corner }) => corner && (
          <text key={area} className="stage-area" x={corner.x} y={corner.y} textAnchor={corner.anchor}>
            {twoLines(area).map((line, i) => <tspan key={line} x={corner.x} dy={i * 14}>{line}</tspan>)}
          </text>
        ))}
        <rect className="room-edge" width={w} height={h} />
        <path className="measure" d={`M0 -36V-26M${w} -36V-26M0 -31H${w}M${w + 26} 0H${w + 36}M${w + 26} ${h}H${w + 36}M${w + 31} 0V${h}`} />
        <text className="dimension" x={w / 2} y={-38} textAnchor="middle">{formatLength(across, units)} wide</text>
        <text className="dimension" transform={`translate(${w + 49} ${h / 2}) rotate(-90)`} textAnchor="middle">{formatLength(deep, units)} deep</text>
        <text className="area-label" x={w / 2} y={-9} textAnchor="middle">Upstage</text>
        <text className="area-label" transform={`translate(-10 ${h / 2}) rotate(-90)`} textAnchor="middle">Stage right</text>
        <text className="area-label" transform={`translate(${w + 18} ${h / 2}) rotate(-90)`} textAnchor="middle">Stage left</text>
        <text className="area-label" x={w / 2} y={h + 18} textAnchor="middle">Downstage</text>
        <text className="dimension" x={w / 2} y={h + 56} textAnchor="middle">House (audience)</text>
        <text className="dimension" x={0} y={h + 36}>{gaps.right} to wall</text>
        <text className="dimension" x={w} y={h + 36} textAnchor="end">{gaps.left} to wall</text>
        {onStage.map((i) => (
          <g key={i.id} className={`marker ${i.kind}`} transform={`translate(${at(i).x} ${at(i).y})`}>
            {i.kind === 'instrument' ? <circle r={MARK} /> : <rect x={-MARK} y={-MARK} width={MARK * 2} height={MARK * 2} rx={i.kind === 'sub' ? 0 : 5} />}
            <text y="4" textAnchor="middle">{i.mark}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}
