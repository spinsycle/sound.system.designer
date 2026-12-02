// 1.56: the shared solver and the as-built box fit (spec v0.35): recovery of each model's numbers from synthetic curves.
import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

const driver: P.DriverSpec = { name: '12 in', fs: 30, qes: 0.4, qms: 4, vasM3: 0.2, sd: 0.053, re: 5.6, xmax: 0.01, pe: 100 };
const LE = 0.8e-3;
const grid = Array.from({ length: 60 }, (_, k) => 10 * 40 ** (k / 59));
/** Deterministic noise in [-1, 1]. */
const noise = (i: number): number => Math.sin(12.9898 * i + 78.233) * 0.5 + Math.sin(4.1414 * i + 1.7) * 0.5;
const curve = (m: P.BoxModel, p: P.AsBuiltParams, rel: number): P.ImpedancePoint[] =>
  grid.map((f, i) => {
    const z = P.boxModelZ(m, p, f);
    return { f, re: z.re * (1 + rel * noise(2 * i)), im: z.im * (1 + rel * noise(2 * i + 1)) };
  });
const near = (got: number, want: number, rel: number, what: string): void => expect(Math.abs(got / want - 1), what).toBeLessThan(rel);

describe('levenbergMarquardt (1.56)', () => {
  it('fits a line and an exponential, and reports a covariance', () => {
    const xs = [0, 1, 2, 3, 4, 5, 6, 7];
    const res = (t: number[]): number[] => xs.map((x) => t[0]! * Math.exp(t[1]! * x) - 3 * Math.exp(0.2 * x));
    const fit = P.levenbergMarquardt(res, [1, 0.1], [1e-6, 1e-6]);
    expect(fit.theta[0]).toBeCloseTo(3, 6);
    expect(fit.theta[1]).toBeCloseTo(0.2, 6);
    expect(fit.cov).not.toBeNull();
  });
  it('a rank-deficient problem still solves (the ridge keeps the normal equations finite)', () => {
    const fit = P.levenbergMarquardt((t) => [t[0]! + t[1]! - 1, 2 * (t[0]! + t[1]!) - 2], [0, 0], [1e-6, 1e-6]);
    expect(fit.ssr).toBeLessThan(1e-12);
    expect(fit.theta[0]! + fit.theta[1]!).toBeCloseTo(1, 6);
  });
  it('solveLinear solves, and refuses a singular system', () => {
    expect(P.solveLinear([[2, 1], [1, 3]], [3, 5])!.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0.8, 1.4]);
    expect(P.solveLinear([[1, 2], [2, 4]], [1, 2])).toBeNull();
  });
});

describe('sealed box with leakage (1.56)', () => {
  it('QL very large is the lossless sealed box, and a lower QL damps the peak', () => {
    const r = P.deriveDriver(driver);
    const lossless = P.abs(P.sealedX(45, driver, r, 0.06));
    expect(Math.abs(P.abs(P.sealedLeakX(45, driver, r, 0.06, 1e12)) / lossless - 1)).toBeLessThan(1e-9);
    expect(P.abs(P.sealedLeakX(45, driver, r, 0.06, 3))).toBeLessThan(lossless);
  });
});

