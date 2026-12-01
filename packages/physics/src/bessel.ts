// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Bessel J1 and the rigid piston's directivity (spec: "Directivity", v0.28, app only).

/**
 * J1 by the trapezoid rule on (1/2 pi) int_0^2pi cos(t - x sin t) dt: the integrand is periodic, so the rule is exact to rounding once
 * the point count passes |x| by a margin (n = 2 ceil((|x| + 40) / 2)).
 */
export function j1(x: number): number {
  const n = 2 * Math.ceil((Math.abs(x) + 40) / 2);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    sum += Math.cos(t - x * Math.sin(t));
  }
  return sum / n;
}

/** Far-field directivity of a rigid circular piston in an infinite baffle: 2 J1(x) / x, x = ka sin(theta); 1 on axis. */
export function pistonD(ka: number, sinTheta: number): number {
  const x = ka * Math.abs(sinTheta);
  return x < 1e-9 ? 1 : (2 * j1(x)) / x;
}
