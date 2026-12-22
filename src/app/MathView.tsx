import type { Venue } from '../acoustics/types';
import { formulas, OWN_LIMITS, type Formula } from '../advice/formulas';
import type { Units } from './units';

function Entry({ formula: f }: { formula: Formula }) {
  return (
    <article aria-labelledby={`formula-${f.id}`}>
      <h4 id={`formula-${f.id}`}>{f.name}</h4>
      <p>{f.plain}</p>
      {/* Screen readers skip or misread signs such as √ and ², so they get the words instead. */}
      <p className="formula">
        <span aria-hidden="true">{f.formula.replaceAll(' / ', '\u00a0/\u00a0')}</span>
        <span className="sr-only">{f.words}</span>
      </p>
      <p><strong>Example:</strong> {f.example}</p>
      <p className="source">Source: {f.source.url ? <a href={f.source.url} rel="noreferrer">{f.source.text}</a> : f.source.text}</p>
    </article>
  );
}

export function MathView({ venue, units }: { venue: Venue; units: Units }) {
  return (
    <main className="help math">
      <div>
        <h2 tabIndex={-1}>The math</h2>
        <p>These are the formulas behind the app, in plain words first. The examples use {venue.name.trim() || 'your room'}, so they change when you edit it on Predict. Formulas need distances in meters.</p>
        <p>The standing wave formulas assume a box-shaped room with hard walls. Other shapes get rough guidance only.</p>
      </div>
      {formulas(venue, units).map((s) => (
        <section key={s.id} className="panel" aria-labelledby={`math-${s.id}`}>
          <h3 id={`math-${s.id}`}>{s.title}</h3>
          {s.formulas.map((f) => <Entry key={f.id} formula={f} />)}
        </section>
      ))}
      <section className="panel" aria-labelledby="math-limits">
        <h3 id="math-limits">Limits we chose</h3>
        <p>These cutoffs are this app’s own. We found no published figure for how they are used here.</p>
        <ul>{OWN_LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </main>
  );
}
