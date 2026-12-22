import type { PlacedInstrument, Speaker, Vec3, Venue } from '../acoustics/types';
import { INSTRUMENTS } from '../data/instruments';
import { focusAdd, LengthField, SelectField, TextField } from './fields';
import { LIMITS, MAX_ITEMS } from './limits';
import { areaOf, sentence } from './stagePlan';
import type { Units } from './units';

type Props = { venue: Venue; units: Units; onChange: (venue: Venue) => void };

function PositionFields({ venue, pos, units, onChange }: { venue: Venue; pos: Vec3; units: Units; onChange: (pos: Vec3) => void }) {
  return (
    <>
      <p className="field-hint">{sentence(areaOf(venue, pos))}</p>
      <div className="field-row">
        <LengthField label="From upstage wall" noun="distance" value={pos.x} units={units} onChange={(x) => onChange({ ...pos, x })} />
        <LengthField label="From house left wall" noun="distance" value={pos.y} units={units} onChange={(y) => onChange({ ...pos, y })} />
        <LengthField label="Above house floor" noun="height" value={pos.z} units={units} range={LIMITS.up} onChange={(z) => onChange({ ...pos, z })} />
      </div>
    </>
  );
}

const newId = () => crypto.randomUUID();
const onStage = ({ stage }: Venue): Vec3 => ({
  x: (stage.x0 + stage.x1) / 2,
  y: (stage.y0 + stage.y1) / 2,
  z: stage.heightM + 0.5,
});

export function SpeakerTable({ venue, units, onChange }: Props) {
  const { speakers } = venue;
  const update = (id: string, patch: Partial<Speaker>) =>
    onChange({ ...venue, speakers: speakers.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return (
    <>
      {speakers.map((s, i) => (
        <fieldset key={s.id} className="item">
          <legend>{s.name || `Speaker ${i + 1}`}</legend>
          <TextField label="Name" value={s.name} onChange={(name) => update(s.id, { name })} />
          <SelectField label="Type" value={s.kind} onChange={(kind) => update(s.id, { kind: kind as Speaker['kind'] })}>
            <option value="main">Main speaker</option>
            <option value="sub">Subwoofer</option>
            <option value="monitor">Stage monitor</option>
          </SelectField>
          <PositionFields venue={venue} pos={s.pos} units={units} onChange={(pos) => update(s.id, { pos })} />
          <button type="button" className="quiet" onClick={(e) => { focusAdd(e); onChange({ ...venue, speakers: speakers.filter((x) => x.id !== s.id) }); }}>
            Remove {s.name || `speaker ${i + 1}`}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="add"
        disabled={speakers.length >= MAX_ITEMS}
        onClick={() =>
          onChange({
            ...venue,
            speakers: [...speakers, { id: newId(), name: `Speaker ${speakers.length + 1}`, kind: 'main', pos: onStage(venue) }],
          })
        }
      >
        Add speaker
      </button>
    </>
  );
}

export function InstrumentTable({ venue, units, onChange }: Props) {
  const { instruments } = venue;
  const update = (id: string, patch: Partial<PlacedInstrument>) =>
    onChange({ ...venue, instruments: instruments.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  return (
    <>
      {instruments.map((item) => {
        const { label } = INSTRUMENTS[item.instrumentId]!;
        return (
          <fieldset key={item.id} className="item">
            <legend>{label}</legend>
            <SelectField label="Instrument" value={item.instrumentId} onChange={(instrumentId) => update(item.id, { instrumentId })}>
              {Object.values(INSTRUMENTS).map((i) => (
                <option key={i.id} value={i.id}>{i.label}</option>
              ))}
            </SelectField>
            <PositionFields venue={venue} pos={item.pos} units={units} onChange={(pos) => update(item.id, { pos })} />
            <button
              type="button"
              className="quiet"
              onClick={(e) => { focusAdd(e); onChange({ ...venue, instruments: instruments.filter((x) => x.id !== item.id) }); }}
            >
              Remove {label.toLowerCase()}
            </button>
          </fieldset>
        );
      })}
      <button
        type="button"
        className="add"
        disabled={instruments.length >= MAX_ITEMS}
        onClick={() => onChange({ ...venue, instruments: [...instruments, { id: newId(), instrumentId: 'bass4', pos: onStage(venue) }] })}
      >
        Add instrument
      </button>
    </>
  );
}
