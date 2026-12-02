// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// As-built box fit (spec "Box fit (app only, v0.35)"): the finished box's own numbers from a measured impedance, the driver held.
import { type Cx } from './complex';
import { type DriverSpec, deriveDriver } from './drivers';
import { impedanceFromDisplacement } from './impedance';
import { levenbergMarquardt } from './lm';
import { passiveX, prBoxTuning } from './passive';
import { type ImpedancePoint } from './probefit';
import { sealedLeakX } from './sealed';
import { ventedX } from './ported';
import { clamp } from './constants';

export type BoxFitKind = 'sealed' | 'ported' | 'passive';
/** The fit uses the impedance from here up to 400 Hz (or the file's top). */
export const FIT_BAND_HZ = { lo: 10, hi: 400 } as const;
export const FIT_QL = { min: 1, max: 1000 } as const;
export const MIN_FIT_POINTS = 12;
/** The fit keeps the box volume and tuning inside these, so a curve that is not a box cannot send them to nonsense. */
export const FIT_VB_M3 = { min: 0.0005, max: 5 } as const;
export const FIT_HZ = { min: 1, max: 1000 } as const;

/** What the fit holds: the driver (and the inductance in series with it) and, for a passive radiator, the box and radiator air volumes. */
export interface BoxModel {
  kind: BoxFitKind;
  driver: DriverSpec;
  /** Voice-coil inductance in series, H. */
  leH: number;
  /** Passive radiator only: the box volume and the radiator's air volume, m^3. */
  vbM3?: number;
  vapM3?: number;
}
/** What the fit finds: the box volume (sealed, ported), the tuning (ported: the port; passive: the radiator's resonance) and QL. */
export interface AsBuiltParams {
  vbM3: number;
  /** Ported: Fb. Passive: the radiator's resonance Fp. Sealed: unused. */
  fHz: number;
  ql: number;
}

/** The impedance of the model, ohms. */
export function boxModelZ(m: BoxModel, p: AsBuiltParams, f: number): Cx {
  const r = deriveDriver(m.driver);
  let x: Cx;
  if (m.kind === 'sealed') x = sealedLeakX(f, m.driver, r, p.vbM3, p.ql);
  else if (m.kind === 'ported') x = ventedX(f, m.driver, r, m.driver.vasM3 / p.vbM3, p.fHz, p.ql);
  else x = passiveX(f, m.driver, r, m.driver.vasM3 / m.vbM3!, m.vapM3! / m.vbM3!, p.fHz, p.ql);
  return impedanceFromDisplacement(f, x, r.bl, m.driver.re, m.leH);
}

export interface BoxFit {
  params: AsBuiltParams;
  /** Passive radiator: the box tuning Fb = Fp sqrt(1 + delta), Hz; the ported box's Fb is `params.fHz`. */
  fbHz: number;
  /** Relative 95 % half-widths (0.05 = +-5 %). */
  bands: { vb: number; f: number; ql: number };
  /** RMS relative residual: the noise floor if the model is right. */
  rmsResidual: number;
  iterations: number;
}

const vb = (t: number): number => clamp(Math.exp(t), FIT_VB_M3.min, FIT_VB_M3.max);
const hz = (t: number): number => clamp(Math.exp(t), FIT_HZ.min, FIT_HZ.max);
const toParams = (m: BoxModel, t: readonly number[]): AsBuiltParams =>
  m.kind === 'sealed'
    ? { vbM3: vb(t[0]!), fHz: 0, ql: clamp(Math.exp(t[1]!), FIT_QL.min, FIT_QL.max) }
    : m.kind === 'ported'
      ? { vbM3: vb(t[0]!), fHz: hz(t[1]!), ql: clamp(Math.exp(t[2]!), FIT_QL.min, FIT_QL.max) }
      : { vbM3: m.vbM3!, fHz: hz(t[0]!), ql: clamp(Math.exp(t[1]!), FIT_QL.min, FIT_QL.max) };
const toTheta = (m: BoxModel, p: AsBuiltParams): number[] =>
  m.kind === 'sealed' ? [Math.log(p.vbM3), Math.log(p.ql)] : m.kind === 'ported' ? [Math.log(p.vbM3), Math.log(p.fHz), Math.log(p.ql)] : [Math.log(p.fHz), Math.log(p.ql)];

/** Fits the model's free numbers, from `start`, to impedance points (at least 12; only their magnitudes when the file has no phase). Throws on too few points or a curve that does not determine them. */
export function fitBox(m: BoxModel, start: AsBuiltParams, points: readonly ImpedancePoint[], magnitudeOnly = false): BoxFit {
  if (points.length < MIN_FIT_POINTS) throw new Error(`need at least ${MIN_FIT_POINTS} impedance points between ${FIT_BAND_HZ.lo} and ${FIT_BAND_HZ.hi} Hz`);
  const pts = [...points].sort((a, b) => a.f - b.f);
  const res = (t: number[]): number[] => {
    const p = toParams(m, t);
    const out: number[] = [];
    for (const q of pts) {
      const z = boxModelZ(m, p, q.f);
      const d = Math.hypot(q.re, q.im);
      if (magnitudeOnly) out.push((Math.hypot(z.re, z.im) - d) / d);
      else out.push((z.re - q.re) / d, (z.im - q.im) / d);
    }
    return out;
  };
  // a few starting points (the volume a little either side, three losses); the best fit wins, so a start that is off does not
  // strand the solver on the edge of the loss range
  const vMul = m.kind === 'passive' ? [1] : [1, 0.85, 1.15];
  let fit: ReturnType<typeof levenbergMarquardt> | null = null;
  for (const vm of vMul)
    for (const q of [start.ql, 3, 20]) {
      const t0 = toTheta(m, { vbM3: start.vbM3 * vm, fHz: start.fHz, ql: clamp(q, FIT_QL.min, FIT_QL.max) });
      const tried = levenbergMarquardt(res, t0, t0.map(() => 1e-6));
      if (!fit || tried.ssr < fit.ssr) fit = tried;
    }
  if (!fit) throw new Error('the fit did not run');
  if (!fit.cov) throw new Error('the curve does not determine the box');
  const p = toParams(m, fit.theta);
  const K = 1.96;
  const sd = (k: number): number => K * Math.sqrt(Math.max(0, fit.cov![k]![k]!));
  const n = fit.theta.length;
  const delta = m.kind === 'passive' ? m.vapM3! / m.vbM3! : 0;
  return {
    params: p,
    fbHz: m.kind === 'passive' ? prBoxTuning(p.fHz, delta) : p.fHz,
    bands: { vb: m.kind === 'passive' ? 0 : sd(0), f: m.kind === 'sealed' ? 0 : sd(m.kind === 'ported' ? 1 : 0), ql: sd(n - 1) },
    rmsResidual: Math.sqrt(fit.ssr / fit.residuals.length),
    iterations: fit.iterations,
  };
}
