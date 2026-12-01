// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A measured curve kept with a design, a driver or the crossover page: frequency, impedance in ohm or level in dB, optional phase in
// degrees (unwrapped). Shared by the Crossover model and the driver database (1.53), so neither depends on the other.
import * as P from '@soundsystemdesigner/physics';

/** Most points kept of an imported curve: more are thinned to this many, log-spaced. */
export const MAX_STORED_POINTS = 500;

export interface Curve {
  name: string;
  freqHz: number[];
  mag: number[];
  phaseDeg: number[] | null;
}

const obj = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** A stored curve made valid, or null: at least MIN_CURVE_POINTS ascending frequencies in range, finite magnitudes, an optional phase of the same length. */
export function sanitizeCurve(input: unknown): Curve | null {
  const c = obj(input);
  const f = c.freqHz;
  const m = c.mag;
  if (!Array.isArray(f) || !Array.isArray(m) || f.length !== m.length || f.length < P.MIN_CURVE_POINTS || f.length > MAX_STORED_POINTS) return null;
  if (!f.every((x, i) => typeof x === 'number' && Number.isFinite(x) && x >= P.MIN_CURVE_HZ && x <= P.MAX_CURVE_HZ && (i === 0 || x > (f[i - 1] as number)))) return null;
  if (!m.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= P.MAX_ZMA_OHM)) return null;
  const ph = Array.isArray(c.phaseDeg) && c.phaseDeg.length === f.length && c.phaseDeg.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e5) ? (c.phaseDeg as number[]) : null;
  return { name: typeof c.name === 'string' ? c.name.slice(0, 60) : 'curve', freqHz: f as number[], mag: m as number[], phaseDeg: ph };
}

/** A parsed measurement as a stored curve, thinned to MAX_STORED_POINTS log-spaced points when it has more. */
export function storeCurve(name: string, c: P.MeasuredCurve): Curve {
  const n = c.freqHz.length;
  if (n <= MAX_STORED_POINTS) return { name: name.slice(0, 60), freqHz: c.freqHz.slice(), mag: c.mag.slice(), phaseDeg: c.phaseDeg ? c.phaseDeg.slice() : null };
  const keep: number[] = [];
  for (let k = 0; k < MAX_STORED_POINTS; ++k) {
    const target = c.freqHz[0]! * (c.freqHz[n - 1]! / c.freqHz[0]!) ** (k / (MAX_STORED_POINTS - 1));
    let best = 0;
    for (let j = 0; j < n; ++j) if (Math.abs(Math.log(c.freqHz[j]! / target)) < Math.abs(Math.log(c.freqHz[best]! / target))) best = j;
    if (keep[keep.length - 1] !== best) keep.push(best);
  }
  return { name: name.slice(0, 60), freqHz: keep.map((j) => c.freqHz[j]!), mag: keep.map((j) => c.mag[j]!), phaseDeg: c.phaseDeg ? keep.map((j) => c.phaseDeg![j]!) : null };
}

export const asMeasured = (c: Curve, kind: P.CurveKind): P.MeasuredCurve => ({ kind, freqHz: c.freqHz, mag: c.mag, phaseDeg: c.phaseDeg });

const SNAPSHOT_KEYS = new Set(['libDriver', 'wooferDriver', 'tweeterDriver']);
/**
 * True when anything inside carries a driver snapshot with a measured response or impedance (1.53): a design's `libDriver` or a car front's
 * woofer and tweeter driver. The files that hold such a thing are written at the newer file version, so an older app, which would drop the
 * curves, refuses them; every other file stays at the version before. (The crossover page's own curves date from 1.10 and do not count.)
 */
export function hasMeasuredSnapshot(x: unknown, depth = 0): boolean {
  if (depth > 12 || x === null || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some((v) => hasMeasuredSnapshot(v, depth + 1));
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (SNAPSHOT_KEYS.has(k) && v && typeof v === 'object' && Boolean((v as Record<string, unknown>).frd || (v as Record<string, unknown>).zma)) return true;
    if (hasMeasuredSnapshot(v, depth + 1)) return true;
  }
  return false;
}

/** A stored response curve's phase at f, radians (unwrapped, interpolated against log frequency, the end values held); null when it has none. */
export const curvePhaseRad = (c: Curve, f: number): number | null => (c.phaseDeg ? (P.interpLog(c.freqHz, c.phaseDeg, f) * Math.PI) / 180 : null);

/** A stored response curve's level at f, dB (interpolated against log frequency, the end values held). */
export const curveDb = (c: Curve, f: number): number => P.dB(P.abs(P.curveValue(asMeasured(c, 'frd'), f)));
