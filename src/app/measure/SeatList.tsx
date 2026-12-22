import { useRef, useState } from 'react';
import type { SeatResult } from '../../measure/analyze';
import type { Output } from '../../measure/types';
import { SelectField, TextField } from '../fields';
import { MAX_SEATS } from '../limits';
import { newId, nextName, SOURCE_LABELS } from './labels';
import type { Measuring } from './useMeasuring';

const OUTPUTS: Record<Output, string> = { both: 'Both speakers', left: 'Left speaker', right: 'Right speaker' };

type Props = { seats: SeatResult[]; m: Measuring; canMeasure: boolean; onRemove: (id: string) => void };

export function SeatList({ seats, m, canMeasure, onRemove }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const [output, setOutput] = useState<Output>('both');
  const heading = useRef<HTMLHeadingElement>(null);
  const suggested = nextName('Seat', seats);
  const locked = !m.mic || m.running !== null || m.checking;

  const measure = async () => {
    const saved = await m.measureSeat({ id: newId(), name: typed?.trim() || suggested, output });
    if (saved) setTyped(null);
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
          <button type="button" className="primary" disabled={locked} onClick={() => void measure()}>Measure this seat</button>
          {!m.mic && <p className="field-hint">Turn on the microphone first.</p>}
        </div>
      ))}
    </>
  );
}
