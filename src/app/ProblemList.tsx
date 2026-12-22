import { useState } from 'react';
import type { Analysis, Problem, Severity } from '../advice/problems';

type Props = { analysis: Analysis; selectedId: string | undefined; onSelect: (id: string) => void };

/** Each severity has its own shape as well as its own color. */
export function SeverityMark({ severity }: { severity: Severity }) {
  return (
    <span className={`severity ${severity.toLowerCase()}`}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        {severity === 'High' && <path d="M6 1 11.5 11H.5Z" />}
        {severity === 'Medium' && <path d="M6 .5 11.5 6 6 11.5.5 6Z" />}
        {severity === 'Low' && <circle cx="6" cy="6" r="4" />}
      </svg>
      {severity}
    </span>
  );
}

export function ProblemList({ analysis, selectedId, onSelect }: Props) {
  const [showLow, setShowLow] = useState(false);
  const main = analysis.problems.filter((p) => p.severity !== 'Low');
  const low = analysis.problems.filter((p) => p.severity === 'Low');

  const item = (p: Problem) => (
    <li key={p.id} className={p.id === selectedId ? 'problem selected' : 'problem'}>
      <button type="button" aria-pressed={p.id === selectedId} onClick={() => onSelect(p.id)}>{p.title}</button>
      <p className="tags">
        <SeverityMark severity={p.severity} />
        <span className="estimate">{p.confidence}</span>
      </p>
      <p>{p.cause}</p>
      <p className="who">{p.who}</p>
    </li>
  );

  return (
    <>
      {analysis.warnings.length > 0 && (
        <ul className="warnings" aria-label="About this setup">
          {analysis.warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}
      {analysis.problems.length === 0 && <p>No likely problems found. Measure the room to be sure.</p>}
      {main.length > 0 && <ul className="problem-list" aria-label="Likely problems">{main.map(item)}</ul>}
      {low.length > 0 && (
        <>
          <button type="button" className="quiet" aria-expanded={showLow} aria-controls="low-problems" onClick={() => setShowLow(!showLow)}>
            {showLow ? 'Hide' : 'Show'} {low.length} low-priority {low.length === 1 ? 'problem' : 'problems'}
          </button>
          <ul id="low-problems" className="problem-list" aria-label="Low-priority problems" hidden={!showLow}>
            {showLow && low.map(item)}
          </ul>
        </>
      )}
    </>
  );
}
