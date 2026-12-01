// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A measured response joined onto a simulated one (spec: "Measured splice", v0.31 and v0.32, app only).
import { type Cx, cx, mul, scale } from './complex';
import { minPhaseLogMag } from './minphase';
import { logGrid } from './optimiser';

/** The crossfade's width, octaves, and the points over it where the two levels are matched. */
export const SPLICE_BAND_OCT = 1 / 3;
export const SPLICE_LEVEL_POINTS = 24;
/** The log grid the correction's phase is worked out on: Hz, Hz, points. */
export const PHASE_GRID = { lo: 2, hi: 100_000, n: 600 };
export const DEFAULT_SPLICE_HZ = 300;
/** The file's phase (v0.32): the points its time of flight is fitted over, the top of that band, and the rms (rad) over which the fit is not trusted. */
export const EXCESS_POINTS = 200;
export const EXCESS_BAND_TOP_HZ = 12_000;
export const EXCESS_RMS_LIMIT = 1;

/** The measurement's share at f: a smoothstep of log2(f / centre) across a 1/3 octave band round `centerHz`; 0 below it, 1 above. */
export function spliceWeight(f: number, centerHz: number): number {
  const t = Math.min(Math.max((Math.log2(f / centerHz) + SPLICE_BAND_OCT / 2) / SPLICE_BAND_OCT, 0), 1);
  return t * t * (3 - 2 * t);
}

