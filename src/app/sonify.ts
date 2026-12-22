import type { Point } from '../acoustics/response';

const LOW_PITCH_HZ = 220;
const HIGH_PITCH_HZ = 880;
const PEAK_LEVEL = 0.1;
const FADE_S = 0.05;

/** Turns a curve into a melody: louder bass becomes a higher tone. */
export function curveToTones(points: Point[], seconds: number): { t: number; pitchHz: number }[] {
  const levels = points.map((p) => p.db);
  const low = Math.min(...levels);
  const span = Math.max(...levels) - low;
  return points.map((p, i) => ({
    t: points.length > 1 ? (i * seconds) / (points.length - 1) : 0,
    pitchHz: LOW_PITCH_HZ * (HIGH_PITCH_HZ / LOW_PITCH_HZ) ** (span === 0 ? 0.5 : (p.db - low) / span),
  }));
}

/** Plays a curve quietly. Returns a function that stops it. */
export function playCurve(points: Point[], seconds: number, onEnd: () => void): () => void {
  const context = new AudioContext();
  const tone = context.createOscillator();
  const volume = context.createGain();
  volume.gain.value = 0;
  tone.connect(volume).connect(context.destination);

  const start = context.currentTime + 0.05;
  const end = start + seconds;
  for (const { t, pitchHz } of curveToTones(points, seconds)) tone.frequency.linearRampToValueAtTime(pitchHz, start + t);
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(PEAK_LEVEL, start + FADE_S);
  volume.gain.setValueAtTime(PEAK_LEVEL, end - FADE_S);
  volume.gain.linearRampToValueAtTime(0, end);
  tone.onended = () => {
    void context.close();
    onEnd();
  };
  tone.start(start);
  tone.stop(end);

  return () => {
    const now = context.currentTime;
    // Worked out rather than read, because browsers differ on what `gain.value` reports mid-fade.
    const fade = Math.min(now - start, end - now) / FADE_S;
    const level = PEAK_LEVEL * Math.min(1, Math.max(0, fade));
    volume.gain.cancelScheduledValues(now);
    volume.gain.setValueAtTime(level, now);
    volume.gain.linearRampToValueAtTime(0, now + FADE_S);
    tone.stop(now + FADE_S);
  };
}
