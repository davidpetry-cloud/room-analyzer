import { measuredFindings, type Measurements } from '../../advice/measured';
import type { Venue } from '../../acoustics/types';
import type { Units } from '../units';

export function Findings({ measurements, venue, units }: { measurements: Measurements; venue: Venue; units: Units }) {
  const { findings, notes } = measuredFindings(measurements, venue, units);
  const toFix = findings.filter((f) => f.verdict !== 'Leave alone').length;
  const empty = !measurements.seats.length && !measurements.pairs.length;
  return (
    <>
      <h2 id="findings-title">{empty ? 'What to fix' : toFix === 0 ? 'Nothing to fix so far' : `${toFix} to fix`}</h2>
      {empty && <p>Measure a seat to see what needs treatment, delay, EQ, or nothing at all.</p>}
      {notes.length > 0 && <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      {findings.length > 0 && (
        <ol className="fixes">
          {findings.map((f) => (
            <li key={f.id} className={f.verdict === 'Leave alone' ? 'fix weak' : 'fix'}>
              <div className="fix-head">
                <h3>{f.title}</h3>
                <span className="verdict">{`${f.verdict}. ${f.label}.`}</span>
              </div>
              <p className="action">{f.action}</p>
              <p>{f.why}</p>
              <p className="limits">{f.limits}</p>
              {f.safety.length > 0 && <ul className="safety">{f.safety.map((s) => <li key={s}>{s}</li>)}</ul>}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
