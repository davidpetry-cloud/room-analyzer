import { combineSpectra, powerOfTwo } from './fft';
import { refinePeak } from './impulse';
import type { Timeline } from './signals';
import { MARKER, type Recording } from './types';

/** Two ordinary clocks stay within this. One lost or repeated block of sound is more, even in the longest recording. */
const MOST_DRIFT_PPM = 150;
/** Long enough for the marker to get through the computer. The sweep can't be heard this soon. */
const LISTEN_S = MARKER.seconds + 1;

/**
 * False when the sound jumped between the markers on either side of a seat's sweep.
 * The room changes both markers the same way, so the two recordings are compared with each other.
 */
export function steady({ samples, sampleRate }: Recording, { marks }: Timeline): boolean {
  const length = Math.round(LISTEN_S * sampleRate);
  const [before, after] = [marks.before, marks.after].map((from) => samples.subarray(from, from + length));
  const size = powerOfTwo(2 * length);
  const lowest = (MARKER.fromHz * size) / sampleRate;
  const highest = (MARKER.toHz * size) / sampleRate;
  const match = combineSpectra(after, before, size, (ar, ai, br, bi, bin, out) => {
    const wanted = bin >= lowest && bin <= highest;
    out[0] = wanted ? ar * br + ai * bi : 0;
    out[1] = wanted ? ai * br - ar * bi : 0;
  });
  let best = 0;
  for (let i = 0; i < match.length; i++) if (match[i] > match[best]) best = i;
  const at = refinePeak(match, best);
  const shift = at > size / 2 ? at - size : at;
  return Math.abs(shift) <= (marks.after - marks.before) * MOST_DRIFT_PPM * 1e-6;
}
