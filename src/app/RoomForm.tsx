import type { ReactNode } from 'react';
import type { Patch, Rect, SurfaceId, Venue } from '../acoustics/types';
import { SURFACE_NAMES } from '../advice/problems';
import { MATERIALS } from '../data/materials';
import { focusAdd, LengthField, NumberField, SelectField, TextField } from './fields';
import { LIMITS, MAX_ITEMS } from './limits';
import { InstrumentTable, SpeakerTable } from './PlacementTable';
import { sentence } from './stagePlan';
import type { Units } from './units';

type Props = { venue: Venue; units: Units; onChange: (venue: Venue) => void };

const SURFACES = Object.keys(SURFACE_NAMES) as SurfaceId[];
const plainNumber = (text: string) => {
  const clean = text.trim().replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(clean) ? Number(clean) : null;
};
/** Areas are often typed with a thousands comma, such as 1,200. */
const areaNumber = (text: string) =>
  plainNumber(/^\s*[1-9]\d{0,2}(,\d{3})+(\.\d+)?\s*$/.test(text) ? text.replaceAll(',', '') : text);
const SQ_FT = 0.3048 ** 2;

function MaterialOptions({ groups }: { groups?: string[] }) {
  const all = Object.values(MATERIALS);
  const names = [...new Set(all.map((m) => m.group))].filter((g) => !groups || groups.includes(g));
  return names.map((group) => (
    <optgroup key={group} label={group}>
      {all.filter((m) => m.group === group).map((m) => (
        <option key={m.id} value={m.id}>{m.label}</option>
      ))}
    </optgroup>
  ));
}

