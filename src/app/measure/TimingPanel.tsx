import { useRef, useState } from 'react';
import type { PairResult } from '../../measure/analyze';
import { TextField } from '../fields';
import { MAX_SEATS } from '../limits';
import { newId, nextName, SOURCE_LABELS } from './labels';
import type { Measuring } from './useMeasuring';

function describe({ timing: { offsetMs, identical } }: PairResult): string {
  if (identical) return 'Both sides sounded identical.';
  if (Math.abs(offsetMs) < 0.1) return 'Both speakers arrive together.';
  return `The ${offsetMs > 0 ? 'right' : 'left'} speaker arrives ${Math.abs(offsetMs).toFixed(1)} ms later.`;
}

type Props = { pairs: PairResult[]; m: Measuring; canMeasure: boolean; onRemove: (id: string) => void };

export function TimingPanel({ pairs, m, canMeasure, onRemove }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const suggested = nextName('Position', pairs);
  const busy = m.running !== null || m.checking;
  const locked = !m.mic || busy;

  const compare = async () => {
    if (await m.measurePair({ id: newId(), name: typed?.trim() || suggested })) setTyped(null);
  };

  return (
    <>
      <h2 id="timing-title" ref={heading} tabIndex={-1}>Timing</h2>
      {pairs.length > 0 && (
        <ul className="results" aria-label="Timing results">
          {pairs.map((p) => (
            <li key={p.id}>
              <div className="result">
                <h3>{p.name}</h3>
                <p>{describe(p)}</p>
                <p>{SOURCE_LABELS[p.source]}</p>
              </div>
              {canMeasure && (
                <button type="button" aria-label={`Repeat timing at ${p.name}`} disabled={locked} onClick={() => void m.measurePair({ id: p.id, name: p.name })}>
                  Repeat
                </button>
              )}
              <button type="button" className="quiet" aria-label={`Remove timing at ${p.name}`} disabled={m.running !== null} onClick={() => { heading.current?.focus(); onRemove(p.id); }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {canMeasure && (pairs.length >= MAX_SEATS ? (
        <p>You have compared timing at {MAX_SEATS} positions, the most this app keeps. Remove one to add another.</p>
      ) : (
        <div className="measure-form">
          <p>Finds out which speaker reaches you first. Start on the center line, the same distance from both speakers. Keep the microphone still while both sides play.</p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void m.playSide('left')}>Play left</button>
            <button type="button" disabled={busy} onClick={() => void m.playSide('right')}>Play right</button>
          </div>
          <p className="field-hint">Check that each button plays the speaker you expect.</p>
          <fieldset className="plain field-row" disabled={m.running !== null}>
            <TextField label="Listening position" value={typed ?? suggested} onChange={setTyped} />
          </fieldset>
          <button type="button" className="primary" disabled={locked} onClick={() => void compare()}>Compare timing</button>
        </div>
      ))}
    </>
  );
}
