// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The walls of a cabinet as flat frames (1.46): each wall's outer face as an outline you can put a hole in, and where that face sits in
// the 3D view. One description for every shape, so a driver can go on any wall and be drawn, cut and dragged there the same way.
import type { Cabinet } from './buildlist';
import type { Wall } from './layout3d';

export type V3 = [number, number, number];
/** A wall a driver can be mounted on. */
export type DriverWall = Exclude<Wall, 'baffle2'>;
export const DRIVER_WALLS: readonly DriverWall[] = ['front', 'back', 'top', 'bottom', 'left', 'right'];

/**
 * A wall's outer face. `poly` is its outline (convex), u across as seen from outside the wall and v down it, from the top left of its
 * bounding rectangle `w` x `h`, m. In 3D (the cabinet's own axes: x from its centre line, y up from its underside, z forward with the front
 * face at 0) the point (u, v) is `o + u eu + v ev`, and `n` points out of the box.
 */
export interface WallFrame {
  wall: DriverWall;
  poly: [number, number][];
  w: number;
  h: number;
  o: V3;
  eu: V3;
  ev: V3;
  n: V3;
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rect = (w: number, h: number): [number, number][] => [[0, 0], [w, 0], [w, h], [0, h]];
const frame = (wall: DriverWall, o: V3, eu: V3, ev: V3, poly: [number, number][]): WallFrame => ({
  wall,
  poly,
  w: Math.max(...poly.map((p) => p[0])),
  h: Math.max(...poly.map((p) => p[1])),
  o,
  eu,
  ev,
  // seen from outside, u runs right and v down, so the outward normal is v x u
  n: cross(ev, eu),
});

/** A rectangular box wO x hO x dO, every wall a rectangle. */
function boxFrames(wO: number, hO: number, dO: number): WallFrame[] {
  const x = wO / 2;
  return [
    frame('front', [-x, hO, 0], [1, 0, 0], [0, -1, 0], rect(wO, hO)),
    frame('back', [x, hO, -dO], [-1, 0, 0], [0, -1, 0], rect(wO, hO)),
    frame('top', [-x, hO, -dO], [1, 0, 0], [0, 0, 1], rect(wO, dO)),
    frame('bottom', [-x, 0, 0], [1, 0, 0], [0, 0, -1], rect(wO, dO)),
    frame('left', [-x, hO, -dO], [0, 0, 1], [0, -1, 0], rect(dO, hO)),
    frame('right', [x, hO, 0], [0, 0, -1], [0, -1, 0], rect(dO, hO)),
  ];
}

/**
 * Every wall of a cabinet as a frame, by wall. A TQWT's column has none (its back is a staircase and the driver's place along the line is
 * part of its design); every other shape has all six. `t` is the wall thickness (a wedge's back sits behind its bottom and sides).
 */
export function wallFrames(c: Cabinet, t: number): Partial<Record<DriverWall, WallFrame>> {
  const out: Partial<Record<DriverWall, WallFrame>> = {};
  const put = (fs: WallFrame[]): Partial<Record<DriverWall, WallFrame>> => {
    for (const f of fs) out[f.wall] = f;
    return out;
  };
  if (c.column) return out;
  const w = c.wedge;
  if (w) {
    const { wO, hO, dBottomI: db } = w;
    const delta = db - w.dTopI;
    const len = Math.hypot(hO, delta);
    const x = wO / 2;
    const deep = db + (c.walls?.back ?? t);
    return put([
      // the sloping baffle: from its top edge down to the bottom front edge
      frame('front', [-x, hO, -delta], [1, 0, 0], [0, -hO / len, delta / len], rect(wO, len)),
      frame('back', [x, hO, -deep], [-1, 0, 0], [0, -1, 0], rect(wO, hO)),
      frame('top', [-x, hO, -deep], [1, 0, 0], [0, 0, 1], rect(wO, deep - delta)),
      frame('bottom', [-x, 0, 0], [1, 0, 0], [0, 0, -1], rect(wO, deep)),
      frame('left', [-x, hO, -deep], [0, 0, 1], [0, -1, 0], [[0, 0], [deep - delta, 0], [deep, hO], [0, hO]]),
      frame('right', [x, hO, 0], [0, 0, -1], [0, -1, 0], [[delta, 0], [deep, 0], [deep, hO], [0, hO]]),
    ]);
  }
  const g = c.taper;
  if (g) {
    const F = g.wideO / 2;
    const B = g.narrowO / 2;
    const { hO, dO } = g;
    if (g.axis === 'plan') {
      // narrowing towards the back: the top and bottom are trapezoids, the sides slant
      const L = Math.hypot(F - B, dO);
      return put([
        frame('front', [-F, hO, 0], [1, 0, 0], [0, -1, 0], rect(2 * F, hO)),
        frame('back', [B, hO, -dO], [-1, 0, 0], [0, -1, 0], rect(2 * B, hO)),
        frame('top', [-F, hO, -dO], [1, 0, 0], [0, 0, 1], [[F - B, 0], [F + B, 0], [2 * F, dO], [0, dO]]),
        frame('bottom', [-F, 0, 0], [1, 0, 0], [0, 0, -1], [[0, 0], [2 * F, 0], [F + B, dO], [F - B, dO]]),
        frame('left', [-B, hO, -dO], [(B - F) / L, 0, dO / L], [0, -1, 0], rect(L, hO)),
        frame('right', [F, hO, 0], [(B - F) / L, 0, -dO / L], [0, -1, 0], rect(L, hO)),
      ]);
    }
    // a tower, narrowing towards the top: the front and back are trapezoids, the sides lean in
    const L = Math.hypot(F - B, hO);
    const trap: [number, number][] = [[F - B, 0], [F + B, 0], [2 * F, hO], [0, hO]];
    return put([
      frame('front', [-F, hO, 0], [1, 0, 0], [0, -1, 0], trap),
      frame('back', [F, hO, -dO], [-1, 0, 0], [0, -1, 0], trap),
      frame('top', [-B, hO, -dO], [1, 0, 0], [0, 0, 1], rect(2 * B, dO)),
      frame('bottom', [-F, 0, 0], [1, 0, 0], [0, 0, -1], rect(2 * F, dO)),
      frame('left', [-B, hO, -dO], [0, 0, 1], [-(F - B) / L, -hO / L, 0], rect(dO, L)),
      frame('right', [B, hO, 0], [0, 0, -1], [(F - B) / L, -hO / L, 0], rect(dO, L)),
    ]);
  }
  const b = c.geometry;
  return put(boxFrames(b.wO, b.hO, b.dO));
}

/** Where a point (u, v) of a wall lies in the cabinet's 3D axes. */
export const wallPoint = (f: WallFrame, u: number, v: number): V3 => [f.o[0] + f.eu[0] * u + f.ev[0] * v, f.o[1] + f.eu[1] * u + f.ev[1] * v, f.o[2] + f.eu[2] * u + f.ev[2] * v];

/**
 * How far a hole centred at (cx, cy) has to go, at least, inside each edge of a convex outline: the smallest of its distances in, less what the
 * hole needs (its radius when round, else the corner reaching furthest towards that edge). Negative: it crosses that edge.
 */
export function edgeRoom(poly: readonly [number, number][], cx: number, cy: number, hole: { w: number; h: number; round: boolean }): number {
  const mx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  const my = poly.reduce((a, p) => a + p[1], 0) / poly.length;
  let room = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]!;
    const [bx, by] = poly[(i + 1) % poly.length]!;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-12) continue;
    // the edge's normal pointing into the outline
    let nx = -(by - ay) / len;
    let ny = (bx - ax) / len;
    if (nx * (mx - ax) + ny * (my - ay) < 0) [nx, ny] = [-nx, -ny];
    const need = hole.round ? hole.w / 2 : (Math.abs(nx) * hole.w) / 2 + (Math.abs(ny) * hole.h) / 2;
    room = Math.min(room, nx * (cx - ax) + ny * (cy - ay) - need);
  }
  return room;
}

