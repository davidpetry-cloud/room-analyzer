import { useEffect, useRef, useState } from 'react';
import type { Point } from '../acoustics/response';
import { playCurve } from './sonify';

const LISTEN_S = 5;

type Props = {
  points: Point[];
  louder: string;
  /** Keeps it silent, so it can't spoil a measurement. */
  quiet?: boolean;
  /** The level the person chose for test sounds. Without one, it plays at the app's usual quiet level. */
  levelDb?: number;
};

/** Plays a graph as a rising and falling tone. */
export function Listen({ points, louder, quiet = false, levelDb }: Props) {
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
    const cancel = playCurve(points, LISTEN_S, () => setStop(null), levelDb);
    setStop(() => cancel);
  };
  return (
    <div className="listen">
      <button type="button" disabled={quiet} onClick={listen}>{stop ? 'Stop' : 'Listen to this graph'}</button>
      <p>
        {`Plays a ${LISTEN_S}-second tone from low to high pitch on the graph. A higher tone means ${louder}. `}
        {levelDb === undefined ? 'If this computer feeds a PA, turn it down first. ' : 'It is no louder than the level you set. '}
        Press Escape to stop.
      </p>
    </div>
  );
}
