// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Minimum phase from a magnitude (spec: "Measured splice", v0.31, app only).

/**
 * Minimum phase (radians) of a magnitude given as ln|H| on a log-spaced frequency grid, held constant beyond the grid's ends.
 * Bode's relation phi(w) = (2 w / pi) PV int_0^inf ln|H(w')| / (w'^2 - w^2) dw' (a falling magnitude lags), the singularity taken out
 * by subtracting ln|H(w)| (which integrates to zero; at the grid point the limit is L'(u) / (2 w)), the two tails in closed form,
 * the trapezoid rule on u = ln w. O(n^2): call it once per curve.
 */
export function minPhaseLogMag(freqs: readonly number[], lnMag: readonly number[]): number[] {
  const n = freqs.length;
  const w = freqs.map((f) => 2 * Math.PI * f);
  const du = Math.log(freqs[n - 1]! / freqs[0]!) / (n - 1);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const wi = w[i]!;
    const li = lnMag[i]!;
    let acc = 0;
    for (let j = 0; j < n; j++) {
      let g: number;
      if (j === i) {
        const lp = i > 0 && i < n - 1 ? (lnMag[i + 1]! - lnMag[i - 1]!) / (2 * du) : i === 0 ? (lnMag[1]! - lnMag[0]!) / du : (lnMag[n - 1]! - lnMag[n - 2]!) / du;
        g = lp / (2 * wi);
      } else g = ((lnMag[j]! - li) * w[j]!) / (w[j]! * w[j]! - wi * wi);
      acc += g * (j === 0 || j === n - 1 ? 0.5 : 1) * du;
    }
    const tailHi = wi < w[n - 1]! ? (lnMag[n - 1]! - li) * Math.log((w[n - 1]! + wi) / (w[n - 1]! - wi)) : 0;
    const tailLo = wi > w[0]! ? (lnMag[0]! - li) * Math.log((wi - w[0]!) / (wi + w[0]!)) : 0;
    out.push(((2 * wi) / Math.PI) * acc + (tailHi + tailLo) / Math.PI);
  }
  return out;
}
