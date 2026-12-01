// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Spin curves (spec: "Directivity", v0.28, app only): listening window, early reflections, sound power and predicted in-room response
// from |pressure| at 70 points on the horizontal and vertical orbits, all rms of pressure.
import type { Plane } from './diffraction';

export interface SpinPoint {
  plane: Plane;
  deg: number;
}

/** -170 .. 180 in 10 degree steps. */
export const ORBIT_DEGS: readonly number[] = Array.from({ length: 36 }, (_, i) => -170 + 10 * i);

/** The 70 points: both orbits, the vertical one without the horizontal orbit's 0 and 180. */
export const SPIN_POINTS: readonly SpinPoint[] = [
  ...ORBIT_DEGS.map((deg) => ({ plane: 'hor' as const, deg })),
  ...ORBIT_DEGS.filter((d) => d !== 0 && d !== 180).map((deg) => ({ plane: 'ver' as const, deg })),
];

/**
 * Sound-power weight of one point `deg` from the axis: the solid angle of the 10 degree band round its polar angle (a cap at 0 and 180),
 * shared by the points on it (1 at 0 and 180, 4 elsewhere), over 4 pi. Derived from the geometry; CTA-2034-A's own table was not checked.
 */
export function spinWeight(deg: number): number {
  const t = Math.abs(deg);
  const rad = (d: number): number => (d * Math.PI) / 180;
  const omega = 2 * Math.PI * (Math.cos(rad(Math.max(t - 5, 0))) - Math.cos(rad(Math.min(t + 5, 180))));
  return omega / (t === 0 || t === 180 ? 1 : 4) / (4 * Math.PI);
}

const pts = (plane: Plane, degs: readonly number[]): SpinPoint[] => degs.map((deg) => ({ plane, deg }));
export const LW_POINTS: readonly SpinPoint[] = [...pts('hor', [0, 10, -10, 20, -20, 30, -30]), ...pts('ver', [10, -10])];
export const ER_GROUPS: readonly (readonly SpinPoint[])[] = [
  pts('ver', [-20, -30, -40]), // floor bounce
  pts('ver', [40, 50, 60]), // ceiling bounce
  pts('hor', [0, 10, -10, 20, -20, 30, -30]), // front wall
  pts('hor', [40, 50, 60, 70, 80, -40, -50, -60, -70, -80]), // side walls
  pts('hor', [90, -90, 180]), // rear wall
];

export interface Spin {
  lw: number;
  er: number;
  sp: number;
  pir: number;
}

/** The spin curves at one frequency from |pressure| at each point (`p(plane, deg)`). */
export function spin(p: (plane: Plane, deg: number) => number): Spin {
  const ms = (q: readonly SpinPoint[]): number => q.reduce((a, x) => a + p(x.plane, x.deg) ** 2, 0) / q.length;
  const lw2 = ms(LW_POINTS);
  const er2 = ER_GROUPS.reduce((a, g) => a + ms(g), 0) / ER_GROUPS.length;
  let num = 0;
  let den = 0;
  for (const x of SPIN_POINTS) {
    const w = spinWeight(x.deg);
    num += w * p(x.plane, x.deg) ** 2;
    den += w;
  }
  const sp2 = num / den;
  return { lw: Math.sqrt(lw2), er: Math.sqrt(er2), sp: Math.sqrt(sp2), pir: Math.sqrt(0.12 * lw2 + 0.44 * er2 + 0.44 * sp2) };
}