/** Adds or subtracts 2 pi step by step so successive values never jump by more than pi. */
export function unwrapRad(xs: readonly number[]): number[] {
  const out: number[] = [xs[0]!];
  for (let i = 1; i < xs.length; i++) {
    const prev = out[i - 1]!;
    out.push(prev + ((((xs[i]! - prev + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI);
  }
  return out;
}

/** Linear in log f between the points of `grid`, the end values beyond. */
export function interpLog(grid: readonly number[], vals: readonly number[], f: number): number {
  if (f <= grid[0]!) return vals[0]!;
  if (f >= grid[grid.length - 1]!) return vals[vals.length - 1]!;
  let k = 0;
  let top = grid.length - 1;
  while (top - k > 1) {
    const mid = (k + top) >> 1;
    if (grid[mid]! <= f) k = mid;
    else top = mid;
  }
  const t = Math.log(f / grid[k]!) / Math.log(grid[k + 1]! / grid[k]!);
  return vals[k]! + t * (vals[k + 1]! - vals[k]!);
}

export interface Excess {
  /** False when the band is under an octave or the fit leaves more than EXCESS_RMS_LIMIT rad rms: the file's phase is then left out. */
  trusted: boolean;
  /** The measurement's time of flight, s, and the constant of the fit, rad. */
  tauS: number;
  offsetRad: number;
  /** The excess phase on the PHASE_GRID, rad (zero when not trusted). */
  grid: number[];
  e: number[];
}

/**
 * The measured phase after taking out its time of flight (spec v0.32). phi_S is the splice's phase without the file's (the simulation's
 * unwrapped phase plus the correction's); D = phi_meas - phi_S is fitted with a line a + b f over [2 centre, min(top, 12 kHz)] by least
 * squares: b = -2 pi tau, and what is left, e = D - a - b f, is the excess phase.
 */
export function excessPhase(simPhase: (f: number) => number, corrPhase: (f: number) => number, measPhase: (f: number) => number, centerHz: number, topHz: number, bottomHz: number): Excess {
  const grid = logGrid(PHASE_GRID.lo, PHASE_GRID.hi, PHASE_GRID.n);
  const phS = unwrapRad(grid.map((f) => simPhase(f) + corrPhase(f)));
  const none = (a: number): Excess => ({ trusted: false, tauS: 0, offsetRad: a, grid, e: grid.map(() => 0) });
  const fA = centerHz * 2;
  const fB = Math.min(topHz, EXCESS_BAND_TOP_HZ);
  if (fB < fA * 2) return none(0);
  const pts = logGrid(fA, fB, EXCESS_POINTS);
  const d = pts.map((f) => measPhase(f) - interpLog(grid, phS, f));
  const n = pts.length;
  const mf = pts.reduce((a, b) => a + b, 0) / n;
  const md = d.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (pts[i]! - mf) * (d[i]! - md);
    den += (pts[i]! - mf) ** 2;
  }
  const b = num / den;
  const a = md - b * mf;
  const rms = Math.sqrt(pts.reduce((acc, f, i) => acc + (d[i]! - a - b * f) ** 2, 0) / n);
  if (rms > EXCESS_RMS_LIMIT) return none(a);
  const e = grid.map((f, i) => {
    const g = Math.min(Math.max(f, bottomHz), topHz);
    return measPhase(g) - phS[i]! - a - b * g;
  });
  return { trusted: true, tauS: -b / (2 * Math.PI), offsetRad: a, grid, e };
}

export interface SpliceOptions {
  /** The measurement is dB SPL at 2.83 V and 1 m: the level comes from it, the whole response moving by -shift (v0.32). */
  calibrated?: boolean;
  /** To use the file's phase: the simulation's phase and the file's (radians), and the file's frequency range, Hz. */
  simPhase?: (f: number) => number;
  measPhase?: (f: number) => number;
  topHz?: number;
  bottomHz?: number;
}

export interface Splice {
  centerHz: number;
  /** dB added to the measurement so it meets the simulation in level over the band. */
  shiftDb: number;
  /** The measurement's weight at f. */
  weight: (f: number) => number;
  /** The change to the simulated magnitude at f, dB. */
  correctionDb: (f: number) => number;
  /** The phase the splice adds at f, radians: the correction's minimum phase, plus w times the file's excess phase when it is used. */
  phase: (f: number) => number;
  /** The file's time of flight and whether its phase is used; null when no phase was given. */
  excess: { trusted: boolean; tauS: number; offsetRad: number } | null;
  /** The spliced response: the simulated complex value with the magnitude correction and its phase. */
  apply: (f: number, sim: Cx) => Cx;
}

/**
 * Joins a measured magnitude (dB at f, from the file) onto the simulation (dB at f) at `centerHz`. The level comes from the simulation and
 * the shape from the measurement (or, calibrated, the level from the measurement too); the phase is the minimum phase of the correction,
 * the simulation's own kept below the band, with the file's excess phase when it has a phase that is a delay plus something smooth.
 */
export function spliceSetup(simDb: (f: number) => number, measDb: (f: number) => number, centerHz: number, opts: SpliceOptions = {}): Splice {
  const lo = centerHz * 2 ** (-SPLICE_BAND_OCT / 2);
  const hi = centerHz * 2 ** (SPLICE_BAND_OCT / 2);
  const band = logGrid(lo, hi, SPLICE_LEVEL_POINTS);
  const shiftDb = band.reduce((a, f) => a + simDb(f) - measDb(f), 0) / band.length;
  const correctionDb = (f: number): number => {
    const w = spliceWeight(f, centerHz);
    const base = w === 0 ? 0 : w * (measDb(f) + shiftDb - simDb(f));
    return opts.calibrated ? base - shiftDb : base;
  };
  const grid = logGrid(PHASE_GRID.lo, PHASE_GRID.hi, PHASE_GRID.n);
  const table = minPhaseLogMag(grid, grid.map((f) => (correctionDb(f) * Math.LN10) / 20));
  const corrPhase = (f: number): number => interpLog(grid, table, f);
  const ex = opts.simPhase && opts.measPhase ? excessPhase(opts.simPhase, corrPhase, opts.measPhase, centerHz, opts.topHz ?? 20_000, opts.bottomHz ?? 20) : null;
  const phase = (f: number): number => (ex?.trusted ? corrPhase(f) + spliceWeight(f, centerHz) * interpLog(ex.grid, ex.e, f) : corrPhase(f));
  return {
    centerHz,
    shiftDb,
    weight: (f) => spliceWeight(f, centerHz),
    correctionDb,
    phase,
    excess: ex ? { trusted: ex.trusted, tauS: ex.tauS, offsetRad: ex.offsetRad } : null,
    apply: (f, sim) => {
      const ph = phase(f);
      return mul(sim, scale(cx(Math.cos(ph), Math.sin(ph)), 10 ** (correctionDb(f) / 20)));
    },
  };
}
