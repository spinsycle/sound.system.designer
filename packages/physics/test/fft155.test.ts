// 1.55: the FFT and the impulse response (spec v0.34).
import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

const h = (f: number): P.Cx => {
  const s = P.cx(0, f / 50);
  return P.div(P.div(P.mul(s, s), P.add(P.add(P.mul(s, s), P.scale(s, 1 / 0.7)), P.cx(1))), P.cx(1, f / 9000));
};
const db = (c: P.Cx): number => 20 * Math.log10(P.abs(c));

describe('fft (1.55)', () => {
  it('matches a direct DFT', () => {
    const n = 64;
    const x = Array.from({ length: n }, (_, t) => Math.sin(t * 0.7) + (t % 5) * 0.1);
    const re = Float64Array.from(x);
    const im = new Float64Array(n);
    P.fft(re, im);
    for (let k = 0; k < n; k++) {
      let dr = 0;
      let di = 0;
      for (let t = 0; t < n; t++) {
        dr += x[t]! * Math.cos((2 * Math.PI * k * t) / n);
        di -= x[t]! * Math.sin((2 * Math.PI * k * t) / n);
      }
      expect(Math.abs(re[k]! - dr)).toBeLessThan(1e-10);
      expect(Math.abs(im[k]! - di)).toBeLessThan(1e-10);
    }
  });
  it('the inverse undoes it, and a bad length is refused', () => {
    const re = Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const im = new Float64Array(8);
    P.fft(re, im);
    P.fft(re, im, true);
    expect(Array.from(re).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(() => P.fft(new Float64Array(6), new Float64Array(6))).toThrow();
  });
});

describe('impulse response (1.55)', () => {
  it('the response of its taps gives the response back within 0.2 dB from 30 Hz to 18 kHz', () => {
    const ir = P.impulseResponse(h);
    for (const f of [30, 45, 60, 100, 250, 1000, 3000, 8000, 12000, 18000]) {
      const want = P.mul(h(f), P.cx(Math.cos((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS), -Math.sin((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS)));
      const got = P.responseOfTaps(ir, f);
      expect(Math.abs(db(got) - db(want)), `${f} Hz`).toBeLessThan(0.2);
    }
  });
  it('the phase of its taps is the response times the predelay, not only the level', () => {
    const ir = P.impulseResponse(h);
    for (const f of [60, 500, 3000]) {
      const want = P.mul(h(f), P.cx(Math.cos((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS), -Math.sin((2 * Math.PI * f * P.IR_PREDELAY) / P.IR_FS)));
      const got = P.responseOfTaps(ir, f);
      expect(Math.abs(got.re - want.re), `${f} re`).toBeLessThan(0.01 * P.abs(want) + 1e-3);
      expect(Math.abs(got.im - want.im), `${f} im`).toBeLessThan(0.01 * P.abs(want) + 1e-3);
    }
  });
  it('has no DC, and a high-pass sums to about nothing', () => {
    const ir = P.impulseResponse(h);
    expect(Math.abs(ir.reduce((a, b) => a + b, 0))).toBeLessThan(0.01);
  });
  it('a pure delay of the response is the same impulse, delayed', () => {
    const a = P.impulseResponse(() => P.cx(1));
    const peak = a.indexOf(Math.max(...a));
    expect(peak).toBe(P.IR_PREDELAY);
  });
  it('is real, finite and fades to nothing at the end', () => {
    const ir = P.impulseResponse(h);
    expect(ir.every(Number.isFinite)).toBe(true);
    expect(Math.abs(ir[ir.length - 1]!)).toBeLessThan(1e-6);
  });
});
