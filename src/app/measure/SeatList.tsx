import { useRef, useState } from 'react';
import type { Room } from '../../acoustics/types';
import type { SeatResult } from '../../measure/analyze';
import type { Output } from '../../measure/types';
import { SelectField, TextField } from '../fields';
import { MAX_SEATS } from '../limits';
import { formatLength, type Units } from '../units';
import { newId, nextName, OUTPUTS, SOURCE_LABELS } from './labels';
import { isInside, SeatPosition, type Place } from './SeatPosition';
import type { Measuring } from './useMeasuring';

type Props = {
  seats: SeatResult[];
  m: Measuring;
  room: Room;
  units: Units;
  canMeasure: boolean;
  onRemove: (id: string) => void;
  onPlace: (id: string, place: Place | undefined) => void;
};

const whereIs = (p: Place, units: Units) => `${formatLength(p.x, units)} from the upstage wall, ${formatLength(p.y, units)} from the house left wall`;

export function SeatList({ seats, m, room, units, canMeasure, onRemove, onPlace }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const [output, setOutput] = useState<Output>('both');
  const [place, setPlace] = useState<Place>();
  /** Changes after each seat, so half-typed distances don't carry over to the next one. */
  const [form, setForm] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const suggested = nextName('Seat', seats);
  const locked = !m.mic || m.running !== null || m.checking;

  const measure = async () => {
    const saved = await m.measureSeat({ id: newId(), name: typed?.trim() || suggested, output, ...(place && { position: place }) });
    if (!saved) return;
    setTyped(null);
    setPlace(undefined);
    setForm((n) => n + 1);
  };

  return (
    <>
      <h2 id="seats-title" ref={heading} tabIndex={-1}>Seats</h2>
      {seats.length > 0 && (
        <ul className="results" aria-label="Measured seats">
          {seats.map((s) => (
            <li key={s.id}>
              <div className="result">
                <h3>{s.name}</h3>
                <p>{`${SOURCE_LABELS[s.source]}. ${OUTPUTS[s.output]}.${s.calibrated ? '' : ' Uncalibrated microphone.'}`}</p>
                <details className="place">
                  <summary>{s.position ? `${whereIs(s.position, units)}${isInside(s.position, room) ? '' : '. Outside the room, so it isn’t used.'}` : 'Add a position'}</summary>
                  <SeatPosition legend={`Position of ${s.name}`} place={s.position} room={room} units={units} onChange={(next) => onPlace(s.id, next)} />
                </details>
              </div>
              {canMeasure && (
                <button type="button" aria-label={`Repeat ${s.name}`} disabled={locked} onClick={() => void m.measureSeat({ id: s.id, name: s.name, output: s.output })}>
                  Repeat
                </button>
              )}
              <button type="button" className="quiet" aria-label={`Remove ${s.name}`} disabled={m.running !== null} onClick={() => { heading.current?.focus(); onRemove(s.id); }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {canMeasure && (seats.length >= MAX_SEATS ? (
        <p>You have measured {MAX_SEATS} seats, the most this app compares. Remove one to measure another.</p>
      ) : (
        <div className="measure-form">
          <p>Put the microphone at ear height, then measure. Three or more seats give EQ advice you can trust.</p>
          <fieldset className="plain field-row" disabled={m.running !== null}>
            <TextField label="Seat name" value={typed ?? suggested} onChange={setTyped} />
            <SelectField label="Speakers to play" value={output} onChange={(v) => setOutput(v as Output)}>
              {(Object.keys(OUTPUTS) as Output[]).map((o) => <option key={o} value={o}>{OUTPUTS[o]}</option>)}
            </SelectField>
          </fieldset>
          <fieldset className="plain" disabled={m.running !== null}>
            <SeatPosition key={form} legend="Position of this seat, optional" place={place} room={room} units={units} onChange={setPlace} />
            <p className="field-hint">With three or more positions, the app can check whether its prediction fits this room.</p>
          </fieldset>
          <button type="button" className="primary" disabled={locked} onClick={() => void measure()}>Measure this seat</button>
          {!m.mic && <p className="field-hint">Turn on the microphone first.</p>}
        </div>
      ))}
    </>
  );
}
