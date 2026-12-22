import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Venue } from '../acoustics/types';
import { lowResponse } from '../acoustics/response';
import { analyze, audienceCenter, bassSource, fitToRoom, followProblem, type Problem } from '../advice/problems';
import { demoVenue } from '../data/demoVenue';
import { NO_MEASUREMENTS, type Measurements } from '../advice/measured';
import { emptyVenue } from '../data/emptyVenue';
import { FixPanel } from './FixPanel';
import { HelpView } from './HelpView';
import { MathView } from './MathView';
import { MeasureView } from './measure/MeasureView';
import { MAX_SEATS } from './limits';
import { placeSeat } from './measure/SeatPosition';
import { Menu } from './Menu';
import { PlanView } from './plan/PlanView';
import { ProblemList } from './ProblemList';
import { ResponseGraph } from './ResponseGraph';
import { RoomForm } from './RoomForm';
import { RoomView } from './RoomView';
import { autosave, exportProject, importProject, loadAutosave, type Project } from './storage';
import { applyTheme, loadTheme, THEMES } from './theme';
import { defaultUnits, type Units } from './units';

const VIEWS = [['predict', 'Predict'], ['measure', 'Measure'], ['fix', 'Fix'], ['help', 'How to use']] as const;
/** Reference pages are linked at the bottom, so the top stays about the work itself. */
const REFERENCE = [['math', 'The math']] as const;
const PAGES = [...VIEWS, ...REFERENCE] as const;
type View = (typeof PAGES)[number][0];
const viewFromLink = (): View => PAGES.find(([id]) => location.hash === `#${id}`)?.[0] ?? 'predict';
const focusView = () => document.querySelector<HTMLElement>('main h2')?.focus();

const UNITS = [['ft', 'Feet'], ['m', 'Meters']] as const;

type ChoiceProps<T extends string> = { name: string; options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void };

