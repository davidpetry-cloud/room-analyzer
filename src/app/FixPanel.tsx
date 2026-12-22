import type { Ref } from 'react';
import type { Venue } from '../acoustics/types';
import { fixesFor, type FixKind } from '../advice/fixes';
import type { Analysis, Problem } from '../advice/problems';
import type { Units } from './units';

export const FIX_NAMES: Record<FixKind, string> = {
  placement: 'Placement',
  materials: 'Materials',
  angles: 'Angles',
  delay: 'Delay',
  eq: 'EQ',
};

type Props = { problem: Problem; venue: Venue; analysis: Analysis; units: Units; headingRef: Ref<HTMLHeadingElement> };

export function FixPanel({ problem, venue, analysis, units, headingRef }: Props) {
  return (
    <>
      <h2 id="fix-title" ref={headingRef} tabIndex={-1}>How to fix: {problem.title}</h2>
      <ol className="fixes" aria-label="Fixes, in the order to try them">
        {fixesFor(problem, venue, analysis, units).map((fix) => (
          <li key={fix.kind} className={fix.recommended ? 'fix' : 'fix weak'}>
            <div className="fix-head">
              <h3>{FIX_NAMES[fix.kind]}</h3>
              {!fix.recommended && <span className="verdict">{fix.kind === 'angles' ? 'Won’t solve this' : 'Not the best choice here'}</span>}
            </div>
            <p className="action">{fix.action}</p>
            <p>{fix.effect}</p>
            <p className="limits">{fix.limits}</p>
            {fix.safety.length > 0 && (
              <ul className="safety" aria-label="Safety">
                {fix.safety.map((s) => <li key={s}>{s}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}
