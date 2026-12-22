import { useEffect, useMemo, useRef, useState } from 'react';
import type { Venue } from '../../acoustics/types';
import { comparePlan, GOOD_FIT, type PlanItem } from '../../advice/compare';
import { fixesFor, type Fix, type FixKind } from '../../advice/fixes';
import { averageDecay, type Finding, type Measurements } from '../../advice/measured';
import { previewCuts, previewDelay, previewFix, type Preview } from '../../advice/preview';
import { LEAST_SEATS } from '../../advice/peaks';
import type { Analysis } from '../../advice/problems';
import { emptyVenue } from '../../data/emptyVenue';
import { averageLevels, GRID, median } from '../../measure/curves';
import type { Output } from '../../measure/types';
import { FIX_NAMES } from '../FixPanel';
import { LIMITS } from '../limits';
import { OUTPUTS } from '../measure/labels';
import { SeverityMark } from '../ProblemList';
import type { Units } from '../units';
import { BeforeAfter, PreviewChart } from './PreviewChart';

type Props = {
  venue: Venue;
  analysis: Analysis;
  measurements: Measurements;
  units: Units;
  /** Sets the decay time the prediction uses. Undefined goes back to the estimate. */
  onDecay: (seconds: number | undefined) => void;
};

/** A measured finding already covers these kinds of predicted fix. */
const COVERS: Record<Finding['verdict'], FixKind[]> = { Treatment: ['materials'], Delay: ['delay'], EQ: ['eq'], 'Leave alone': [] };
type Step = { fix: Fix; preview: Preview; helps: boolean };
type Entry = PlanItem & { steps: Step[] };

/** Compares two venues by value. A missing field and an undefined one are the same. */
const same = (a: unknown, b: unknown): boolean =>
  a && b && typeof a === 'object' && typeof b === 'object'
    ? [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
    : a === b;

export function PlanView({ venue, analysis, measurements, units, onDecay }: Props) {
  const { seats, pairs } = measurements;
  const { entries, fit, notes } = useMemo(() => {
    const { items, ...rest } = comparePlan(venue, analysis, measurements, units);
    const entries = items.map((item): Entry => {
      const covered = item.findings.flatMap((f) => COVERS[f.verdict]);
      const fixes = item.problem ? fixesFor(item.problem, venue, analysis, units).filter((f) => f.recommended && !covered.includes(f.kind)) : [];
      const steps = fixes.map((fix) => {
        const preview = previewFix(fix, item.problem!, venue, analysis, units);
        return { fix, preview, helps: preview.kind !== 'bass' || preview.changeDb < -1 };
      });
      return { ...item, steps: [...steps.filter((s) => s.helps), ...steps.filter((s) => !s.helps)] };
    });
    return { entries, ...rest };
  }, [venue, analysis, measurements, units]);

  /** Paper can't be clicked, so everything but the data tables opens for printing and closes again after. */
  const page = useRef<HTMLElement>(null);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const open = () => {
      setToday(new Date());
      opened = [...opened, ...page.current!.querySelectorAll<HTMLDetailsElement>('details:not([open], .data-table)')];
      opened.forEach((d) => (d.open = true));
    };
    const close = () => {
      opened.forEach((d) => (d.open = false));
      opened = [];
    };
    window.addEventListener('beforeprint', open);
    window.addEventListener('afterprint', close);
    return () => {
      window.removeEventListener('beforeprint', open);
      window.removeEventListener('afterprint', close);
    };
  }, []);

  const simulated = [...seats, ...pairs].some((m) => m.source === 'simulated');
  const nothingYet = !seats.length && !pairs.length && same({ ...venue, name: '' }, { ...emptyVenue, name: '' });
  const minor = entries.filter((e) => e.label === 'Estimate' && e.severity === 'Low');
  const alone = entries.filter((e) => !e.steps.length && e.findings.every((f) => f.verdict === 'Leave alone') && e.findings.length > 0);
  const main = entries.filter((e) => !minor.includes(e) && !alone.includes(e));

  return (
    <main className="plan" ref={page}>
      <div className="plan-head">
        <div>
          <h2 tabIndex={-1}>Your plan for {venue.name.trim() || 'this room'}</h2>
          {nothingYet ? (
            <p>There is nothing to plan yet. <a href="#predict">Describe your room</a> to predict its problems, or <a href="#measure">Measure a seat</a> to find them.</p>
          ) : (
            <>
              {simulated && <p>These measurements are simulated, so they say nothing about your real room.</p>}
              {!seats.length && !pairs.length && <p>Everything here is an estimate so far. <a href="#measure">Measure the room</a> before you buy or build anything.</p>}
              {fit && fit.fit >= GOOD_FIT && <p>The prediction fits {simulated ? 'the simulated' : 'this'} room well at {fit.seats} seats.</p>}
              {notes.length > 0 && <ul className="notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            </>
          )}
        </div>
        {!nothingYet && <button type="button" className="primary" onClick={() => window.print()}>Print plan</button>}
      </div>
      {!nothingYet && (
        <>
          <section className="panel" aria-labelledby="plan-fixes">
            <h2 id="plan-fixes">What to fix, best supported first</h2>
            {main.length ? <ol className="plan-list">{main.map((e) => <Item key={e.id} entry={e} measurements={measurements} />)}</ol> : <p>Nothing serious was found.</p>}
            <Folded title="Low-priority estimates" entries={minor} measurements={measurements} />
            <Folded title="Leave alone" entries={alone} measurements={measurements} />
          </section>
          <Settings entries={entries} measurements={measurements} />
          <MeasuredDecay venue={venue} analysis={analysis} measurements={measurements} simulated={simulated} onDecay={onDecay} />
          <p className="print-only">
            {`Printed ${today.toLocaleDateString('en-US', { dateStyle: 'long' })}. Predictions are estimates for a simple box-shaped room, so measure before you buy treatment or set EQ. Have a qualified rigger install anything overhead, and check that materials meet local fire rules.`}
          </p>
        </>
      )}
    </main>
  );
}

