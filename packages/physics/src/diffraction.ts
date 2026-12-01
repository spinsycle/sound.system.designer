// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Baffle diffraction (spec: "Baffle diffraction", v0.27, app only): edge sources on a thin flat baffle, on axis, far field,
// relative to the same source in an infinite baffle (half space). Every edge re-radiates minus half the pressure that reaches it.
import { C } from './constants';
import { type Cx, cx } from './complex';
import { pistonD } from './bessel';

/** Longest edge element, m. */
export const DIFFR_STEP = 0.005;
/** Each edge re-radiates minus this share of the pressure reaching it: -6 dB far below the baffle's size. */
export const DIFFR_STRENGTH = 0.5;

/** One edge element seen from the source: its share of the angle round the source, its distance, and its midpoint from the source, m. */
export interface EdgeSource {
  w: number;
  r: number;
  dx: number;
  dy: number;
}

/**
 * Edge elements of a baffle outline (polygon, m, either winding) seen from a point source at (sx, sy) on it. Each side is cut into
 * ceil(length / step) equal pieces; a piece's weight is the angle it subtends at the source over the total (the weights sum to 1), its
 * distance that of its midpoint. Null when the source is not inside the outline.
 */
export function edgeSources(outline: readonly (readonly [number, number])[], sx: number, sy: number, step = DIFFR_STEP): EdgeSource[] | null {
  const pieces: { dphi: number; r: number; dx: number; dy: number }[] = [];
  let total = 0;
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = outline[i]!;
    const [bx, by] = outline[(i + 1) % n]!;
    const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < m; j++) {
      const x0 = ax + ((bx - ax) * j) / m - sx;
      const y0 = ay + ((by - ay) * j) / m - sy;
      const x1 = ax + ((bx - ax) * (j + 1)) / m - sx;
      const y1 = ay + ((by - ay) * (j + 1)) / m - sy;
      const dphi = Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1);
      total += dphi;
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      pieces.push({ dphi, r: Math.hypot(mx, my), dx: mx, dy: my });
    }
  }
  if (Math.abs(total) < Math.PI) return null;
  return pieces.map((p) => ({ w: p.dphi / total, r: p.r, dx: p.dx, dy: p.dy }));
}

/**
 * On-axis pressure of a point source on a thin baffle relative to an infinite baffle: 1 - 0.5 R(f) sum w_i exp(-j k r_i).
 * ponytail: the round-over R(f) = 1 / (1 + j f / f_r), f_r = c / (2 pi radius), is a heuristic, not a published model; replace it
 * if a diffraction tool disagrees.
 */
export function diffraction(f: number, sources: readonly EdgeSource[], edgeRadiusM = 0): Cx {
  const k = (2 * Math.PI * f) / C;
  let re = 0;
  let im = 0;
  for (const s of sources) {
    re += s.w * Math.cos(k * s.r);
    im -= s.w * Math.sin(k * s.r);
  }
  if (edgeRadiusM > 0) {
    // (re + j im) / (1 + j a)
    const a = f / (C / (2 * Math.PI * edgeRadiusM));
    const d = 1 + a * a;
    [re, im] = [(re + im * a) / d, (im - re * a) / d];
  }
  return cx(1 - DIFFR_STRENGTH * re, -DIFFR_STRENGTH * im);
}

/** A far observer's direction (spec v0.28): baffle x across, y down, z out of the front; 'hor' turns towards +x, 'ver' upwards. */
export type Plane = 'hor' | 'ver';
export interface Dir {
  x: number;
  y: number;
  z: number;
}
export function direction(plane: Plane, deg: number): Dir {
  const t = (deg * Math.PI) / 180;
  return plane === 'hor' ? { x: Math.sin(t), y: 0, z: Math.cos(t) } : { x: 0, y: -Math.sin(t), z: Math.cos(t) };
}

/**
 * A point source of piston size `ka` on a thin baffle seen from direction u, relative to the same source on axis in an infinite baffle
 * (spec v0.28). In front: the piston's directivity minus half the edges; behind: the edges alone with the opposite sign, so far below
 * the baffle's size it is 0.5 all round. On axis it is `diffraction` exactly.
 * ponytail: the edge strength does not depend on angle and front and back meet abruptly at the baffle plane; an edge-directivity
 * model (Urban, Biot-Tolstoy) is the upgrade if measurements disagree off axis.
 */
export function offAxis(f: number, sources: readonly EdgeSource[], u: Dir, ka: number, edgeRadiusM = 0): Cx {
  const k = (2 * Math.PI * f) / C;
  let re = 0;
  let im = 0;
  for (const s of sources) {
    const ph = k * (s.r - (s.dx * u.x + s.dy * u.y));
    re += s.w * Math.cos(ph);
    im -= s.w * Math.sin(ph);
  }
  if (edgeRadiusM > 0) {
    const a = f / (C / (2 * Math.PI * edgeRadiusM));
    const d = 1 + a * a;
    [re, im] = [(re + im * a) / d, (im - re * a) / d];
  }
  if (u.z >= 0) return cx(pistonD(ka, Math.hypot(u.x, u.y)) - DIFFR_STRENGTH * re, -DIFFR_STRENGTH * im);
  return cx(DIFFR_STRENGTH * re, DIFFR_STRENGTH * im);
}