function Choice<T extends string>({ name, options, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="choice">
      <legend>{name}</legend>
      <div>
        {options.map(([id, label]) => (
          <label key={id}>
            <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Notice = { kind: 'info' | 'error'; text: string; undo?: Project; undoLabel?: string };

const results = (m: Measurements) => [...m.seats, ...m.pairs];
const isSample = (m: Measurements) => results(m).some((r) => r.source === 'simulated');

const roomName = (venue: Venue) => venue.name.trim() || 'the previous room';

function download(project: Project) {
  const { venue } = project;
  const url = URL.createObjectURL(new Blob([exportProject(project)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${venue.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'room'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [saved] = useState(loadAutosave);
  const [project, setProject] = useState<Project>(saved.project ?? { venue: demoVenue, measurements: NO_MEASUREMENTS });
  const { venue } = project;
  const setVenue = (next: Venue) => setProject((p) => ({ ...p, venue: next }));
  const [units, setUnits] = useState<Units>(saved.units ?? defaultUnits(navigator.language));
  const [canSave, setCanSave] = useState(() => autosave(project, units));
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Changes whenever a whole project is swapped in, so half-typed fields are dropped. */
  const [revision, setRevision] = useState(0);

  const settled = useDeferredValue(venue);
  const analysis = useMemo(() => analyze(settled), [settled]);
  const response = useMemo(() => {
    const inside = fitToRoom(settled).venue;
    const source = bassSource(inside);
    if (!source) return null;
    const maxHz = Math.min(Math.max(analysis.schroederHz, 60), 300);
    return lowResponse(inside.room, analysis.c, analysis.decay[125], source.pos, audienceCenter(inside), maxHz);
  }, [settled, analysis]);
  const count = analysis.problems.length;
  const countText = count === 1 ? '1 likely problem' : `${count} likely problems`;

  const [chosen, setChosen] = useState<Problem>();
  const selected = (chosen && followProblem(chosen, analysis.problems)) ?? analysis.problems[0];
  const fixHeading = useRef<HTMLHeadingElement>(null);
  const select = (id: string) => {
    flushSync(() => setChosen(analysis.problems.find((p) => p.id === id)));
    fixHeading.current?.focus();
  };

  /** Screen readers hear the new count once typing pauses. */
  const [announcement, setAnnouncement] = useState('');
  const announced = useRef(countText);
  useEffect(() => {
    if (announced.current === countText) return;
    const timer = setTimeout(() => {
      announced.current = countText;
      setAnnouncement(countText);
    }, 700);
    return () => clearTimeout(timer);
  }, [countText]);

  useEffect(() => {
    const timer = setTimeout(() => setCanSave(autosave(project, units)), 500);
    return () => clearTimeout(timer);
  }, [project, units]);

  /** The person's own results while the sample is showing. Null when it isn't. */
  const underSample = useRef<Measurements | null>(null);
  const change = (edit: (m: Measurements) => Measurements) => {
    const own = underSample.current;
    setProject((p) => {
      const next = edit(p.measurements);
      if (!own || isSample(next) || !results(next).length) return { ...p, measurements: next };
      // The first real result replaces the sample, so it joins the results the sample was covering.
      const joined = edit(own);
      const fits = joined.seats.length <= MAX_SEATS && joined.pairs.length <= MAX_SEATS;
      return { ...p, measurements: fits ? joined : next };
    });
  };
  /** Once the person's own results are back, the way back to them would only undo newer work. */
  useEffect(() => {
    const own = underSample.current;
    if (!own || isSample(project.measurements)) return;
    const here = new Set(results(project.measurements).map((r) => r.id));
    if (!results(own).every((r) => here.has(r.id))) return;
    underSample.current = null;
    setNotice((n) => (n?.undoLabel ? null : n));
  }, [project.measurements]);

  /** Swaps in a whole room and always keeps the way back to the one it replaces. */
  const replace = (next: Project, text: string, undo = project, undoLabel?: string) => {
    underSample.current = null;
    setProject(next);
    setRevision((r) => r + 1);
    setNotice({ kind: 'info', text, undo, ...(undoLabel ? { undoLabel } : {}) });
  };

  const [theme, setTheme] = useState(loadTheme);
  useLayoutEffect(() => applyTheme(loadTheme()), []);

  const [view, setView] = useState(viewFromLink);
  useEffect(() => {
    document.title = `${PAGES.find(([id]) => id === view)![1]} | Room Analyzer`;
  }, [view]);
  useEffect(() => {
    const follow = () => setView(viewFromLink());
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    window.scrollTo(0, 0);
    focusView();
  }, [view]);

  const fileInput = useRef<HTMLInputElement>(null);
  const open = async (file: File) => {
    const result = importProject(await file.text().catch(() => ''));
    if (result.ok) replace(result.project, `Opened ${result.project.venue.name || 'project'}.`);
    else setNotice((n) => ({ ...n, kind: 'error', text: `${file.name} can’t be opened. ${result.reason}` }));
    fileInput.current!.value = '';
  };

  return (
    <>
      <button type="button" className="skip" onClick={focusView}>Skip to main content</button>
      <header className="top">
        <h1>Room Analyzer</h1>
        <nav className="steps" aria-label="Pages">
          {VIEWS.map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="menus">
          <Menu name="Project">
            {(done) => (
              <>
                <button type="button" onClick={() => { replace({ venue: emptyVenue, measurements: NO_MEASUREMENTS }, 'Started a new room.'); done(); }}>New room</button>
                <button type="button" onClick={() => { replace({ venue: demoVenue, measurements: NO_MEASUREMENTS }, 'Loaded the sample room.'); done(); }}>Load sample room</button>
                <label className="button file">
                  Open project
                  <input ref={fileInput} type="file" accept=".json,application/json" onChange={(e) => { if (e.target.files?.[0]) { void open(e.target.files[0]); done(); } }} />
                </label>
                <button type="button" onClick={() => { download(project); done(); }}>Export project</button>
              </>
            )}
          </Menu>
          <Menu name="Settings">
            {() => (
              <>
                <Choice name="Theme" options={THEMES} value={theme} onChange={(next) => { applyTheme(next); setTheme(next); }} />
                <Choice name="Units" options={UNITS} value={units} onChange={setUnits} />
              </>
            )}
          </Menu>
        </div>
      </header>

      {notice && (
        <div className={`notice ${notice.kind}`}>
          <p role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>
          {notice.undo && (
            <button type="button" onClick={() => replace(notice.undo!, `Went back to ${roomName(notice.undo!.venue)}.`)}>
              {notice.undoLabel ?? `Go back to ${roomName(notice.undo.venue)}`}
            </button>
          )}
          <button type="button" className="quiet" onClick={() => { focusView(); setNotice(null); }}>Dismiss</button>
        </div>
      )}
      <div aria-live="assertive">
        {!canSave && <p className="notice error">Your latest changes aren’t saved in this browser. Export your project to keep them.</p>}
      </div>

      {view === 'help' ? <HelpView /> : view === 'math' ? <MathView venue={settled} units={units} /> : view === 'fix' ? (
        <PlanView
          key={revision}
          venue={settled}
          analysis={analysis}
          measurements={project.measurements}
          units={units}
          onDecay={(seconds) => {
            const { knownDecayS: _, ...rest } = venue;
            setVenue(seconds === undefined ? rest : { ...rest, knownDecayS: seconds });
          }}
        />
      ) : view === 'measure' ? (
        <MeasureView
          key={revision}
          venue={venue}
          units={units}
          measurements={project.measurements}
          onChange={change}
          onSample={(measurements) => {
            // Loading the sample twice must not lose what the first one covered.
            const covered = underSample.current ?? project.measurements;
            const own = results(covered).some((r) => r.source === 'measured');
            const [back, label] = own ? [{ venue, measurements: covered }, 'Go back to your measurements'] : [{ venue, measurements: NO_MEASUREMENTS }, 'Remove sample measurements'];
            flushSync(() => replace({ venue, measurements }, 'Loaded sample measurements.', back, label));
            underSample.current = own ? covered : NO_MEASUREMENTS;
            focusView();
          }}
        />
      ) : (
      <main>
        <section className="setup" aria-labelledby="setup-title">
          <h2 id="setup-title" tabIndex={-1}>Your venue</h2>
          <RoomForm key={revision} venue={venue} units={units} onChange={setVenue} />
        </section>
        <section className="drawing" aria-labelledby="drawing-title">
          <h2 id="drawing-title">Room plan</h2>
          <RoomView venue={venue} problem={selected} units={units} onMove={setVenue} seats={project.measurements.seats} onMoveSeat={(id, place) => change((m) => placeSeat(m, id, place))} />
        </section>
        <section className="problems" aria-labelledby="problems-title">
          <h2 id="problems-title">{countText}</h2>
          <ProblemList analysis={analysis} selectedId={selected?.id} onSelect={select} />
        </section>
        {selected && (
          <section className="fix-panel" aria-labelledby="fix-title">
            <FixPanel problem={selected} venue={settled} analysis={analysis} units={units} headingRef={fixHeading} />
          </section>
        )}
        <section className="response" aria-labelledby="response-title">
          <h2 id="response-title">Predicted bass in the audience</h2>
          <ResponseGraph points={response} problems={analysis.problems} selectedId={selected?.id} />
          <p className="next"><a href="#measure">Next: measure the real room</a></p>
        </section>
      </main>
      )}
      <footer className="credit">
        <p>Created by David Petry</p>
        {REFERENCE.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>{label}</a>)}
      </footer>
      <p className="sr-only" aria-live="polite" data-testid="live">{announcement}</p>
    </>
  );
}