/**
 * A hole held inside a wall, `inset` in from every edge (a wall thickness, so the whole opening is in front of the air): where it is when
 * it fits there, else the nearest point towards the middle of the wall that does. `fits` is false when it does not fit even in the middle.
 */
export function holdIn(f: WallFrame, inset: number, cx: number, cy: number, hole: { w: number; h: number; round: boolean }): { cx: number; cy: number; fits: boolean } {
  const room = (x: number, y: number): number => edgeRoom(f.poly, x, y, hole) - inset;
  if (room(cx, cy) >= -1e-9) return { cx, cy, fits: true };
  // first each way on its own, so a push past one edge stops there without sliding along the other way (exact for a rectangle)
  const ax = Math.min(Math.max(cx, inset + hole.w / 2), f.w - inset - hole.w / 2);
  const ay = Math.min(Math.max(cy, inset + hole.h / 2), f.h - inset - hole.h / 2);
  if (room(ax, ay) >= -1e-9) return { cx: ax, cy: ay, fits: true };
  cx = ax;
  cy = ay;
  const mx = f.poly.reduce((a, p) => a + p[0], 0) / f.poly.length;
  const my = f.poly.reduce((a, p) => a + p[1], 0) / f.poly.length;
  if (room(mx, my) < -1e-9) return { cx: mx, cy: my, fits: false };
  // the room falls off along the way out (the outline is convex), so the furthest point that fits is found by halving
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (room(mx + (cx - mx) * m, my + (cy - my) * m) >= 0) lo = m;
    else hi = m;
  }
  return { cx: mx + (cx - mx) * lo, cy: my + (cy - my) * lo, fits: true };
}