describe('as-built fit (1.56)', () => {
  it('sealed: recovers volume and QL from a clean curve, and within the noise from a 1 % one', () => {
    const m: P.BoxModel = { kind: 'sealed', driver, leH: LE };
    const truth: P.AsBuiltParams = { vbM3: 0.052, fHz: 0, ql: 9 };
    const start: P.AsBuiltParams = { vbM3: 0.06, fHz: 0, ql: 20 };
    const clean = P.fitBox(m, start, curve(m, truth, 0));
    near(clean.params.vbM3, truth.vbM3, 1e-4, 'Vb clean');
    near(clean.params.ql, truth.ql, 1e-3, 'QL clean');
    const noisy = P.fitBox(m, start, curve(m, truth, 0.01));
    near(noisy.params.vbM3, truth.vbM3, 0.03, 'Vb noisy');
    near(noisy.params.ql, truth.ql, 0.3, 'QL noisy');
    expect(noisy.rmsResidual).toBeLessThan(0.03);
  });
  it('ported: recovers volume, tuning and QL', () => {
    const m: P.BoxModel = { kind: 'ported', driver, leH: LE };
    const truth: P.AsBuiltParams = { vbM3: 0.11, fHz: 36, ql: 8 };
    const start: P.AsBuiltParams = { vbM3: 0.1, fHz: 40, ql: 7 };
    const clean = P.fitBox(m, start, curve(m, truth, 0));
    near(clean.params.vbM3, truth.vbM3, 1e-3, 'Vb clean');
    near(clean.params.fHz, truth.fHz, 1e-3, 'Fb clean');
    near(clean.params.ql, truth.ql, 1e-2, 'QL clean');
    const noisy = P.fitBox(m, start, curve(m, truth, 0.01));
    near(noisy.params.vbM3, truth.vbM3, 0.05, 'Vb noisy');
    near(noisy.params.fHz, truth.fHz, 0.02, 'Fb noisy');
    near(noisy.params.ql, truth.ql, 0.4, 'QL noisy');
  });
  it('passive radiator: recovers the radiator resonance and QL, and reports the box tuning', () => {
    const m: P.BoxModel = { kind: 'passive', driver, leH: LE, vbM3: 0.08, vapM3: 0.07 };
    const truth: P.AsBuiltParams = { vbM3: 0.08, fHz: 24, ql: 10 };
    const start: P.AsBuiltParams = { vbM3: 0.08, fHz: 28, ql: 7 };
    const clean = P.fitBox(m, start, curve(m, truth, 0));
    near(clean.params.fHz, truth.fHz, 1e-3, 'Fp clean');
    near(clean.params.ql, truth.ql, 1e-2, 'QL clean');
    expect(clean.fbHz).toBeCloseTo(P.prBoxTuning(truth.fHz, 0.07 / 0.08), 2);
    const noisy = P.fitBox(m, start, curve(m, truth, 0.01));
    near(noisy.params.fHz, truth.fHz, 0.03, 'Fp noisy');
  });
  it('a start 15 % off a big-radiator passive box (the case a single start lost to the edge of the QL range) still finds it', () => {
    const m: P.BoxModel = { kind: 'passive', driver, leH: LE, vbM3: 0.08, vapM3: 0.2 };
    const truth: P.AsBuiltParams = { vbM3: 0.08, fHz: 12.3, ql: 10 };
    const fit = P.fitBox(m, { vbM3: 0.08, fHz: 14.1, ql: 7 }, curve(m, truth, 0));
    near(fit.params.fHz, truth.fHz, 1e-3, 'Fp');
    near(fit.params.ql, truth.ql, 1e-2, 'QL');
  });
  it('a leaking sealed box reads a low QL, and a tight one a high one', () => {
    const m: P.BoxModel = { kind: 'sealed', driver, leH: LE };
    const leak = P.fitBox(m, { vbM3: 0.06, fHz: 0, ql: 20 }, curve(m, { vbM3: 0.06, fHz: 0, ql: 2.5 }, 0.005));
    const tight = P.fitBox(m, { vbM3: 0.06, fHz: 0, ql: 20 }, curve(m, { vbM3: 0.06, fHz: 0, ql: 40 }, 0.005));
    expect(leak.params.ql).toBeLessThan(5);
    expect(tight.params.ql).toBeGreaterThan(15);
  });
  it('a magnitude-only curve (a file with no phase) still finds the ported box', () => {
    const m: P.BoxModel = { kind: 'ported', driver, leH: LE };
    const truth: P.AsBuiltParams = { vbM3: 0.11, fHz: 36, ql: 8 };
    const mag = curve(m, truth, 0).map((p) => ({ f: p.f, re: Math.hypot(p.re, p.im), im: 0 }));
    const fit = P.fitBox(m, { vbM3: 0.1, fHz: 40, ql: 7 }, mag, true);
    near(fit.params.fHz, truth.fHz, 0.01, 'Fb');
    near(fit.params.vbM3, truth.vbM3, 0.02, 'Vb');
  });
  it('refuses too few points', () => {
    const m: P.BoxModel = { kind: 'sealed', driver, leH: LE };
    expect(() => P.fitBox(m, { vbM3: 0.06, fHz: 0, ql: 20 }, curve(m, { vbM3: 0.06, fHz: 0, ql: 9 }, 0).slice(0, 5))).toThrow();
  });
  it('the 95 % bands are positive and shrink with less noise', () => {
    const m: P.BoxModel = { kind: 'ported', driver, leH: LE };
    const truth: P.AsBuiltParams = { vbM3: 0.11, fHz: 36, ql: 8 };
    const a = P.fitBox(m, { vbM3: 0.1, fHz: 40, ql: 7 }, curve(m, truth, 0.01));
    const b = P.fitBox(m, { vbM3: 0.1, fHz: 40, ql: 7 }, curve(m, truth, 0.002));
    expect(a.bands.vb).toBeGreaterThan(b.bands.vb);
    expect(b.bands.f).toBeGreaterThan(0);
  });
});
