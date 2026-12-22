import { useEffect, useRef, useState } from 'react';
import type { Point } from '../acoustics/response';
import { playCurve } from './sonify';

const LISTEN_S = 5;

/** Plays a graph as a rising and falling tone. `quiet` keeps it silent, so it can't spoil a measurement. */
export function Listen({ points, louder, quiet = false }: { points: Point[]; louder: string; quiet?: boolean }) {
  const [stop, setStop] = useState<(() => void) | null>(null);
  const stopRef = useRef(stop);
  stopRef.current = stop;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && stopRef.current?.();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stopRef.current?.();
    };
  }, []);
  useEffect(() => {
    if (quiet) stopRef.current?.();
  }, [quiet]);

  const listen = () => {
    if (stop) return stop();
    const cancel = playCurve(points, LISTEN_S, () => setStop(null));
    setStop(() => cancel);
  };
  return (
    <div className="listen">
      <button type="button" disabled={quiet} onClick={listen}>{stop ? 'Stop' : 'Listen to this graph'}</button>
      <p>Plays a quiet {LISTEN_S}-second tone from low to high pitch on the graph. A higher tone means {louder}. Press Escape to stop.</p>
    </div>
  );
}
