import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Venue } from '../acoustics/types';
import { lowResponse } from '../acoustics/response';
import { analyze, audienceCenter, bassSource, fitToRoom, followProblem, type Problem } from '../advice/problems';
import { demoVenue } from '../data/demoVenue';
import { NO_MEASUREMENTS } from '../advice/measured';
import { emptyVenue } from '../data/emptyVenue';
import { FixPanel } from './FixPanel';
import { MeasureView } from './measure/MeasureView';
import { ProblemList } from './ProblemList';
import { ResponseGraph } from './ResponseGraph';
import { RoomForm } from './RoomForm';
import { RoomView } from './RoomView';
import { autosave, exportProject, importProject, loadAutosave, type Project } from './storage';
import { defaultUnits, type Units } from './units';

type View = 'predict' | 'measure';
const viewFromLink = (): View => (location.hash === '#measure' ? 'measure' : 'predict');
const focusView = () => document.querySelector<HTMLElement>('main h2')?.focus();

type Notice = { kind: 'info' | 'error'; text: string; undo?: Project; undoLabel?: string };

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

  /** Swaps in a whole room and always keeps the way back to the one it replaces. */
  const replace = (next: Project, text: string, undo = project, undoLabel?: string) => {
    setProject(next);
    setRevision((r) => r + 1);
    setNotice({ kind: 'info', text, undo, ...(undoLabel ? { undoLabel } : {}) });
  };

  const [view, setView] = useState(viewFromLink);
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
      <header className="top">
        <h1>Room Analyzer</h1>
        <nav className="steps" aria-label="Steps">
          {([['predict', 'Predict'], ['measure', 'Measure']] as const).map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="actions">
          <button type="button" onClick={() => replace({ venue: emptyVenue, measurements: NO_MEASUREMENTS }, 'Started a new room.')}>New room</button>
          <button type="button" onClick={() => replace({ venue: demoVenue, measurements: NO_MEASUREMENTS }, 'Loaded the sample room.')}>Load sample room</button>
          <label className="button file">
            Open project
            <input ref={fileInput} type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && void open(e.target.files[0])} />
          </label>
          <button type="button" onClick={() => download(project)}>Export project</button>
        </div>
        <fieldset className="units">
          <legend className="sr-only">Units</legend>
          {([['ft', 'Feet'], ['m', 'Meters']] as const).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="units" value={value} checked={units === value} onChange={() => setUnits(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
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
      {!canSave && <p className="notice error">Autosave is off in this browser. Export your project to keep it.</p>}

      {view === 'measure' ? (
        <MeasureView
          key={revision}
          venue={venue}
          units={units}
          measurements={project.measurements}
          onChange={(change) => setProject((p) => ({ ...p, measurements: change(p.measurements) }))}
          onSample={(measurements) => {
            const own = [...project.measurements.seats, ...project.measurements.pairs].some((m) => m.source === 'measured');
            const [back, label] = own ? [project, 'Go back to your measurements'] : [{ venue, measurements: NO_MEASUREMENTS }, 'Remove sample measurements'];
            flushSync(() => replace({ venue, measurements }, 'Loaded sample measurements.', back, label));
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
          <RoomView venue={venue} problem={selected} units={units} onMove={setVenue} />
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
        </section>
      </main>
      )}
      <p className="sr-only" aria-live="polite" data-testid="live">{announcement}</p>
    </>
  );
}