type ItemProps = { entry: Entry; measurements: Measurements };

function Folded({ title, entries, measurements }: { title: string; entries: Entry[]; measurements: Measurements }) {
  if (!entries.length) return null;
  return (
    <details className="folded">
      <summary>{`${title} (${entries.length})`}</summary>
      <ol className="plan-list">{entries.map((e) => <Item key={e.id} entry={e} measurements={measurements} />)}</ol>
    </details>
  );
}

function Item({ entry, measurements }: ItemProps) {
  const { label, title, severity, findings, steps, note, problem } = entry;
  const first = steps[0]?.helps || !findings.length ? 1 : 0;
  const more = steps.slice(first);
  const moving = !problem || steps.some((s) => s.fix.kind === 'placement' && s.helps);
  return (
    <li>
      <h3>{title}</h3>
      <p className="tags">
        <span className={label === 'Confirmed by both' ? 'agreement strong' : 'agreement'}>{label}</span>
        {severity && <SeverityMark severity={severity} />}
      </p>
      {problem && (problem.kind === 'standingWave' || !findings.length) && <p>{problem.cause}</p>}
      {note && <p className="limits">{note}</p>}
      <div className="steps-to-take">
        {findings.map((f) => (
          <div key={f.id}>
            <h4>{f.verdict}</h4>
            <p className="action">{f.action}{moving && f.first && ` ${f.first}`}</p>
            {problem?.kind !== 'standingWave' && <p>{f.why}</p>}
            <p className="limits">{f.limits}</p>
            <Safety lines={f.safety} />
            {f.delay && <DelayPreview measurements={measurements} delay={f.delay} />}
          </div>
        ))}
        {steps.slice(0, first).map((s) => <PredictedFix key={s.fix.kind} step={s} />)}
        {more.length > 0 && (
          <details className="folded">
            <summary>{`Other options (${more.length})`}</summary>
            <div className="options">{more.map((s) => <PredictedFix key={s.fix.kind} step={s} />)}</div>
          </details>
        )}
      </div>
    </li>
  );
}

function PredictedFix({ step: { fix, preview, helps } }: { step: Step }) {
  return (
    <div className={helps ? undefined : 'no-gain'}>
      <div className="fix-head">
        <h4>{FIX_NAMES[fix.kind]}</h4>
        {!helps && <span className="verdict">Not worth it here</span>}
      </div>
      <p className={helps ? 'action' : undefined}>{fix.action}</p>
      <p className="expect"><strong>{preview.kind === 'none' ? 'Preview:' : 'Estimate:'}</strong> {preview.summary}</p>
      <p className="limits">{fix.limits}</p>
      <Safety lines={fix.safety} />
      <PreviewChart preview={preview} title={`${FIX_NAMES[fix.kind]}: predicted bass in the audience`} sides={['The early speaker', 'The other']} />
    </div>
  );
}

const Safety = ({ lines }: { lines: string[] }) =>
  lines.length > 0 && <ul className="safety" aria-label="Safety">{lines.map((s) => <li key={s}>{s}</li>)}</ul>;

function DelayPreview({ measurements, delay }: { measurements: Measurements; delay: NonNullable<Finding['delay']> }) {
  const preview = previewDelay(measurements.pairs, delay);
  return (
    <>
      <p className="expect"><strong>Estimate:</strong> {preview.summary}</p>
      <PreviewChart preview={preview} title="Timing" />
    </>
  );
}