function Section({ name, open, children }: { name: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open}>
      <summary><span>{name}</span></summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

const FURTHEST = LIMITS.across[1];
type AreaLabels = { width: string; depth: string; near: string; houseLeft: string; houseRight: string };
const STAGE_LABELS: AreaLabels = {
  width: 'Width, stage right to stage left',
  depth: 'Depth, upstage to downstage',
  near: 'Upstage edge, from upstage wall',
  houseLeft: 'Stage right edge to house left wall',
  houseRight: 'Stage left edge to house right wall',
};
const AUDIENCE_LABELS: AreaLabels = {
  width: 'Width, house left to house right',
  depth: 'Depth, front row to back row',
  near: 'Front row, from upstage wall',
  houseLeft: 'House left edge to house left wall',
  houseRight: 'House right edge to house right wall',
};

/** An area by its size and where it starts. Moving it keeps its size. */
function AreaFields<T extends Rect>({ area, labels, roomWidth, units, onChange, children }: { area: T; labels: AreaLabels; roomWidth: number; units: Units; onChange: (area: T) => void; children: ReactNode }) {
  const depth = area.x1 - area.x0;
  const width = area.y1 - area.y0;
  const spare = Math.max(0, roomWidth - width);
  const end = (start: number, size: number) => Math.min(start + size, FURTHEST);
  return (
    <div className="field-row">
      <LengthField label={labels.width} noun="width" value={width} units={units} range={[0, FURTHEST - area.y0]} onChange={(size) => onChange({ ...area, y1: end(area.y0, size) })} />
      <LengthField label={labels.depth} noun="depth" value={depth} units={units} range={[0, FURTHEST - area.x0]} onChange={(size) => onChange({ ...area, x1: end(area.x0, size) })} />
      <LengthField label={labels.houseLeft} noun="distance" value={area.y0} units={units} range={[0, FURTHEST - width]} onChange={(y0) => onChange({ ...area, y0, y1: end(y0, width) })} />
      <LengthField label={labels.houseRight} noun="distance" value={Math.max(0, roomWidth - area.y1)} units={units} range={[0, spare]} onChange={(gap) => onChange({ ...area, y0: Math.max(0, spare - gap), y1: end(Math.max(0, spare - gap), width) })} />
      <LengthField label={labels.near} noun="distance" value={area.x0} units={units} range={[0, FURTHEST - depth]} onChange={(x0) => onChange({ ...area, x0, x1: end(x0, depth) })} />
      {children}
    </div>
  );
}

export function RoomForm({ venue, units, onChange }: Props) {
  const { room, patches } = venue;
  const setRoom = (patch: Partial<Venue['room']>) => onChange({ ...venue, room: { ...room, ...patch } });
  const setPatch = (id: string, patch: Partial<Patch>) =>
    onChange({ ...venue, patches: patches.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const fahrenheit = units === 'ft';
  const areaUnit = units === 'ft' ? SQ_FT : 1;

  return (
    <form className="room-form" onSubmit={(e) => e.preventDefault()}>
      <TextField label="Venue name" value={venue.name} onChange={(name) => onChange({ ...venue, name })} />

      <Section name="Room" open>
        <div className="field-row">
          <LengthField label="Length" noun="length" value={room.lengthM} units={units} range={LIMITS.length} onChange={(lengthM) => setRoom({ lengthM })} />
          <LengthField label="Width" noun="width" value={room.widthM} units={units} range={LIMITS.width} onChange={(widthM) => setRoom({ widthM })} />
          <LengthField label="Height" noun="height" value={room.heightM} units={units} range={LIMITS.height} onChange={(heightM) => setRoom({ heightM })} />
          <NumberField
            key={units}
            label="Air temperature"
            value={venue.temperatureC}
            show={(c) => String(Math.round((fahrenheit ? c * 1.8 + 32 : c) * 10) / 10)}
            read={(text) => {
              const n = plainNumber(text);
              return n === null || !fahrenheit ? n : (n - 32) / 1.8;
            }}
            range={LIMITS.temperature}
            error={`Enter a temperature between ${fahrenheit ? '32 and 113 °F' : '0 and 45 °C'}.`}
            unit={fahrenheit ? '°F' : '°C'}
            onChange={(temperatureC) => onChange({ ...venue, temperatureC })}
          />
        </div>
        <NumberField
          label="Known decay time (RT60), optional"
          value={venue.knownDecayS}
          show={String}
          read={plainNumber}
          range={LIMITS.knownDecay}
          error="Enter a decay time between 0.2 and 10 seconds, or leave it empty."
          unit="s"
          hint={
            venue.knownDecayS === undefined
              ? 'Leave empty to estimate it from the surfaces.'
              : 'The prediction uses this time, so changing surfaces or panels won’t change it. Clear it to estimate from the surfaces.'
          }
          onChange={(knownDecayS) => onChange({ ...venue, knownDecayS })}
          onClear={() => {
            const { knownDecayS: _, ...rest } = venue;
            onChange(rest);
          }}
        />
        <label className="check">
          <input type="checkbox" checked={venue.irregular} onChange={(e) => onChange({ ...venue, irregular: e.target.checked })} />
          <span>This room isn’t a simple box</span>
        </label>
      </Section>

      <Section name="Surfaces">
        {SURFACES.map((s) => (
          <SelectField key={s} label={sentence(SURFACE_NAMES[s])} value={venue.surfaces[s]} onChange={(id) => onChange({ ...venue, surfaces: { ...venue.surfaces, [s]: id } })}>
            <MaterialOptions />
          </SelectField>
        ))}
        {patches.map((p, i) => (
          <fieldset key={p.id} className="item">
            <legend>Panel or curtain {i + 1}</legend>
            <SelectField label="Where" value={p.surface} onChange={(surface) => setPatch(p.id, { surface: surface as SurfaceId })}>
              {SURFACES.map((s) => <option key={s} value={s}>{sentence(SURFACE_NAMES[s])}</option>)}
            </SelectField>
            <SelectField label="Material" value={p.materialId} onChange={(materialId) => setPatch(p.id, { materialId })}>
              <MaterialOptions />
            </SelectField>
            <NumberField
              key={units}
              label="Area"
              value={p.areaM2}
              show={(m2) => String(Math.round((m2 / areaUnit) * 10) / 10)}
              read={(text) => {
                const n = areaNumber(text);
                return n === null ? null : n * areaUnit;
              }}
              range={LIMITS.area}
              error={`Enter an area up to ${units === 'ft' ? '43,000 sq ft' : '4000 m²'}.`}
              unit={units === 'ft' ? 'sq ft' : 'm²'}
              onChange={(areaM2) => setPatch(p.id, { areaM2 })}
            />
            <button type="button" className="quiet" onClick={(e) => { focusAdd(e); onChange({ ...venue, patches: patches.filter((x) => x.id !== p.id) }); }}>
              Remove panel {i + 1}
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          className="add"
          disabled={patches.length >= MAX_ITEMS}
          onClick={() =>
            onChange({
              ...venue,
              patches: [...patches, { id: crypto.randomUUID(), surface: 'backWall', materialId: 'panel_fabric_covered_6pcf', areaM2: 10 }],
            })
          }
        >
          Add panel or curtain
        </button>
      </Section>

      <Section name="Stage">
        <p className="field-hint">Stage left and right are the performer’s, facing the audience. House left and right are the audience’s, facing the stage. So house left is stage right, where the left main speaker goes.</p>
        <p className="field-hint">Changing the distance to either side wall moves the stage and keeps its width.</p>
        <AreaFields area={venue.stage} labels={STAGE_LABELS} roomWidth={room.widthM} units={units} onChange={(stage) => onChange({ ...venue, stage })}>
          <LengthField label="Height, above house floor" noun="height" value={venue.stage.heightM} units={units} range={LIMITS.up} onChange={(heightM) => onChange({ ...venue, stage: { ...venue.stage, heightM } })} />
        </AreaFields>
      </Section>

      <Section name="Speakers">
        <SpeakerTable venue={venue} units={units} onChange={onChange} />
      </Section>

      <Section name="Instruments">
        <InstrumentTable venue={venue} units={units} onChange={onChange} />
      </Section>

      <Section name="Audience">
        <AreaFields area={venue.audience} labels={AUDIENCE_LABELS} roomWidth={room.widthM} units={units} onChange={(audience) => onChange({ ...venue, audience })}>
          <LengthField label="Ear height" noun="height" value={venue.audience.earHeightM} units={units} range={LIMITS.up} onChange={(earHeightM) => onChange({ ...venue, audience: { ...venue.audience, earHeightM } })} />
        </AreaFields>
        <SelectField label="Crowd or seating" value={venue.audience.materialId} onChange={(materialId) => onChange({ ...venue, audience: { ...venue.audience, materialId } })}>
          <MaterialOptions groups={['Audience and seating']} />
        </SelectField>
      </Section>
    </form>
  );
}
