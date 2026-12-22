import { useRef } from 'react';
import type { Check, Microphone } from '../../audio/microphone';
import { LEVELS_DBFS } from '../../measure/types';
import { SelectField } from '../fields';
import type { Measuring } from './useMeasuring';

const LOUDNESS = ['very quiet', 'quiet', 'moderate', 'fairly loud', 'loud', 'very loud'];
const EFFECTS: [keyof Microphone['processing'], string][] = [
  ['echo', 'echo cancellation'],
  ['noise', 'noise suppression'],
  ['gain', 'automatic gain'],
];
const named = (mic: Microphone, state: Check) => EFFECTS.filter(([key]) => mic.processing[key] === state).map(([, name]) => name);
const inWords = new Intl.ListFormat('en-US', { type: 'conjunction' });
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export function SetUp({ m }: { m: Measuring }) {
  const quieter = useRef<HTMLButtonElement>(null);
  const louder = useRef<HTMLButtonElement>(null);
  const calibrationInput = useRef<HTMLInputElement>(null);
  const micHeading = useRef<HTMLHeadingElement>(null);
  const busy = m.running !== null;
  const { shownMic: mic, switchingTo, level } = m;
  const unknown = mic ? named(mic, 'unknown') : [];

  const setLevel = (next: number) => {
    m.setLevel(next);
    // A button that has just reached its limit can't keep focus.
    if (next === 0) louder.current?.focus();
    if (next === LEVELS_DBFS.length - 1) quieter.current?.focus();
  };

  return (
    <div className="set-up">
      <div className="set-up-part">
        <h3 ref={micHeading} tabIndex={-1}>Microphone</h3>
        {mic ? (
          <>
            {switchingTo === null ? <p className="mic-on">Microphone is on</p> : <p>Switching microphone</p>}
            {m.microphones.length > 1 ? (
              <fieldset className="plain" disabled={busy}>
                <SelectField label="Microphone" value={switchingTo ?? mic.id} onChange={(id) => void m.turnOn(id).then((ok) => ok || micHeading.current?.focus())}>
                  {!m.microphones.some((d) => d.id === mic.id) && <option value={mic.id}>{mic.label}</option>}
                  {m.microphones.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </SelectField>
              </fieldset>
            ) : (
              <p>{mic.label}</p>
            )}
            <ul className="field-hint">
              {named(mic, 'on').map((name) => (
                <li key={name}>{`${capital(name)} is still on, so results may be wrong. Turn it off in your computer’s sound settings, or try another microphone.`}</li>
              ))}
              {unknown.length > 0 && (
                <li>{`This browser can’t confirm that ${inWords.format(unknown)} ${unknown.length > 1 ? 'are' : 'is'} off. If results look odd, try Chrome, Edge or Firefox.`}</li>
              )}
            </ul>
            <button type="button" onClick={() => { micHeading.current?.focus(); m.stop(); m.turnOff(); }}>Turn off</button>
          </>
        ) : (
          <>
            <p>Your browser will ask for permission. Sound is measured on this device and never saved or sent.</p>
            <button type="button" className="primary" onClick={() => { micHeading.current?.focus(); void m.turnOn(); }}>Turn on microphone</button>
          </>
        )}
      </div>

      <div className="set-up-part">
        <h3>Calibration</h3>
        <p>{m.calibration ? `Calibrated with ${m.calibration.name}` : 'No file loaded. Results will say “Uncalibrated microphone”.'}</p>
        <p className="field-hint">Measurement microphones come with a file that corrects their own errors.</p>
        <div className="row">
          <label className="button file">
            Load calibration file
            <input
              ref={calibrationInput}
              type="file"
              accept=".txt,.cal,.frd,.csv,text/plain"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void m.loadCalibration(file).finally(() => { if (calibrationInput.current) calibrationInput.current.value = ''; });
              }}
            />
          </label>
          {m.calibration && (
            <button type="button" className="quiet" disabled={busy} onClick={() => { calibrationInput.current?.focus(); m.clearCalibration(); }}>
              Remove calibration
            </button>
          )}
        </div>
      </div>

      <div className="set-up-part">
        <h3>Level</h3>
        <p className="caution">Turn your system down first. Each sweep starts quietly. Protect your hearing, and stop if anything sounds strained.</p>
        <p aria-live="polite">{`Level ${level + 1} of ${LEVELS_DBFS.length}, ${LOUDNESS[level]}`}</p>
        <div className="row">
          <button ref={quieter} type="button" disabled={busy || level === 0} onClick={() => setLevel(level - 1)}>Quieter</button>
          <button ref={louder} type="button" disabled={busy || level === LEVELS_DBFS.length - 1} onClick={() => setLevel(level + 1)}>A little louder</button>
        </div>
      </div>
    </div>
  );
}
