// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Radix-2 FFT and the impulse response of a complex response (spec "Impulse response (app only, v0.34)").
import { type Cx, cx } from './complex';

export const IR_FS = 48000;
export const IR_N = 32768;
/** The band limit rings a little before t = 0: the response is delayed by this many samples to keep that inside the window. */
export const IR_PREDELAY = 128;

/** In-place radix-2 FFT of re/im (length a power of two). The inverse is divided by n. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n < 2 || (n & (n - 1)) !== 0 || im.length !== n) throw new Error('fft: length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const stepRe = Math.cos((2 * Math.PI) / size);
    const stepIm = sign * Math.sin((2 * Math.PI) / size);
    for (let start = 0; start < n; start += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const vr = re[b]! * wr - im[b]! * wi;
        const vi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - vr;
        im[b] = im[a]! - vi;
        re[a] = re[a]! + vr;
        im[a] = im[a]! + vi;
        const t = wr * stepRe - wi * stepIm;
        wi = wr * stepIm + wi * stepRe;
        wr = t;
      }
    }
  }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
}

/** Impulse response taps (fs 48 kHz, n taps, predelayed, tail-windowed) of a complex response h(f). */
export function impulseResponse(h: (f: number) => Cx, fs = IR_FS, n = IR_N): Float64Array {
  const half = n / 2;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const h10 = h(10);
  const h20k = h(20000);
  for (let k = 0; k <= half; k++) {
    const f = (k * fs) / n;
    let v: Cx;
    if (f >= 20000) {
      const w = 0.5 * (1 + Math.cos((Math.PI * (f - 20000)) / (fs / 2 - 20000)));
      v = cx(h20k.re * w, h20k.im * w);
    } else if (f >= 10) v = h(f);
    else {
      const w = 0.5 * (1 - Math.cos((Math.PI * f) / 10));
      v = cx(h10.re * w, h10.im * w);
    }
    re[k] = v.re;
    im[k] = v.im;
  }
  im[0] = 0;
  im[half] = 0;
  for (let k = 1; k < half; k++) {
    re[n - k] = re[k]!;
    im[n - k] = -im[k]!;
  }
  fft(re, im, true);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = i > half ? 0.5 * (1 + Math.cos((Math.PI * (i - half)) / (n - half))) : 1;
    out[i] = re[(i - IR_PREDELAY + n) % n]! * w;
  }
  return out;
}

/** The response of taps at f (complex, including the predelay), by direct summation. */
export function responseOfTaps(taps: ArrayLike<number>, f: number, fs = IR_FS): Cx {
  let r = 0;
  let i = 0;
  const w = (2 * Math.PI * f) / fs;
  for (let t = 0; t < taps.length; t++) {
    r += taps[t]! * Math.cos(w * t);
    i -= taps[t]! * Math.sin(w * t);
  }
  return cx(r, i);
}
