/** Joins numbered blocks from the audio thread into one recording that starts at an exact frame. */
export function collector(length: number, firstFrame: number) {
  const samples = new Float32Array(length);
  let next = firstFrame;
  return {
    samples,
    /** Gaps before the recording starts are harmless: audio engines can stutter as they start up. */
    add(frame: number, block: Float32Array): 'more' | 'done' | 'lost' {
      const end = frame + block.length;
      if (end <= firstFrame) return 'more';
      if (frame > next) return 'lost';
      for (let i = Math.max(0, firstFrame - frame); i < block.length; i++) {
        const at = frame + i - firstFrame;
        if (at < length) samples[at] = block[i];
      }
      next = end;
      return end - firstFrame >= length ? 'done' : 'more';
    },
    share: () => Math.min(1, (next - firstFrame) / length),
  };
}