/** Everything to type into a mixer or processor. Only measurements are precise enough for this. */
function Settings({ entries, measurements }: { entries: Entry[]; measurements: Measurements }) {
  const findings = entries.flatMap((e) => e.findings);
  const cuts = findings.filter((f) => f.eq).sort((a, b) => a.eq!.hz - b.eq!.hz);
  const delays = findings.filter((f) => f.delay);
  const enough = (Object.keys(OUTPUTS) as Output[]).some((o) => measurements.seats.filter((s) => s.output === o).length >= LEAST_SEATS);
  const noCuts = enough ? 'Your measurements don’t call for any EQ.' : 'Measure at least three seats with the same speakers to get EQ settings.';
  const noDelay = measurements.pairs.some((p) => !p.timing.identical) ? 'Your measurements don’t call for a delay.' : 'Compare timing on Measure to get a delay.';
  const outputs = (Object.keys(OUTPUTS) as Output[]).filter((o) => cuts.some((f) => f.output === o));
  return (
    <section className="panel" aria-labelledby="plan-settings">
      <h2 id="plan-settings">Settings to enter</h2>
      {!cuts.length && !delays.length ? (
        <p>{`${noCuts} ${noDelay} A prediction isn’t precise enough for either.`}</p>
      ) : (
        <>
          <dl className="settings-list">
            {delays.map((f) => <div key={f.id}><dt>Delay</dt><dd>{`Add ${f.delay!.ms} ms to the ${f.delay!.side} speaker`}</dd></div>)}
            {!delays.length && <div><dt>Delay</dt><dd className="plain-text">{noDelay}</dd></div>}
            {!cuts.length && <div><dt>EQ</dt><dd className="plain-text">{noCuts}</dd></div>}
            {cuts.map((f) => <div key={f.id}><dt>{`EQ, ${OUTPUTS[f.output!].toLowerCase()}`}</dt><dd>{`Cut ${Math.abs(f.eq!.gainDb).toFixed(1)} dB at ${f.eq!.hz} Hz with a Q of ${f.eq!.q}`}</dd></div>)}
          </dl>
          {cuts.length > 0 && <p className="limits">Treat the room and move speakers first, then measure again. The cuts may change.</p>}
          {outputs.map((o) => {
            const level = averageLevels(measurements.seats.filter((s) => s.output === o).map((s) => s.levelDb));
            const middle = median(level);
            const curve = (values: number[]) => GRID.map((x, i) => ({ x, y: values[i] - middle }));
            const own = cuts.filter((f) => f.output === o).map((f) => f.eq!);
            return (
              <details className="preview" key={o}>
                <summary>{outputs.length > 1 ? `Show preview, ${OUTPUTS[o].toLowerCase()}` : 'Show preview'}</summary>
                <BeforeAfter title={`Average of your seats, ${OUTPUTS[o].toLowerCase()}`} before={curve(level)} after={curve(previewCuts(level, own))} bass={false} marks={own.map((c) => ({ at: c.hz, text: `${c.hz.toFixed(0)} Hz` }))} />
              </details>
            );
          })}
        </>
      )}
    </section>
  );
}

function MeasuredDecay({ venue, analysis, measurements, simulated, onDecay }: Omit<Props, 'units'> & { simulated: boolean }) {
  /** What the prediction used before the measured time was put in. */
  const [before, setBefore] = useState<{ seconds: number | undefined } | null>(null);
  const average = averageDecay(measurements.seats, [500, 1000]);
  if (average === undefined || simulated) return null;
  const measured = Math.round(average * 10) / 10;
  const using = (analysis.decay[500] + analysis.decay[1000]) / 2;
  const [least, most] = LIMITS.knownDecay;
  if (measured < least || measured > most) return null;
  if (!before && Math.abs(measured - using) < 0.05) return null;
  return (
    <section className="panel" aria-labelledby="plan-decay">
      <h2 id="plan-decay">Measured decay time</h2>
      <p role="status">
        {before
          ? `The prediction now uses the measured ${measured.toFixed(1)} seconds.`
          : `Your measurements say sound lingers for ${measured.toFixed(1)} seconds. The prediction uses ${using.toFixed(1)}.`}
      </p>
      {/* One button that changes its job, so keyboard focus stays put. */}
      <button
        type="button"
        onClick={() => {
          setBefore(before ? null : { seconds: venue.knownDecayS });
          onDecay(before ? before.seconds : measured);
        }}
      >
        {before ? (before.seconds === undefined ? 'Go back to the estimate' : `Go back to ${before.seconds} seconds`) : 'Use the measured time'}
      </button>
    </section>
  );
}
