// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A measured response joined onto a simulated one (spec: "Measured splice", v0.31, app only).
import { type Cx, cx, mul, scale } from './complex';
import { minPhaseLogMag } from './minphase';
import { logGrid } from './optimiser';

/** The crossfade's width, octaves, and the points over it where the two levels are matched. */
export const SPLICE_BAND_OCT = 1 / 3;
export const SPLICE_LEVEL_POINTS = 24;
/** The log grid the correction's phase is worked out on: Hz, Hz, points. */
export const PHASE_GRID = { lo: 2, hi: 100_000, n: 600 };
export const DEFAULT_SPLICE_HZ = 300;

/** The measurement's share at f: a smoothstep of log2(f / centre) across a 1/3 octave band round `centerHz`; 0 below it, 1 above. */
export function spliceWeight(f: number, centerHz: number): number {
  const t = Math.min(Math.max((Math.log2(f / centerHz) + SPLICE_BAND_OCT / 2) / SPLICE_BAND_OCT, 0), 1);
  return t * t * (3 - 2 * t);
}

export interface Splice {
  centerHz: number;
  /** dB added to the measurement so it meets the simulation in level over the band. */
  shiftDb: number;
  /** The measurement's weight at f. */
  weight: (f: number) => number;
  /** The change to the simulated magnitude at f, dB. */
  correctionDb: (f: number) => number;
  /** The correction's minimum phase at f, radians. */
  phase: (f: number) => number;
  /** The spliced response: the simulated complex value with the magnitude correction and its phase. */
  apply: (f: number, sim: Cx) => Cx;
}

/**
 * Joins a measured magnitude (dB at f, from the file) onto the simulation (dB at f) at `centerHz`. The level comes from the simulation and
 * the shape from the measurement; the phase is the minimum phase of the correction, the simulation's own kept below the band.
 */
export function spliceSetup(simDb: (f: number) => number, measDb: (f: number) => number, centerHz: number): Splice {
  const lo = centerHz * 2 ** (-SPLICE_BAND_OCT / 2);
  const hi = centerHz * 2 ** (SPLICE_BAND_OCT / 2);
  const band = logGrid(lo, hi, SPLICE_LEVEL_POINTS);
  const shiftDb = band.reduce((a, f) => a + simDb(f) - measDb(f), 0) / band.length;
  const correctionDb = (f: number): number => {
    const w = spliceWeight(f, centerHz);
    return w === 0 ? 0 : w * (measDb(f) + shiftDb - simDb(f));
  };
  const grid = logGrid(PHASE_GRID.lo, PHASE_GRID.hi, PHASE_GRID.n);
  const table = minPhaseLogMag(grid, grid.map((f) => (correctionDb(f) * Math.LN10) / 20));
  const phase = (f: number): number => {
    if (f <= grid[0]!) return table[0]!;
    if (f >= grid[grid.length - 1]!) return table[table.length - 1]!;
    let k = 0;
    let top = grid.length - 1;
    while (top - k > 1) {
      const mid = (k + top) >> 1;
      if (grid[mid]! <= f) k = mid;
      else top = mid;
    }
    const t = Math.log(f / grid[k]!) / Math.log(grid[k + 1]! / grid[k]!);
    return table[k]! + t * (table[k + 1]! - table[k]!);
  };
  return {
    centerHz,
    shiftDb,
    weight: (f) => spliceWeight(f, centerHz),
    correctionDb,
    phase,
    apply: (f, sim) => {
      const c = correctionDb(f);
      if (c === 0 && phase(f) === 0) return sim;
      const ph = phase(f);
      return mul(sim, scale(cx(Math.cos(ph), Math.sin(ph)), 10 ** (c / 20)));
    },
  };
}
