type Twiddles = { size: number; cos: Float64Array; sin: Float64Array };
let cached: Twiddles = { size: 0, cos: new Float64Array(0), sin: new Float64Array(0) };

/** Each stage's factors sit together, starting at that stage's half-length, which keeps large transforms fast. */
function twiddles(size: number): Twiddles {
  if (cached.size === size) return cached;
  const cos = new Float64Array(size);
  const sin = new Float64Array(size);
  for (let half = 1; half < size; half *= 2) {
    for (let k = 0; k < half; k++) {
      cos[half + k] = Math.cos((Math.PI * k) / half);
      sin[half + k] = Math.sin((Math.PI * k) / half);
    }
  }
  cached = { size, cos, sin };
  return cached;
}

/** Fourier transform in place. The length must be a power of 2. The inverse divides by the length. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n !== im.length || n < 1 || (n & (n - 1)) !== 0) throw new Error(`fft needs a power of 2, not ${n}`);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i];
      re[i] = re[j];
      re[j] = r;
      const m = im[i];
      im[i] = im[j];
      im[j] = m;
    }
  }
  const { cos, sin } = twiddles(n);
  const sign = inverse ? 1 : -1;
  for (let half = 1; half < n; half *= 2) {
    for (let start = 0; start < n; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const wr = cos[half + k];
        const wi = sign * sin[half + k];
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

export const powerOfTwo = (atLeast: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, atLeast)));

/**
 * Combines two real signals bin by bin in the frequency domain and returns the real result.
 * Both share one transform, which halves the work. `combine` gets each bin and writes to `out`.
 */
export function combineSpectra(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  size: number,
  combine: (ar: number, ai: number, br: number, bi: number, bin: number, out: [number, number]) => void,
): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  re.set(a);
  im.set(b);
  fft(re, im);
  const out: [number, number] = [0, 0];
  for (let k = 0; k <= size / 2; k++) {
    const m = (size - k) % size;
    const ar = (re[k] + re[m]) / 2;
    const ai = (im[k] - im[m]) / 2;
    const br = (im[k] + im[m]) / 2;
    const bi = (re[m] - re[k]) / 2;
    combine(ar, ai, br, bi, k, out);
    re[k] = out[0];
    im[k] = out[1];
    re[m] = out[0];
    im[m] = -out[1];
  }
  im[0] = 0;
  im[size / 2] = 0;
  fft(re, im, true);
  return re;
}

/** Every combination of two sounds, as when a sound plays in a room. Long sounds are handled in blocks, which is much faster. */
export function convolve(sound: Float64Array | Float32Array, response: Float64Array): Float64Array {
  const size = powerOfTwo(2 * Math.min(sound.length, response.length) + response.length);
  const block = size - response.length;
  const result = new Float64Array(sound.length + response.length);
  for (let from = 0; from < sound.length; from += block) {
    const part = combineSpectra(sound.subarray(from, from + block), response, size, (ar, ai, br, bi, _, out) => {
      out[0] = ar * br - ai * bi;
      out[1] = ar * bi + ai * br;
    });
    for (let i = 0; i < size && from + i < result.length; i++) result[from + i] += part[i];
  }
  return result;
}
