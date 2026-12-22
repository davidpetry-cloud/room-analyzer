import { useEffect, useMemo, useRef, useState } from 'react';
import type { Venue } from '../../acoustics/types';
import { measuredFindings, type Measurements } from '../../advice/measured';
import { canMeasure } from '../../audio/microphone';
import { LEVELS_DBFS } from '../../measure/types';
import type { Units } from '../units';
import { Findings } from './Findings';
import { LiveAnalyzer } from './LiveAnalyzer';
import { SeatGraphs } from './SeatGraphs';
import { SeatList } from './SeatList';
import { placeSeat } from './SeatPosition';
import { SetUp } from './SetUp';
import { TimingPanel } from './TimingPanel';
import { useMeasuring, type Update } from './useMeasuring';

type Props = { venue: Venue; units: Units; measurements: Measurements; onChange: Update; onSample: (sample: Measurements) => void };

export function MeasureView({ venue, units, measurements, onChange, onSample }: Props) {
  const [able] = useState(canMeasure);
  const m = useMeasuring(venue, onChange, onSample);
  const { findings, notes } = useMemo(() => measuredFindings(measurements, venue, units), [measurements, venue, units]);
  const heading = useRef<HTMLHeadingElement>(null);
  const stop = useRef<HTMLButtonElement>(null);

  /** Focus goes to Stop while sound plays, then back to the button that started it. */
  const opener = useRef<HTMLElement | null>(null);
  const isRunning = m.running !== null;
  useEffect(() => {
    if (!isRunning) return;
    stop.current?.focus();
    return () => {
      if (document.activeElement !== document.body) return;
      (opener.current?.isConnected ? opener.current : heading.current)?.focus();
    };
  }, [isRunning]);

  const remove = (list: 'seats' | 'pairs') => (id: string) => onChange((old) => ({ ...old, [list]: old[list].filter((i) => i.id !== id) }));
  const { message, running } = m;

  return (
    <main className="measure" onClickCapture={(e) => { if (!isRunning) opener.current = (e.target as HTMLElement).closest('button'); }}>
      <section className="setup" aria-labelledby="measure-title">
        <h2 id="measure-title" ref={heading} tabIndex={-1}>Set up</h2>
        {able ? (
          <SetUp m={m} />
        ) : (
          <p>Measuring needs a laptop or desktop with a microphone and speakers. You can still read saved results here, and use Predict on this device.</p>
        )}
        <div className="set-up-part sample">
          <h3>No microphone handy?</h3>
          <p>See what results look like with a simulated room.</p>
          <button type="button" disabled={isRunning} onClick={() => void m.loadSample()}>Load sample measurements</button>
        </div>
      </section>
      <section className="panel" aria-labelledby="seats-title">
        <SeatList seats={measurements.seats} m={m} room={venue.room} units={units} canMeasure={able} onRemove={remove('seats')} onPlace={(id, place) => onChange((old) => placeSeat(old, id, place))} />
      </section>
      <section className="panel" aria-labelledby="timing-title">
        <TimingPanel pairs={measurements.pairs} m={m} canMeasure={able} onRemove={remove('pairs')} />
      </section>
      <section className="panel" aria-labelledby="findings-title">
        <Findings findings={findings} notes={notes} empty={!measurements.seats.length && !measurements.pairs.length} />
        <p className="next"><a href="#fix">Next: see your plan</a></p>
      </section>
      {measurements.seats.length > 0 && (
        <section className="panel" aria-labelledby="graphs-title">
          <h2 id="graphs-title">Graphs</h2>
          <SeatGraphs seats={measurements.seats} findings={findings} quiet={isRunning || m.checking} levelDb={LEVELS_DBFS[m.level]} />
        </section>
      )}
      {able && (
        <section className="panel" aria-labelledby="live-title">
          <LiveAnalyzer mic={m.mic} busy={isRunning || m.checking} />
        </section>
      )}

      <div className={running || message ? 'dock open' : 'dock'}>
        {running && (
          <>
            <div className="dock-text">
              <p>{running.working && !running.what.startsWith('Preparing') ? 'Working out the result' : running.what}</p>
              <progress aria-label={running.what} max={1} value={running.working ? undefined : running.share} />
            </div>
            <button ref={stop} type="button" className="stop" onClick={m.stop}>Stop</button>
          </>
        )}
        <p role="status">{message?.kind === 'info' ? message.text : ''}</p>
        {message?.kind === 'error' && <p role="alert">{message.text}</p>}
        {message && <button type="button" className="quiet" onClick={() => { heading.current?.focus({ preventScroll: true }); m.clearMessage(); }}>Dismiss</button>}
      </div>
    </main>
  );
}
