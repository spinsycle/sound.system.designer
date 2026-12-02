// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Levenberg-Marquardt least squares, shared by the Driver Probe fitter (probefit.ts) and the as-built box fit (asbuilt.ts).
// Central-difference Jacobian, damping on the normal equations' diagonal, covariance s^2 (J^T J)^-1.

/** Solves A x = b (Gauss, partial pivot); returns null if singular. A is n x n, row-major copies. */
export function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    if (Math.abs(M[piv]![c]!) < 1e-300) return null;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    for (let r = c + 1; r < n; r++) {
      const k = M[r]![c]! / M[c]![c]!;
      for (let j = c; j <= n; j++) M[r]![j]! -= k * M[c]![j]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r]![n]!;
    for (let j = r + 1; j < n; j++) s -= M[r]![j]! * x[j]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

export interface LmResult {
  theta: number[];
  /** Residuals at the solution. */
  residuals: number[];
  ssr: number;
  /** s^2 (J^T J)^-1, or null when the problem is degenerate (a parameter the data cannot tell). */
  cov: number[][] | null;
  iterations: number;
}

/** The Jacobian by central differences: cols[k][i] = d residual_i / d theta_k, step `steps[k]`. */
function jacobian(residuals: (t: number[]) => number[], t: number[], steps: readonly number[]): number[][] {
  return t.map((_, k) => {
    const h = steps[k]!;
    const a = [...t];
    const b = [...t];
    a[k]! += h;
    b[k]! -= h;
    const ra = residuals(a);
    const rb = residuals(b);
    return ra.map((v, i) => (v - rb[i]!) / (2 * h));
  });
}

function normalEq(J: number[][]): number[][] {
  const n = J.length;
  const A: number[][] = [];
  for (let i = 0; i < n; i++) {
    A.push([]);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let m = 0; m < J[i]!.length; m++) s += J[i]![m]! * J[j]![m]!;
      A[i]!.push(s);
    }
  }
  return A;
}

/** Fits theta to make `residuals(theta)` small, from `theta0`; `steps` is the difference step of each parameter. */
export function levenbergMarquardt(residuals: (t: number[]) => number[], theta0: readonly number[], steps: readonly number[], maxIter = 200): LmResult {
  let t = [...theta0];
  let r = residuals(t);
  let ssr = r.reduce((s, v) => s + v * v, 0);
  let lambda = 1e-3;
  let it = 0;
  for (; it < maxIter; it++) {
    const J = jacobian(residuals, t, steps);
    const A = normalEq(J);
    const g = J.map((col) => col.reduce((s, v, i) => s + v * r[i]!, 0));
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const Ad = A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
      const dx = solveLinear(Ad, g.map((v) => -v));
      if (dx) {
        const tn = t.map((v, i) => v + dx[i]!);
        const rn = residuals(tn);
        const sn = rn.reduce((s, v) => s + v * v, 0);
        if (Number.isFinite(sn) && sn < ssr) {
          const rel = (ssr - sn) / ssr;
          t = tn;
          r = rn;
          ssr = sn;
          lambda = Math.max(lambda / 5, 1e-9);
          improved = true;
          if (rel < 1e-10) it = 1e9;
          break;
        }
      }
      lambda *= 5;
    }
    if (!improved || it >= 1e9) break;
  }
  const J = jacobian(residuals, t, steps);
  const A = normalEq(J);
  const n = t.length;
  const s2 = ssr / Math.max(1, r.length - n);
  const cov: number[][] = [];
  let degenerate = false;
  for (let k = 0; k < n; k++) {
    const e = new Array<number>(n).fill(0);
    e[k] = 1;
    const col = solveLinear(A.map((row, i) => row.map((v, j) => (i === j ? v + 1e-12 : v))), e);
    if (!col) {
      degenerate = true;
      break;
    }
    cov.push(col.map((v) => v * s2));
  }
  return { theta: t, residuals: r, ssr, cov: degenerate ? null : cov, iterations: it >= 1e9 ? maxIter : it };
}
