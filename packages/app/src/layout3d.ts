// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The 3D preview's geometry as plain data (metres; x right, y up, z towards the viewer, baffles face +z), so the scene
// code only draws it and the tests can check it against the cut list.
import type { BuildView, Cabinet, HolePos } from './buildlist';
import { type Mount, MOTOR_CLEAR_M, designMount } from './mount';
import { isIso } from './model';
import { arrangementOf } from './loudspeaker';
import { type Units, formatLength } from './units';
import { ISO_TUNNEL_GAP, baffleWall, depthBehind, driverFixed, frontPortCount, holePositions, outerHoles, wallsWithHoles, wedgePortRoom } from './buildlist';
import { type DriverWall, type WallFrame, wallFrames, wallPoint } from './walls';
import * as P from '@soundsystemdesigner/physics';
import { BRACE_BAR } from '@soundsystemdesigner/physics';
import type { Project } from './system';

/** A hole cut through a plate: centre offset (u across, v up the plate) from the plate's centre, round (radius) or rectangular (w x h), m. */
export interface Hole3 {
  u: number;
  v: number;
  radius: number;
  shape?: 'rect';
  w?: number;
  h?: number;
}

/** Which outside wall of its cabinet a part is (as seen from the front), so the 3D view can hide it. Braces, dividers and horns have none. */
export type Wall = 'front' | 'baffle2' | 'back' | 'top' | 'bottom' | 'left' | 'right';
export const WALLS: readonly { id: Wall; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'baffle2', label: 'Outer baffle' },
  { id: 'back', label: 'Back' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

/** A brace's place in its cabinet, so the 3D view can pick and move it: which brace (from the front), every brace's share of the interior depth, and that depth (m). */
export interface BraceRef {
  k: number;
  at: number[];
  dI: number;
}

export interface Box3 {
  band: number;
  kind: 'panel' | 'brace' | 'divider';
  part?: Wall;
  brace?: BraceRef;
  /** Width, height, depth. */
  size: [number, number, number];
  center: [number, number, number];
  /** Centre of the cabinet it belongs to, for the exploded view. */
  origin: [number, number, number];
  /** Rotation about the x axis, radians (a sloped septum). */
  tilt?: number;
  /** Holes cut through the plate (driver and port cut-outs, a brace's window). Absent: a solid box. */
  holes?: Hole3[];
  /** The thin direction of a holed plate: 'z' (default, a front or back panel, u = x, v = y), 'y' (a top or bottom panel, u = x, v = z) or 'x' (a side, u = z, v = y; 1.46). */
  holeAxis?: 'z' | 'y' | 'x';
  /** A round bar along x, its diameter the box's height (a dowel brace, 1.33). */
  round?: boolean;
}

export interface Disc3 {
  band: number;
  kind: 'driver' | 'port';
  /** The wall the hole is cut in. */
  part?: Wall;
  /** Rotation about the x axis, radians, for a hole on a sloping baffle. */
  tilt?: number;
  center: [number, number, number];
  radius: number;
  /** A rectangular hole: the width and height (m); `radius` is then the bounding radius. */
  shape?: 'rect';
  w?: number;
  h?: number;
  /** Rotation about the y axis, radians (a hole on the back wall faces away). */
  rotY?: number;
  /** Laid on a wall by its axes (1.46): which way the wall faces out and which way is across it; overrides the rotations. */
  normal?: [number, number, number];
  across?: [number, number, number];
  /** A driver's hole, so the 3D view can pick and move the driver (1.46). */
  driver?: DriverRef;
}

/**
 * A driver's place, so the 3D view can pick and move it (1.46): its number in the cabinet, the wall it is on, how far it landed from where the
 * app puts it (m, across and down as seen from outside), the wall's across and down directions in the scene, and the walls it may go on (none
 * when the design fixes it).
 */
export interface DriverRef {
  k: number;
  wall: DriverWall;
  dx: number;
  dy: number;
  eu: [number, number, number];
  ev: [number, number, number];
  walls: DriverWall[];
  /** Passive radiator (no motor). */
  passive: boolean;
}

/** One driver installed: the flange centre, the way its frame, cone dish and motor extend from the flange, and the cone radius. */
export interface Driver3 {
  band: number;
  flange: [number, number, number];
  /** Unit vector from the flange towards the motor. */
  dir: [number, number, number];
  radius: number;
  /** Frame, depth and motor of a driver that has them (database numbers or estimates); absent for a passive radiator. */
  mount?: Mount;
}

/**
 * A port's place, so the 3D view can pick and move it: which port, the wall it is on (1.47), its offset now (m, across and down that wall as
 * seen from outside), the wall's across and down directions in the scene, the walls it may go on (none: it stays on this one), and the one
 * way a slot along a wall may slide (x across, y down).
 */
export interface PortRef {
  k: number;
  wall: DriverWall;
  dx: number;
  dy: number;
  eu: [number, number, number];
  ev: [number, number, number];
  walls: DriverWall[];
  slide?: 'x' | 'y';
}

export interface Tube3 {
  band: number;
  port?: PortRef;
  /** Front end of the tube (at the baffle), radius and length back into the box. */
  center: [number, number, number];
  radius: number;
  length: number;
  /**
   * A rectangular port, built as an open duct of sheet panels `t` thick round its w x h opening (m), as the cut list cuts it: top and bottom
   * w + 2t wide, sides h tall. A slot built against a wall (`against`, 1.29) has that wall as its fourth side: on the bottom, a cover
   * w + 2t wide and two ends h tall; against a side (the left), a cover h + 2t tall and two ends w wide.
   */
  rect?: { w: number; h: number; t: number; against?: 'bottom' | 'side' };
  /** 'y': the port runs up from `center` (a baffle that faces down); default 'z', back into the box. */
  axis?: 'y' | 'z';
  /** A port in the back wall: it runs forward into the box from `center` (1.27). */
  forward?: boolean;
  /** Turned about x (rad) as a disc's tilt: a port square to a wedge's sloping baffle runs back and down (1.30). */
  tilt?: number;
  /** A port on any other wall (1.47): it runs from `center` along `dir` into the box, its opening's width along `across`; overrides the rest. */
  dir?: [number, number, number];
  across?: [number, number, number];
}

export interface Prism3 {
  band: number;
  /** Eight corners: the four of the throat end (z lower), then the four of the mouth end. */
  points: [number, number, number][];
  /** A plate with holes (the sloping baffle of a wedge): u across from the left edge of the face, v up from its bottom edge. */
  holes?: Hole3[];
  /** Centre of the cabinet it belongs to: in the exploded view the prism moves away from it, as the boxes do. Absent: it stays put (a horn section). */
  origin?: [number, number, number];
  /** A brace is drawn brown and only when the box is see-through or exploded; a horn (the flare's air inside its box) shows only then too; absent is a wall. */
  kind?: 'panel' | 'brace' | 'horn';
  part?: Wall;
  brace?: BraceRef;
}

export interface Layout3 {
  boxes: Box3[];
  discs: Disc3[];
  tubes: Tube3[];
  drivers: Driver3[];
  prisms: Prism3[];
  /** Overall width, height and depth. */
  extent: [number, number, number];
}

const mountOf3 = (h: HolePos): Pick<Driver3, 'mount'> => (h.mount ? { mount: h.mount } : {});
/** A cabinet's outer-baffle holes on a plate, u and v from the plate's centre (or, `fromCorner`, from its bottom left corner). */
const outerHoles3 = (c: Cabinet, wO: number, hO: number, fromCorner = false): Hole3[] =>
  outerHoles(c).map((h) => ({ u: fromCorner ? h.cx : h.cx - wO / 2, v: fromCorner ? hO - h.cy : hO / 2 - h.cy, radius: h.diameterM / 2, ...(h.shape === 'rect' ? { shape: 'rect' as const, w: h.wM!, h: h.hM! } : {}) }));

/**
 * The PortRef of port k of a cabinet, at `h` on `wall`: its offset as it lands (after being held inside the wall), not as typed. A slot along a
 * wall slides along it only and stays on that wall; a horn's mouth stays put.
 */
function portRef(c: Cabinet, pt: { onWall?: boolean; vertical?: boolean }, h: HolePos, k: number, wall: DriverWall, t: number): PortRef {
  const frames = wallFrames(c, t);
  const f = frames[wall];
  const slot = pt.onWall && wall !== 'back';
  return {
    k,
    wall,
    dx: h.at?.dx ?? 0,
    dy: h.at?.dy ?? 0,
    eu: f?.eu ?? [1, 0, 0],
    ev: f?.ev ?? [0, -1, 0],
    walls: slot || driverFixed(c) ? [] : (Object.keys(frames) as DriverWall[]),
    ...(slot ? { slide: pt.vertical ? ('y' as const) : ('x' as const) } : {}),
  };
}
/** Port holes of a cabinet's baffle (or back wall), each with its number: as numbered on the cabinet, else in order (the back's after the front's). */
const portsOf = (c: Cabinet, rear = false): { h: HolePos; k: number }[] =>
  holePositions(c, rear)
    .filter((h) => h.kind === 'port')
    .map((h, i) => ({ h, k: h.pk ?? (rear ? frontPortCount(c) : 0) + i }));

/**
 * The back wall's port tubes (1.27): from its outer face at z = zBack forward into the box. A port on the back is seen from behind, so
 * across is mirrored: `xOf` turns the hole's position across the wall into the scene's x; `yOf` its position down the wall into y.
 */
type PortSpec = { diameterM: number; lengthM: number; shape?: 'round' | 'rect'; onWall?: boolean; vertical?: boolean };
/** A port's duct for its Tube3: a rectangular port's opening and panel thickness, and the wall a front slot is built against. */
const rectOf = (pt: PortSpec, port: HolePos, t: number, rear = false): Pick<Tube3, 'rect'> =>
  pt.shape === 'rect' ? { rect: { w: port.w, h: port.h, t, ...(pt.onWall && !rear ? { against: pt.vertical ? ('side' as const) : ('bottom' as const) } : {}) } } : {};

/**
 * The panels of a rectangular port's duct (1.29), as the cut list cuts them: sizes and offsets from the middle of the tube, in the scene's
 * axes. Across the opening a runs along x and b up it (y, or z for a tube standing in y); a slot leaves out the side its wall stands in for.
 */
export function ductPanels(tb: Tube3): { size: [number, number, number]; off: [number, number, number] }[] {
  const { w, h, t, against } = tb.rect!;
  type Piece = [number, number, number, number]; // a, b, size across a, size across b
  const pieces: Piece[] =
    against === 'side'
      ? [[w / 2 + t / 2, 0, t, h + 2 * t], [0, h / 2 + t / 2, w, t], [0, -h / 2 - t / 2, w, t]]
      : [[0, h / 2 + t / 2, w + 2 * t, t], ...(against === 'bottom' ? [] : [[0, -h / 2 - t / 2, w + 2 * t, t] as Piece]), [w / 2 + t / 2, 0, t, h], [-w / 2 - t / 2, 0, t, h]];
  return pieces.map(([a, b, da, db]) => (tb.axis === 'y' ? { size: [da, tb.length, db], off: [a, 0, b] } : { size: [da, db, tb.length], off: [a, b, 0] }));
}

/**
 * A straight horn section's four panels (1.29), as the cut list cuts them: top and bottom `width` wide between the sides, the sides outside
 * them h + 2t tall, each end open. `z1` is the throat end (height h1), `z2` the mouth end (h2), centred on (cx, cy).
 */
export function hornSectionPrisms(band: number, s: P.HornSection, cx: number, cy: number, z1: number, z2: number, t: number, origin: [number, number, number]): Prism3[] {
  const xl = cx - s.width / 2;
  const xr = cx + s.width / 2;
  type Q = (z: number, h: number) => [number, number, number][];
  const quad = (x0: number, x1: number, y0: (h: number) => number, y1: (h: number) => number): Q => (z, h) => [[x0, y0(h), z], [x1, y0(h), z], [x1, y1(h), z], [x0, y1(h), z]];
  const plate = (q: Q): Prism3 => ({ band, points: [...q(z1, s.h1), ...q(z2, s.h2)], origin, kind: 'horn' });
  return [
    plate(quad(xl, xr, (h) => cy + h / 2, (h) => cy + h / 2 + t)), // top
    plate(quad(xl, xr, (h) => cy - h / 2 - t, (h) => cy - h / 2)), // bottom
    plate(quad(xr, xr + t, (h) => cy - h / 2 - t, (h) => cy + h / 2 + t)), // right side
    plate(quad(xl - t, xl, (h) => cy - h / 2 - t, (h) => cy + h / 2 + t)), // left side
  ];
}

function rearTubes(c: Cabinet, ports: readonly PortSpec[], band: number, xOf: (cx: number) => number, yOf: (cy: number) => number, zBack: number, depthI: number, t: number, out: Layout3): void {
  for (const { h: port, k } of portsOf(c, true)) {
    const pt = ports[k];
    if (!pt) continue;
    out.tubes.push({ band, port: portRef(c, pt, port, k, 'back', t), center: [xOf(port.cx), yOf(port.cy), zBack], radius: pt.diameterM / 2, length: Math.min(pt.lengthM, depthI), forward: true, ...rectOf(pt, port, t, true) });
  }
}

const holeOf = (h: ReturnType<typeof holePositions>[number], u: number, v: number): Hole3 => ({ u, v, radius: h.r, ...(h.shape === 'rect' ? { shape: 'rect' as const, w: h.w, h: h.h } : {}) });

/** Gap between neighbouring bands, m. */
export const GAP = 0.1;
/** How far the front of a disc sits off the baffle, m. */
const LIFT = 0.001;

/**
 * A wedge enclosure in 3D: back, top and bottom as boxes, the two trapezoid sides and the sloping baffle as prisms. z = 0 is the
 * bottom front edge of the baffle, the back is at -(bottom depth), y up from the floor. Returns the lowest z.
 */
function wedgeBoxes(c: Cabinet, band: number, cx: number, t: number, out: Layout3): number {
  const w = c.wedge!;
  const W = c.walls ?? P.sameWalls(t);
  const { wO, hO, dBottomI: db, dTopI: dt } = w;
  const delta = db - dt;
  const origin: [number, number, number] = [cx, hO / 2, -db / 2];
  const box = (part: Wall, size: Box3['size'], x: number, y: number, z: number): void => {
    out.boxes.push({ band, kind: 'panel', part, size, center: [cx + x, y, z], origin });
  };
  box('back', [wO, hO, W.back], 0, hO / 2, -db - W.back / 2);
  box('bottom', [wO, W.bottom, db], 0, W.bottom / 2, -db / 2);
  box('top', [wO, W.top, dt], 0, hO - W.top / 2, -db + dt / 2);
  const side = (part: Wall, x0: number): void => {
    const quad = (x: number): [number, number, number][] => [[x, 0, -db], [x, 0, 0], [x, hO, -delta], [x, hO, -db]];
    out.prisms.push({ band, part, points: [...quad(x0), ...quad(x0 + W.sides)], origin });
  };
  side('left', cx - wO / 2);
  side('right', cx + wO / 2 - W.sides);
  // the baffle: its outer face runs from the bottom front edge to the top front edge; the plate is t thick, towards the back
  const len = Math.hypot(hO, delta);
  const nz = -hO / len;
  const ny = -delta / len;
  const face = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  const xl = cx - wO / 2;
  const xr = cx + wO / 2;
  const A = [face(xl, 0, 0), face(xr, 0, 0), face(xr, hO, -delta), face(xl, hO, -delta)];
  const B = A.map(([x, y, z]) => face(x, y + W.front * ny, z + W.front * nz));
  const baffle: Prism3 = { band, part: 'front', points: [...A, ...B], holes: [], origin };
  out.prisms.push(baffle);
  // holes lie on the slope: cy runs down the baffle from its top edge
  const tilt = -Math.atan2(delta, hO);
  for (const h of holePositions(c)) {
    baffle.holes!.push(holeOf(h, h.cx, len - h.cy));
    const y = hO - (h.cy * hO) / len;
    const z = -delta + (h.cy * delta) / len;
    out.discs.push({ band, kind: h.kind, part: 'front', center: [cx + h.cx - wO / 2, y - LIFT * ny, z + LIFT * (hO / len)], radius: h.r, tilt, ...(h.shape === 'rect' ? { shape: 'rect' as const, w: h.w, h: h.h } : {}) });
    if (h.kind === 'driver') {
      // the outward normal of the sloping baffle is (0, -ny, -nz); a motor out puts the flange on the inner face, t behind it
      const n: [number, number, number] = [0, -ny, -nz];
      const motorOut = c.magnetOut === true;
      const back = motorOut ? -W.front : 0;
      out.drivers.push({ band, flange: [cx + h.cx - wO / 2, y + n[1] * back, z + n[2] * back], dir: motorOut ? n : [0, ny, nz], radius: h.r, ...mountOf3(h) });
    }
  }
  return -db - W.back;
}

/**
 * A TQWT column in 3D: flat front at z = 0, closed top, the sides and the staircase back as thin prisms, standing on y = 0 with the
 * mouth open at the bottom. Returns the lowest z.
 */
function columnBoxes(c: Cabinet, band: number, cx: number, t: number, out: Layout3): number {
  const col = c.column!;
  const g = c.geometry;
  const L = col.lengthM;
  const xl = cx - g.wO / 2;
  const xr = cx + g.wO / 2;
  const origin: [number, number, number] = [cx, g.hO / 2, -g.dO / 2];
  const box = (part: Wall, size: Box3['size'], y: number, z: number): Box3 => {
    const b: Box3 = { band, kind: 'panel', part, size, center: [cx, y, z], origin };
    out.boxes.push(b);
    return b;
  };
  const front = box('front', [g.wO, g.hO, t], g.hO / 2, -t / 2); // front baffle, full height
  box('top', [g.wO, t, col.depthTopI + t], g.hO - t / 2, -t - (col.depthTopI + t) / 2); // closed top
  for (const s of col.sections) {
    const y1 = L - s.x1;
    const y2 = L - s.x2;
    // a side: the trapezoid between the flat front (z = -t) and the back at each end of the section
    const side = (part: Wall, x0: number): void => {
      const quad = (x: number): [number, number, number][] => [[x, y1, -t], [x, y1, -t - s.d1], [x, y2, -t - s.d2], [x, y2, -t]];
      out.prisms.push({ band, part, points: [...quad(x0), ...quad(x0 + t)], origin });
    };
    side('left', xl);
    side('right', xr - t);
    // the back: a sloping sheet t thick (along z) between the sides
    const x0 = xl + t;
    const x1 = xr - t;
    const back = (y: number, d: number): [number, number, number][] => [[x0, y, -t - d], [x1, y, -t - d], [x1, y, -t - d - t], [x0, y, -t - d - t]];
    out.prisms.push({ band, part: 'back', points: [...back(y1, s.d1), ...back(y2, s.d2)], origin });
  }
  for (const h of holePositions(c)) {
    (front.holes ??= []).push(holeOf(h, h.cx - g.wO / 2, g.hO / 2 - h.cy));
    out.discs.push({ band, kind: h.kind, part: 'front', center: [cx + h.cx - g.wO / 2, g.hO - h.cy, LIFT], radius: h.r });
    if (h.kind === 'driver') out.drivers.push({ band, flange: [cx + h.cx - g.wO / 2, g.hO - h.cy, 0], dir: [0, 0, -1], radius: h.r, ...mountOf3(h) });
  }
  return -g.dO;
}

/**
 * A tapered box in 3D (plan trapezoid or tower): front baffle face at z = 0 facing +z, the back at -depth, standing on y = 0. Every wall is a
 * hexahedron (a prism with eight corners) or a box; a plan trapezoid's front is a plain holed plate, a tower's is a trapezoid, so its holes
 * are drawn as discs over it. Returns the lowest z.
 */
function taperBoxes(c: Cabinet, band: number, cx: number, t: number, out: Layout3): number {
  const g = c.taper!;
  const F = g.wideO / 2;
  const B = g.narrowO / 2;
  const origin: [number, number, number] = [cx, g.hO / 2, -g.dO / 2];
  type V3 = [number, number, number];
  const prism = (part: Wall, a: V3[], b: V3[]): void => void out.prisms.push({ band, part, points: [...a, ...b], origin });
  const box = (part: Wall | undefined, size: Box3['size'], x: number, y: number, z: number): Box3 => {
    const b: Box3 = { band, kind: 'panel', ...(part ? { part } : {}), size, center: [cx + x, y, z], origin };
    out.boxes.push(b);
    return b;
  };
  let front: Box3 | null = null;
  let towerFront: Prism3 | null = null;
  if (g.axis === 'plan') {
    // half width at depth z (z from 0 at the front to -dO at the back)
    const hw = (z: number): number => F + ((B - F) * -z) / g.dO;
    front = box('front', [g.wideO, g.hO, t], 0, g.hO / 2, -t / 2);
    if (c.outerM) box('baffle2', [g.wideO, g.hO, c.outerM], 0, g.hO / 2, c.outerM / 2).holes = outerHoles3(c, g.wideO, g.hO);
    box('back', [g.narrowO, g.hO, t], 0, g.hO / 2, -g.dO + t / 2);
    const z0 = -t;
    const z1 = -(g.dO - t);
    const flat = (y: number): V3[] => [[cx - hw(z0), y, z0], [cx + hw(z0), y, z0], [cx + hw(z1), y, z1], [cx - hw(z1), y, z1]];
    prism('bottom', flat(0), flat(t));
    prism('top', flat(g.hO - t), flat(g.hO));
    // the side walls: the outer edge runs from the front corner to the back corner; the plate is t thick, inwards
    const len = Math.hypot(F - B, g.dO);
    const nx = g.dO / len; // outward normal (x, z) of the right wall, up to sign
    const nz = (B - F) / len;
    const wall = (sign: 1 | -1): void => {
      const xo = (z: number): number => cx + sign * hw(z);
      // the outer face, then the inner one (t in along the normal): front bottom, back bottom, back top, front top
      const face = (k: number): V3[] => [
        [xo(0) - sign * k * nx, 0, -k * nz],
        [xo(-g.dO) - sign * k * nx, 0, -g.dO - k * nz],
        [xo(-g.dO) - sign * k * nx, g.hO, -g.dO - k * nz],
        [xo(0) - sign * k * nx, g.hO, -k * nz],
      ];
      prism(sign === 1 ? 'right' : 'left', face(0), face(t));
    };
    wall(1);
    wall(-1);
  } else {
    // half width at height y
    const hw = (y: number): number => F + ((B - F) * y) / g.hO;
    const face = (z: number): V3[] => [[cx - F, 0, z], [cx + F, 0, z], [cx + B, g.hO, z], [cx - B, g.hO, z]];
    // the front is a trapezoid plate; its driver and port holes are cut through it by the scene (u across from the bottom left corner, v up)
    towerFront = { band, part: 'front', points: [...face(0), ...face(-t)], holes: [], origin };
    out.prisms.push(towerFront);
    if (c.outerM) out.prisms.push({ band, part: 'baffle2', points: [...face(c.outerM), ...face(0)], holes: outerHoles3(c, g.wideO, g.hO, true), origin });
    out.prisms.push({ band, part: 'back', points: [...face(-g.dO + t), ...face(-g.dO)], origin }); // back, a trapezoid plate like the front
    box('bottom', [g.wideO, t, g.dO - 2 * t], 0, t / 2, -g.dO / 2);
    box('top', [g.narrowO, t, g.dO - 2 * t], 0, g.hO - t / 2, -g.dO / 2);
    const len = Math.hypot(F - B, g.hO);
    const nx = g.hO / len; // outward normal (x, y) of the right wall, up to sign
    const ny = (F - B) / len;
    const wall = (sign: 1 | -1): void => {
      // the outer face, then the inner one (t in along the normal): bottom front, bottom back, top back, top front
      const face = (k: number): V3[] => [
        [cx + sign * hw(0) - sign * k * nx, -k * ny, -t],
        [cx + sign * hw(0) - sign * k * nx, -k * ny, -(g.dO - t)],
        [cx + sign * hw(g.hO) - sign * k * nx, g.hO - k * ny, -(g.dO - t)],
        [cx + sign * hw(g.hO) - sign * k * nx, g.hO - k * ny, -t],
      ];
      prism(sign === 1 ? 'right' : 'left', face(0), face(t));
    };
    wall(1);
    wall(-1);
  }
  // frame braces across the interior: a plan trapezoid's are rectangles as wide as the interior where they sit, a tower's are trapezoids; each has a
  // window of bars BRACE_BAR wide (for a trapezoid the window is the narrow end's width, so it fits everywhere)
  const ref = (k: number): BraceRef => ({ k, at: g.braceAt.map((x) => x / g.dI), dI: g.dI });
  g.braceAt.forEach((d, k) => {
    const zc = -t - d;
    if (g.axis === 'plan') {
      const w = g.braceWidths[k]!;
      const b = box(undefined, [w, g.hI, t], 0, g.hO / 2, zc);
      b.kind = 'brace';
      b.brace = ref(k);
      if (w > 2 * BRACE_BAR && g.hI > 2 * BRACE_BAR) b.holes = [{ u: 0, v: 0, radius: 0, shape: 'rect', w: w - 2 * BRACE_BAR, h: g.hI - 2 * BRACE_BAR }];
    } else {
      const quad = (z: number): V3[] => [[cx - g.wideI / 2, t, z], [cx + g.wideI / 2, t, z], [cx + g.narrowI / 2, g.hO - t, z], [cx - g.narrowI / 2, g.hO - t, z]];
      const brace: Prism3 = { band, points: [...quad(zc), ...quad(zc - t)], origin, kind: 'brace', brace: ref(k) };
      if (g.narrowI > 2 * BRACE_BAR && g.hI > 2 * BRACE_BAR) brace.holes = [{ u: g.wideI / 2, v: g.hI / 2, radius: 0, shape: 'rect', w: g.narrowI - 2 * BRACE_BAR, h: g.hI - 2 * BRACE_BAR }];
      out.prisms.push(brace);
    }
  });
  // chamber partitions lie flat, g.shelfAt[k] below the top of the interior: a trapezoid (plan) or a rectangle as wide as the interior there (tower)
  g.shelfAt.forEach((s, k) => {
    const y = g.hO - t - s;
    if (g.axis === 'plan') {
      const flat = (yy: number): V3[] => [[cx - g.wideI / 2, yy, -t], [cx + g.wideI / 2, yy, -t], [cx + g.narrowI / 2, yy, -(g.dO - t)], [cx - g.narrowI / 2, yy, -(g.dO - t)]];
      const shelf: Prism3 = { band, points: [...flat(y - t / 2), ...flat(y + t / 2)], origin };
      out.prisms.push(shelf);
    } else {
      out.boxes.push({ band, kind: 'divider', size: [g.shelfWidths[k]!, t, g.dI], center: [cx, y, -g.dO / 2], origin });
    }
  });
  const motorOut = c.magnetOut === true;
  for (const h of holePositions(c)) {
    const x = cx + h.cx - g.wideO / 2;
    const y = g.hO - h.cy;
    if (front) (front.holes ??= []).push(holeOf(h, h.cx - g.wideO / 2, g.hO / 2 - h.cy));
    if (towerFront) towerFront.holes!.push(holeOf(h, h.cx, g.hO - h.cy));
    out.discs.push({ band, kind: h.kind, part: 'front', center: [x, y, LIFT], radius: h.r, ...(h.shape === 'rect' ? { shape: 'rect' as const, w: h.w, h: h.h } : {}) });
    if (h.kind === 'driver') out.drivers.push({ band, flange: [x, y, (h.magnetOut ?? motorOut) ? -t : 0], dir: (h.magnetOut ?? motorOut) ? [0, 0, 1] : [0, 0, -1], radius: h.r, ...mountOf3(h) });
  }
  return -g.dO;
}

function cabinetBoxes(c: Cabinet, band: number, cx: number, t: number, z0: number, dividerShares: readonly number[], out: Layout3): number {
  const g = c.geometry;
  const lift = c.facing === 'down' ? (c.clearanceM ?? 0) : 0;
  const cy = g.hO / 2 + lift;
  const cz = z0 - g.dO / 2; // the baffle is the front: z0 is its outer face
  const origin: [number, number, number] = [cx, cy, cz];
  const add = (kind: Box3['kind'], size: Box3['size'], dx: number, dy: number, dz: number, tilt?: number): Box3 => {
    const b: Box3 = { band, kind, size, center: [cx + dx, cy + dy, cz + dz], origin, ...(tilt ? { tilt } : {}) };
    out.boxes.push(b);
    return b;
  };
  const wall = (part: Wall, size: Box3['size'], dx: number, dy: number, dz: number): Box3 => Object.assign(add('panel', size, dx, dy, dz), { part });
  // each wall its own board (1.48); the parts inside are placed from the middle of the inside, which sits off the box's middle when
  // the top and bottom (or the front and back) differ
  const W = c.walls ?? P.sameWalls(t);
  const iy = (W.bottom - W.top) / 2;
  const iz = (W.back - W.front) / 2;
  const addIn = (kind: Box3['kind'], size: Box3['size'], dx: number, dy: number, dz: number, tilt?: number): Box3 => add(kind, size, dx, dy + iy, dz + iz, tilt);
  const between = g.dO - W.front - W.back;
  const frontPlate = wall('front', [g.wO, g.hO, W.front], 0, 0, g.dO / 2 - W.front / 2);
  // a double baffle's outer layer, glued in front with holes the frames sit in (1.20)
  if (c.outerM) wall('baffle2', [g.wO, g.hO, c.outerM], 0, 0, g.dO / 2 + c.outerM / 2).holes = outerHoles3(c, g.wO, g.hO);
  wall('back', [g.wO, g.hO, W.back], 0, 0, -g.dO / 2 + W.back / 2);
  wall('top', [g.wO, W.top, between], 0, g.hO / 2 - W.top / 2, iz);
  const bottomPlate = wall('bottom', [g.wO, W.bottom, between], 0, -g.hO / 2 + W.bottom / 2, iz);
  wall('right', [W.sides, g.hO - W.top - W.bottom, between], g.wO / 2 - W.sides / 2, iy, iz);
  wall('left', [W.sides, g.hO - W.top - W.bottom, between], -g.wO / 2 + W.sides / 2, iy, iz);
  const ti = W.inner;
  // a window brace is a frame: bars BRACE_BAR wide round an opening (solid when the bars would meet)
  const frame: Hole3[] = g.wI > 2 * BRACE_BAR && g.hI > 2 * BRACE_BAR ? [{ u: 0, v: 0, radius: 0, shape: 'rect', w: g.wI - 2 * BRACE_BAR, h: g.hI - 2 * BRACE_BAR }] : [];
  const braceAt = g.braceAt ?? P.braceSpots(g.braces, g.dI, ti);
  braceAt.forEach((d, k) => {
    // braceAt runs back from the inside of the front; the box's z runs forward from its centre
    const b = addIn('brace', [g.wI, g.hI, ti], 0, 0, g.dI / 2 - d);
    b.brace = { k, at: braceAt.map((x) => x / g.dI), dI: g.dI };
    if (frame.length) b.holes = frame;
  });
  for (const share of dividerShares) addIn('divider', [g.wI, g.hI, ti], 0, 0, -g.dI / 2 + g.dI * share);
  // a speaker's chamber shelves lie flat, wI x dI, at the depth the cut list's air shares put them
  for (const fromTop of c.shelves ?? []) addIn('divider', [g.wI, ti, g.dI], 0, g.hI / 2 - fromTop, 0);
  if (c.extraBraces) extraBraces3d(c, ti, addIn, (pts) => out.prisms.push({ band, kind: 'brace', points: pts.map(([x, y, z]) => [cx + x, cy + iy + y, cz + iz + z] as [number, number, number]), origin }), iy);
  // a folded horn's septa: fixed to the front wall (even index) or the back wall, stopping short of the other for the U-turn.
  // A sloped septum (tapered fold) runs from its top height at one wall to its height at the other, so it is tilted about x.
  const fold = c.fold;
  const ch = c.chamber;
  const drop = ch ? ch.heightM + t : 0; // the chamber and its shelf sit above the legs, so the septa measure from lower down
  fold?.septaLength.forEach((len, k) => {
    const front = fold.septaAnchor[k] === 'front';
    const dMid = front ? len / 2 : fold.dI - len / 2; // depth of the plate's middle from the front inner face
    const topMid = fold.septaFrontTop[k]! + ((fold.septaBackTop[k]! - fold.septaFrontTop[k]!) * dMid) / fold.dI;
    add('divider', [g.wI, t, fold.septaSlant[k]!], 0, g.hO / 2 - t - drop - topMid - t / 2, g.dO / 2 - t - dMid, -fold.septaAngle[k]!);
  });
  // the driver's chamber at the top of a folded box: a shelf over the first leg with the opening to it (or the driver's hole), and a back
  // wall when the chamber is shallower than the box
  if (ch) {
    const shelfY = g.hO / 2 - t - ch.heightM - t / 2; // centre, from the middle of the box
    const front = g.dI / 2; // the front inner face, from the middle of the box, along z
    const shelf = add('divider', [g.wI, t, g.dI], 0, shelfY, 0);
    shelf.holeAxis = 'y';
    if (ch.driverOn === 'shelf') shelf.holes = [{ u: 0, v: front - ch.depthM / 2, radius: ch.driverM / 2 }];
    else shelf.holes = [{ u: 0, v: front - ch.throatDepthM / 2, radius: Math.max(g.wI, ch.throatDepthM) / 2, shape: 'rect', w: g.wI, h: ch.throatDepthM }];
    if (ch.depthM < g.dI - 1e-9) add('divider', [g.wI, ch.heightM, t], 0, g.hO / 2 - t - ch.heightM / 2, front - ch.depthM - t / 2);
    if (ch.driverOn === 'shelf') {
      const x = cx;
      const zD = z0 - t - ch.depthM / 2;
      const yBottom = cy + shelfY - t / 2;
      out.discs.push({ band, kind: 'driver', center: [x, yBottom - LIFT, zD], radius: ch.driverM / 2, tilt: Math.PI / 2 });
      out.drivers.push({ band, flange: [x, yBottom + t, zD], dir: [0, 1, 0], radius: ch.driverM / 2 });
    }
  }
  const motorOut = c.magnetOut === true;
  const rect = (h: ReturnType<typeof holePositions>[number]): Pick<Disc3, 'shape' | 'w' | 'h'> => (h.shape === 'rect' ? { shape: 'rect', w: h.w, h: h.h } : {});
  // a straight horn inside its box (1.20): the flare from the mouth in the front baffle back to the throat, the throat chamber gap, the
  // driver board with the driver on its front face firing into the throat, the rear chamber behind it
  const hb = c.hornBox;
  if (hb) {
    // the flare as built: each section's top, bottom and sides, open at the throat and the mouth, the air path empty (1.29)
    let z = z0 - t;
    for (const s of [...hb.sections].reverse()) {
      out.prisms.push(...hornSectionPrisms(band, { ...s, width: hb.widthM }, cx, cy, z - s.sideLen, z, t, origin));
      z -= s.sideLen;
    }
    const boardFront = z0 - t - hb.lengthM - hb.gapM;
    const r = hb.driver.diameterM / 2;
    add('divider', [g.wI, g.hI, t], 0, 0, boardFront - t / 2 - cz).holes = [{ u: 0, v: 0, radius: r }];
    // the sealed can behind the board: its walls where it is narrower or lower than the box
    const canZ = boardFront - t - hb.chamberM / 2 - cz;
    if (hb.canW < g.wI - 1e-9) for (const sx of [-1, 1]) add('divider', [t, hb.canH, hb.chamberM], sx * (hb.canW / 2 + t / 2), 0, canZ);
    if (hb.canH < g.hI - 1e-9) for (const sy of [-1, 1]) add('divider', [hb.canW + (hb.canW < g.wI - 1e-9 ? 2 * t : 0), t, hb.chamberM], 0, sy * (hb.canH / 2 + t / 2), canZ);
    out.discs.push({ band, kind: 'driver', center: [cx, cy, boardFront + LIFT], radius: r });
    out.drivers.push({ band, flange: [cx, cy, boardFront], dir: [0, 0, -1], radius: r, ...(hb.driver.mount ? { mount: hb.driver.mount } : {}) });
  }
  if (c.facing === 'down') {
    // the baffle is the bottom panel: cy runs back from the front edge, the discs lie flat facing the floor
    bottomPlate.holeAxis = 'y';
    for (const h of holePositions(c)) {
      (bottomPlate.holes ??= []).push(holeOf(h, h.cx - g.wO / 2, g.dO / 2 - h.cy));
      out.discs.push({ band, kind: h.kind, part: 'bottom', center: [cx + h.cx - g.wO / 2, lift - LIFT, z0 - h.cy], radius: h.r, tilt: Math.PI / 2, ...rect(h) });
      if (h.kind === 'driver') {
        const mo = h.magnetOut ?? motorOut;
        out.drivers.push({ band, flange: [cx + h.cx - g.wO / 2, lift + (mo ? W.bottom : 0), z0 - h.cy], dir: mo ? [0, -1, 0] : [0, 1, 0], radius: h.r, ...mountOf3(h) });
      }
    }
  } else {
    for (const h of holePositions(c)) {
      (frontPlate.holes ??= []).push(holeOf(h, h.cx - g.wO / 2, g.hO / 2 - h.cy));
      out.discs.push({ band, kind: h.kind, part: 'front', center: [cx + h.cx - g.wO / 2, g.hO - h.cy, z0 + LIFT], radius: h.r, ...rect(h) });
      if (h.kind === 'driver') {
        const mo = h.magnetOut ?? motorOut;
        out.drivers.push({ band, flange: [cx + h.cx - g.wO / 2, g.hO - h.cy, z0 - (mo ? W.front : 0)], dir: mo ? [0, 0, 1] : [0, 0, -1], radius: h.r, ...mountOf3(h) });
      }
    }
  }
  return cz;
}

/** Where a point on a holed plate lies in its hole axes (u, v), as the scene cuts them and inBox and inPrism read them. */
function plateUV(pl: Box3 | Prism3, p: V): [number, number] {
  if ('size' in pl) {
    const q = sub(p, pl.center);
    return pl.holeAxis === 'y' ? [q[0], q[2]] : pl.holeAxis === 'x' ? [q[2], q[1]] : [q[0], q[1]];
  }
  const o = pl.points[0]!;
  const eu = unit(sub(pl.points[1]!, o));
  const e3 = sub(pl.points[3]!, o);
  const ev = unit(sub(e3, scale(eu, dot(e3, eu))));
  return [dot(sub(p, o), eu), dot(sub(p, o), ev)];
}

/**
 * The holes of a cabinet's walls other than its baffle (1.46): the back wall's (push-pull drivers, rear ports) and those of drivers put on
 * another wall by hand, each cut through that wall's plate (found among the parts added since `from`), with its marker and its driver. The
 * baffle's drivers get their pick handles here too. `at` is where the cabinet's local origin (front face, centre line, underside) lands.
 */
function otherWalls(c: Cabinet, band: number, at: V, t: number, out: Layout3, from: { boxes: number; prisms: number; discs: number }, fixed: boolean, ports: readonly PortSpec[] = []): void {
  const frames = wallFrames(c, t);
  const home = baffleWall(c);
  const walls = fixed || driverFixed(c) ? [] : (Object.keys(frames) as DriverWall[]);
  const refOf = (f: WallFrame, h: HolePos): DriverRef | undefined =>
    h.kind === 'driver' && h.dk !== undefined ? { k: h.dk, wall: f.wall, dx: h.at?.dx ?? 0, dy: h.at?.dy ?? 0, eu: f.eu, ev: f.ev, walls, passive: !h.mount } : undefined;
  const motorOut = c.magnetOut === true;
  for (const { wall, holes } of wallsWithHoles(c)) {
    const f = frames[wall];
    if (!f) continue;
    if (wall === home) {
      // the baffle's holes are drawn by the shape; its driver markers (in the same order) get their pick handles
      const discs = out.discs.slice(from.discs).filter((d) => d.part === wall && d.kind === 'driver');
      holes.filter((h) => h.kind === 'driver').forEach((h, i) => {
        const r = refOf(f, h);
        if (discs[i] && r) discs[i].driver = r;
      });
      continue;
    }
    const plate = [...out.boxes.slice(from.boxes), ...out.prisms.slice(from.prisms)].find((x) => x.part === wall && (x.kind ?? 'panel') === 'panel');
    if (plate && 'size' in plate && !plate.holeAxis) plate.holeAxis = Math.abs(f.n[1]) > 0.5 ? 'y' : Math.abs(f.n[0]) > 0.5 ? 'x' : 'z';
    for (const h of holes) {
      const p = add3(at, wallPoint(f, h.cx, h.cy));
      if (plate) {
        const [u, v] = plateUV(plate, p);
        (plate.holes ??= []).push(holeOf(h, u, v));
      }
      const r = refOf(f, h);
      out.discs.push({ band, kind: h.kind, part: wall, center: add3(p, scale(f.n, LIFT)), radius: h.r, normal: f.n, across: f.eu, ...(h.shape === 'rect' ? { shape: 'rect' as const, w: h.w, h: h.h } : {}), ...(r ? { driver: r } : {}) });
      if (h.kind === 'driver') {
        const mo = h.magnetOut ?? motorOut;
        out.drivers.push({ band, flange: mo ? add3(p, scale(f.n, -t)) : p, dir: mo ? f.n : scale(f.n, -1), radius: h.r, ...mountOf3(h) });
      }
      // a port put on this wall (1.47): its tube runs from the outer face into the box, as deep as the box is behind the wall (the back's are drawn with the shape)
      const pt = h.kind === 'port' && wall !== 'back' && h.pk !== undefined ? ports[h.pk] : undefined;
      if (pt) out.tubes.push({ band, port: portRef(c, pt, h, h.pk!, wall, t), center: p, radius: pt.diameterM / 2, length: Math.min(pt.lengthM, depthBehind(c, f) + t), dir: scale(f.n, -1), across: f.eu, ...rectOf(pt, h, t, true) });
    }
  }
}

/** What the 3D view shows: the whole system, or one cabinet (`band`, and `cab` its index in the band's cabinets). */
export interface View3 {
  id: string;
  label: string;
  band?: number;
  cab?: number;
}

/**
 * The views to pick from: the whole system, then each different cabinet once. Identical cabinets of a band collapse into one
 * view, labelled with how many of it the system has (times the band's count).
 */
export function views3d(v: BuildView): View3[] {
  const out: View3[] = [{ id: 'system', label: 'Whole system' }];
  v.bands.forEach((b, band) => {
    const groups = new Map<string, { cab: number; n: number }>();
    b.cabinets.forEach((c, cab) => {
      const key = JSON.stringify({ ...c, title: '' });
      const g = groups.get(key);
      if (g) g.n++;
      else groups.set(key, { cab, n: 1 });
    });
    for (const { cab, n } of groups.values()) {
      const total = n * Math.max(b.count, 1);
      const name = groups.size > 1 ? `${b.name}: ${b.cabinets[cab]!.title}` : b.name;
      out.push({ id: `${band}:${cab}`, label: total > 1 ? `${name} (x${total})` : name, band, cab });
    }
  });
  return out;
}

/**
 * One cabinet per cabinet of each band, side by side, bottoms on y = 0. A horn's sections follow its chambers along +z
 * from the front of the first chamber, `width` wide, centred on the chamber. With a single-cabinet `view`, only that cabinet.
 */
export function layout3d(v: BuildView, p: Project, view?: View3): Layout3 {
  const t = p.shop.thicknessMm / 1000;
  const out: Layout3 = { boxes: [], discs: [], tubes: [], drivers: [], prisms: [], extent: [0, 0, 0] };
  let x = 0;
  let maxY = 0;
  let minZ = 0;
  let maxZ = 0;
  v.bands.forEach((b, band) => {
    if (view?.band !== undefined && view.band !== band) return;
    // an isobaric pair or a horn keeps its drivers where the design puts them (computeBuild says so)
    const des0 = p.kind === 'speaker' ? null : p.kind === 'car' ? p.car.design : p.bands[band]?.design;
    const fixed = !!b.horn || (p.kind === 'speaker' ? p.speaker.slots.some((s) => isIso(s.design)) : !!des0 && isIso(des0));
    b.cabinets.forEach((c, i) => {
      if (view?.cab !== undefined && view.cab !== i) return;
      const g = c.geometry;
      const cx = x + g.wO / 2;
      const from = { boxes: out.boxes.length, prisms: out.prisms.length, discs: out.discs.length };
      const others = (lift = 0): void => otherWalls(c, band, [cx, lift, 0], t, out, from, fixed, i === 0 ? b.ports : []);
      if (c.column) {
        const zMin = columnBoxes(c, band, cx, t, out);
        others();
        x += g.wO;
        maxY = Math.max(maxY, g.hO);
        minZ = Math.min(minZ, zMin);
        maxZ = Math.max(maxZ, 0);
        return;
      }
      if (c.taper) {
        const zMin = taperBoxes(c, band, cx, t, out);
        others();
        if (i === 0) {
          for (const { h: port, k } of portsOf(c)) {
            const pt = b.ports[k];
            if (!pt) continue;
            out.tubes.push({ band, port: portRef(c, pt, port, k, 'front', t), center: [cx + port.cx - c.taper!.wideO / 2, c.taper!.hO - port.cy, 0], radius: pt.diameterM / 2, length: Math.min(pt.lengthM, c.taper!.dI), ...rectOf(pt, port, t) });
          }
          const tp = c.taper;
          const rearW = tp.axis === 'plan' ? tp.narrowO : tp.wideO;
          rearTubes(c, b.ports, band, (h) => cx + rearW / 2 - h, (h) => tp.hO - h, -tp.dO, tp.dI, t, out);
        }
        x += c.taper.wideO;
        maxY = Math.max(maxY, c.taper.hO);
        minZ = Math.min(minZ, zMin);
        maxZ = Math.max(maxZ, 0);
        return;
      }
      if (c.wedge) {
        const zMin = wedgeBoxes(c, band, cx, t, out);
        others();
        if (i === 0) {
          const w = c.wedge;
          const delta = w.dBottomI - w.dTopI;
          portsOf(c).forEach(({ h: port, k: j }) => {
            const pt = b.ports[j];
            if (!pt) return;
            const y = w.hO - (port.cy * w.hO) / w.slantO;
            const z = (-delta * y) / w.hO;
            const x0 = cx + port.cx - g.wO / 2;
            if (pt.shape === 'rect' && pt.onWall && !pt.vertical) {
              // a slot on the bottom lies level on the bottom panel (1.30): its front starts where its top meets the slope, nothing pokes out
              const h = (port.h * w.hO) / w.slantO;
              const back = (h / 2) * (delta / w.hO);
              out.tubes.push({ band, port: portRef(c, pt, port, j, 'front', t), center: [x0, y, z - back], radius: pt.diameterM / 2, length: Math.min(pt.lengthM, wedgePortRoom(w, port.cy, t, true) - back), rect: { w: port.w, h, t, against: 'bottom' } });
              return;
            }
            // any other port runs square to the sloping baffle, as its hole does (1.30)
            out.tubes.push({ band, port: portRef(c, pt, port, j, 'front', t), center: [x0, y, z], radius: pt.diameterM / 2, length: Math.min(pt.lengthM, wedgePortRoom(w, port.cy, t)), tilt: -Math.atan2(delta, w.hO), ...rectOf(pt, port, t) });
          });
        }
        x += g.wO;
        maxY = Math.max(maxY, c.wedge.hO);
        minZ = Math.min(minZ, zMin);
        maxZ = Math.max(maxZ, 0);
        return;
      }
      // depth shares, from the back, of the dividers of a band-pass box: the rear chamber's, and (8th order) the inner front chamber's too
      // the PA band's box, or the car sub's (the volumes are only compared with each other, so their sharing out among the subs does not matter)
      const des = p.kind === 'car' ? p.car.design : p.bands[band]!.design;
      const boxed = (p.kind === 'system' || p.kind === 'car') && b.cabinets.length === 1;
      const split = boxed && (des.type === 'bandpass' || des.type === 'bandpass6') ? [des.volumeL, des.frontVolumeL] : boxed && des.type === 'bandpass8' ? [des.volumeL, des.bp8.innerVolumeL, des.frontVolumeL] : [];
      const total = split.reduce((a, v) => a + v, 0);
      const shares = split.slice(0, -1).map((_, k) => split.slice(0, k + 1).reduce((a, v) => a + v, 0) / total);
      const cz = cabinetBoxes(c, band, cx, t, 0, shares, out);
      others(c.facing === 'down' ? (c.clearanceM ?? 0) : 0);
      if (i === 0) {
        const down = c.facing === 'down';
        const lift = down ? (c.clearanceM ?? 0) : 0;
        for (const { h: port, k: j } of portsOf(c)) {
          const pt = b.ports[j];
          if (!pt) continue;
          const rect = rectOf(pt, port, t);
          const length = Math.min(pt.lengthM, down ? g.hI : g.dI);
          if (down) out.tubes.push({ band, port: portRef(c, pt, port, j, 'bottom', t), center: [cx + port.cx - g.wO / 2, lift, -port.cy], radius: pt.diameterM / 2, length, axis: 'y', ...rect });
          else out.tubes.push({ band, port: portRef(c, pt, port, j, 'front', t), center: [cx + port.cx - g.wO / 2, g.hO - port.cy, 0], radius: pt.diameterM / 2, length, ...rect });
        }
        rearTubes(c, b.ports, band, (h) => cx + g.wO / 2 - h, (h) => (down ? lift : 0) + g.hO - h, -g.dO, g.dI, t, out);
      }
      x += g.wO;
      maxY = Math.max(maxY, g.hO + (c.facing === 'down' ? (c.clearanceM ?? 0) : 0));
      minZ = Math.min(minZ, cz - g.dO / 2);
      maxZ = Math.max(maxZ, 0);
    });
    x += GAP;
  });
  isoTwins(p, out, t);
  out.extent = [Math.max(x - GAP, 0), maxY, maxZ - minZ];
  return out;
}

/**
 * The other brace kinds in 3D (1.33), in the box's own axes from its centre (z forward, the inside of the front at dI / 2), each at its
 * own size. Shelves and dowels (round) fill the depth behind the drivers' reach; ribs and blocks go on the sides, alternating; corner
 * braces are right-triangle prisms in the upright corners; a magnet support runs from the back wall to each driver's motor, on its axis.
 */
function extraBraces3d(c: Cabinet, t: number, add: (kind: Box3['kind'], size: Box3['size'], dx: number, dy: number, dz: number) => Box3, prism: (pts: [number, number, number][]) => void, iy = 0): void {
  const g = c.geometry;
  const { items, reachM } = c.extraBraces!;
  const room = P.magnetBarLength(g.dI, reachM);
  const backZ = -g.dI / 2;
  const spread = (k: number, n: number, from: number, len: number): number => from + (len * (k + 1)) / (n + 1);
  for (const b of items) {
    const n = b.count;
    const s = P.braceSize(b);
    for (let k = 0; k < n; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      if (b.kind === 'shelf' && room > 0) {
        const sh = add('brace', [g.wI, t, room], 0, spread(k, n, -g.hI / 2, g.hI), backZ + room / 2);
        sh.holeAxis = 'y';
        const f = Math.sqrt(s);
        sh.holes = [{ u: 0, v: 0, radius: 0, shape: 'rect', w: g.wI * f, h: room * f }];
      }
      if (b.kind === 'dowel' && room > 0) add('brace', [g.wI, s, s], 0, side * (g.hI / 4), spread(Math.floor(k / 2), Math.ceil(n / 2), backZ, room)).round = true;
      if (b.kind === 'rib') add('brace', [t, g.hI, s], side * (g.wI / 2 - t / 2), 0, spread(Math.floor(k / 2), Math.ceil(n / 2), -g.dI / 2, g.dI));
      if (b.kind === 'block') add('brace', [t, s, s], side * (g.wI / 2 - t / 2), 0, spread(Math.floor(k / 2), Math.ceil(n / 2), -g.dI / 2, g.dI));
      if (b.kind === 'corner') {
        // the right angle in the corner, the legs along the side wall (z) and the front or back wall (x)
        const zs = k % 4 < 2 ? -1 : 1;
        const x0 = side * (g.wI / 2);
        const z0 = zs * (g.dI / 2);
        const tri = (y: number): [number, number, number][] => [[x0, y, z0], [x0, y, z0], [x0 - side * s, y, z0], [x0, y, z0 - zs * s]];
        prism([...tri(-g.hI / 2), ...tri(g.hI / 2)]);
      }
    }
    if (b.kind === 'magnet' && room > 0 && c.facing !== 'down') {
      holePositions(c)
        .filter((h) => h.kind === 'driver')
        .slice(0, n)
        .forEach((h) => add('brace', [t, s, room], h.cx - g.wO / 2, g.hO / 2 - h.cy - iy, backZ + room / 2));
    }
  }
}

/**
 * Isobaric pairs in 3D (1.32): each driver of a PA band or car sub with Isobaric on gets its twin. Clamshell: on the same flange, facing
 * it, its motor out. Magnet to magnet: motor against motor, facing the other way. Tunnel: one board behind, facing the same way, inside a
 * square tunnel as the cut list cuts it (drawn when the driver fires along an axis; a wedge's tilted driver gets the twin only). A home
 * speaker's drivers are its arrangement's slots in baffle order, top to bottom, so each one takes its own slot's design.
 */
function isoTwins(p: Project, out: Layout3, t: number): void {
  const speakerSlots = p.kind === 'speaker' ? arrangementOf(p.speaker.arrangement).layout.map((k) => p.speaker.slots[k]?.design) : [];
  let si = 0;
  for (const dr of out.drivers.slice()) {
    const des = p.kind === 'car' ? (dr.band === 0 ? p.car.design : undefined) : p.kind === 'system' ? p.bands[dr.band]?.design : dr.mount ? speakerSlots[si++] : undefined;
    if (!dr.mount || !des || !isIso(des) || Math.abs(dr.radius - designMount(des).cutoutM / 2) > 1e-9) continue;
    const m = dr.mount;
    const at = (s: number): [number, number, number] => [dr.flange[0] + dr.dir[0] * s, dr.flange[1] + dr.dir[1] * s, dr.flange[2] + dr.dir[2] * s];
    const back: [number, number, number] = [-dr.dir[0], -dr.dir[1], -dr.dir[2]];
    if (des.iso.mount === 'clamshell') out.drivers.push({ ...dr, dir: back });
    else if (des.iso.mount === 'magnets') out.drivers.push({ ...dr, flange: at(2 * m.depthM), dir: back });
    else {
      const len = m.depthM + ISO_TUNNEL_GAP;
      out.drivers.push({ ...dr, flange: at(t + len) });
      const k = [0, 1, 2].find((i) => Math.abs(Math.abs(dr.dir[i]!) - 1) < 1e-9);
      if (k === undefined || k === 0) continue;
      // the tunnel: across it the scene's x and the other of y / z; along it the driver's axis k
      const a = m.outsideM;
      const o = k === 2 ? 1 : 2;
      const box = (size: [number, number, number], s: number, dx: number, dO: number, holes?: Hole3[]): void => {
        const c = at(s);
        c[0] += dx;
        c[o] += dO;
        const sz: [number, number, number] = [size[0], 0, 0];
        sz[o] = size[1];
        sz[k] = size[2];
        out.boxes.push({ band: dr.band, kind: 'divider', size: sz, center: c, origin: c, ...(holes ? { holes, holeAxis: k === 2 ? 'z' : 'y' } : {}) });
      };
      const mid = t + len / 2;
      box([a + 2 * t, t, len], mid, 0, a / 2 + t / 2);
      box([a + 2 * t, t, len], mid, 0, -a / 2 - t / 2);
      box([t, a, len], mid, a / 2 + t / 2, 0);
      box([t, a, len], mid, -a / 2 - t / 2, 0);
      box([a + 2 * t, a + 2 * t, t], t + len + t / 2, 0, 0, [{ u: 0, v: 0, radius: m.cutoutM / 2 }]);
    }
  }
}

// ---- clearance: does a driver's body reach into a wall, a brace, a divider, a port or another driver? ----

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const add3 = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: V): V => scale(a, 1 / (Math.hypot(...a) || 1));

export { MOTOR_CLEAR_M };
/** Axial step of the body samples, m. */
const STEP_M = 0.004;
const EPS = 1e-6;

/**
 * The radius of a driver's body at a distance s behind its flange: the basket at the cut-out (a hair inside it, so it never grazes
 * its own hole) for the first 15 % of the depth, narrowing to the motor by half the depth, then the motor to the back.
 */
export function bodyRadius(m: Mount, s: number): number {
  const cut = (m.cutoutM / 2) * 0.97;
  const motor = m.motorM / 2;
  if (s <= 0.15 * m.depthM) return cut;
  if (s >= 0.5 * m.depthM) return motor;
  return cut + ((motor - cut) * (s - 0.15 * m.depthM)) / (0.35 * m.depthM);
}

function inHoles(holes: readonly Hole3[] | undefined, u: number, v: number): boolean {
  return (holes ?? []).some((h) => (h.shape === 'rect' ? Math.abs(u - h.u) <= h.w! / 2 + EPS && Math.abs(v - h.v) <= h.h! / 2 + EPS : Math.hypot(u - h.u, v - h.v) <= h.radius + EPS));
}

/** A point inside a box's solid (its holes are air). */
export function inBox(b: Box3, p: V): boolean {
  let [x, y, z] = sub(p, b.center);
  if (b.tilt) {
    const c = Math.cos(-b.tilt);
    const s = Math.sin(-b.tilt);
    [y, z] = [y * c - z * s, y * s + z * c];
  }
  const [w, h, d] = b.size;
  if (b.round) return Math.abs(x) <= w / 2 - EPS && Math.hypot(y, z) <= h / 2 - EPS;
  if (Math.abs(x) > w / 2 - EPS || Math.abs(y) > h / 2 - EPS || Math.abs(z) > d / 2 - EPS) return false;
  return !(b.holeAxis === 'y' ? inHoles(b.holes, x, z) : b.holeAxis === 'x' ? inHoles(b.holes, z, y) : inHoles(b.holes, x, y));
}

const FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] as const;
/** A point inside a prism (a convex eight-cornered plate or wall); a holed plate's holes are air, measured on its first face. */
export function inPrism(pr: Prism3, p: V): boolean {
  const pts = pr.points as V[];
  const mid = scale(pts.reduce(add3, [0, 0, 0] as V), 1 / pts.length);
  for (const f of FACES) {
    const a = pts[f[0]]!;
    let n = cross(sub(pts[f[1]]!, a), sub(pts[f[3]]!, a));
    if (Math.hypot(...n) < 1e-12) n = cross(sub(pts[f[2]]!, a), sub(pts[f[3]]!, a)); // a face whose first edge has no length
    if (dot(n, sub(mid, a)) > 0) n = scale(n, -1); // point it outwards
    if (dot(n, sub(p, a)) > EPS * Math.hypot(...n)) return false;
  }
  if (!pr.holes?.length) return true;
  const o = pts[0]!;
  const eu = unit(sub(pts[1]!, o));
  const ev3 = sub(pts[3]!, o);
  const ev = unit(sub(ev3, scale(eu, dot(ev3, eu))));
  const q = sub(p, o);
  return !inHoles(pr.holes, dot(q, eu), dot(q, ev));
}

/** A point inside a port tube (counted solid: a motor in a port blocks it as surely as one in a wall); a rectangular duct out to its panels' outer faces. */
export function inTube(t: Tube3, p: V): boolean {
  const q0 = sub(p, t.center);
  if (t.dir && t.across) {
    // a port on another wall (1.47): along its own direction, across its opening
    const along = dot(q0, t.dir);
    if (along < -EPS || along > t.length + EPS) return false;
    const a = dot(q0, t.across);
    const b = dot(q0, cross(t.dir, t.across));
    return t.rect ? Math.abs(a) <= t.rect.w / 2 + t.rect.t + EPS && Math.abs(b) <= t.rect.h / 2 + t.rect.t + EPS : Math.hypot(a, b) <= t.radius + EPS;
  }
  // undo the tilt about x, so the tube runs along -z again
  const [c, s] = [Math.cos(t.tilt ?? 0), Math.sin(t.tilt ?? 0)];
  const q: V = [q0[0], c * q0[1] + s * q0[2], -s * q0[1] + c * q0[2]];
  const along = t.axis === 'y' ? q[1] : t.forward ? q[2] : -q[2];
  if (along < -EPS || along > t.length + EPS) return false;
  const [a, b] = t.axis === 'y' ? [q[0], q[2]] : [q[0], q[1]];
  return t.rect ? Math.abs(a) <= t.rect.w / 2 + t.rect.t + EPS && Math.abs(b) <= t.rect.h / 2 + t.rect.t + EPS : Math.hypot(a, b) <= t.radius + EPS;
}

/** A point inside another driver's body. */
function inDriver(d: Driver3, p: V): boolean {
  if (!d.mount) return false;
  const q = sub(p, d.flange);
  const s = dot(q, d.dir);
  if (s < 0 || s > d.mount.depthM) return false;
  return Math.hypot(...sub(q, scale(d.dir, s))) <= bodyRadius(d.mount, s);
}

export interface Clash {
  /** Index of the driver in layout.drivers, and its band. */
  driver: number;
  band: number;
  what: 'wall' | 'brace' | 'divider' | 'port' | 'driver';
  /** What it hits: the list and the index in it, so the 3D view can colour it. */
  target: { list: 'boxes' | 'prisms' | 'tubes' | 'drivers'; i: number };
  /** How much more room the driver needs behind the baffle (its depth plus MOTOR_CLEAR_M, less the depth of the first contact), m. */
  shortM: number;
}

/** Sample points of a driver's body from s = 0 at the flange to its depth plus the motor clearance, nearest the flange first. */
function bodySamples(d: Driver3): { s: number; p: V }[] {
  const m = d.mount!;
  const dir = unit(d.dir);
  const e1 = unit(Math.abs(dir[0]) < 0.9 ? cross(dir, [1, 0, 0]) : cross(dir, [0, 1, 0]));
  const e2 = cross(dir, e1);
  const end = m.depthM + MOTOR_CLEAR_M;
  const out: { s: number; p: V }[] = [];
  for (let s = STEP_M; s <= end + 1e-9; s += STEP_M) {
    const r = bodyRadius(m, Math.min(s, m.depthM));
    const c = add3(d.flange, scale(dir, s));
    out.push({ s, p: c });
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      out.push({ s, p: add3(c, add3(scale(e1, r * Math.cos(a)), scale(e2, r * Math.sin(a)))) });
    }
  }
  return out;
}

/**
 * Every place a driver's body (basket and motor, plus MOTOR_CLEAR_M behind it) reaches into the cabinet: walls, braces, dividers,
 * port tubes and the other drivers. One clash per driver and thing hit, with the shortfall measured from the first contact. Passive
 * radiators (no mount) are not checked. Drivers mounted with the motor outside are checked the same way, so they clash only with
 * what is outside the box.
 */
export function clearances(layout: Layout3): Clash[] {
  const out: Clash[] = [];
  layout.drivers.forEach((d, i) => {
    if (!d.mount) return;
    const end = d.mount.depthM + MOTOR_CLEAR_M;
    const first = new Map<string, Clash>();
    for (const { s, p } of bodySamples(d)) {
      const hit = (what: Clash['what'], list: Clash['target']['list'], j: number): void => {
        const key = `${list}${j}`;
        if (!first.has(key)) first.set(key, { driver: i, band: d.band, what, target: { list, i: j }, shortM: end - s + STEP_M });
      };
      layout.boxes.forEach((b, j) => inBox(b, p) && hit(b.kind === 'panel' ? 'wall' : b.kind, 'boxes', j));
      layout.prisms.forEach((pr, j) => inPrism(pr, p) && hit(pr.kind === 'brace' ? 'brace' : 'wall', 'prisms', j));
      layout.tubes.forEach((t, j) => inTube(t, p) && hit('port', 'tubes', j));
      layout.drivers.forEach((o, j) => j !== i && inDriver(o, p) && hit('driver', 'drivers', j));
    }
    out.push(...first.values());
  });
  return out;
}

const HINT: Record<Clash['what'], string> = {
  wall: 'make the box deeper or pick a shallower driver',
  brace: 'move the brace, open its window or leave it out',
  divider: 'move the divider or make the chamber deeper',
  port: 'move or shorten the port, or put it on another wall',
  driver: 'space the drivers further apart or mount one the other way round',
};

/** One warning per clash, naming the band, which of its drivers, what it hits, how much room is missing and what to change. */
export function clashWarnings(clashes: readonly Clash[], layout: Layout3, bandNames: readonly string[], u: Units): string[] {
  const nth = (i: number): number => layout.drivers.slice(0, i + 1).filter((d) => d.band === layout.drivers[i]!.band).length;
  return clashes.map((c) => {
    const est = layout.drivers[c.driver]!.mount?.estimated ? ' (its size is estimated; enter the depth, outside diameter and cut-out in the driver database for an exact check)' : '';
    const room = `${formatLength(c.shortM * 1000, u)} ${u}`;
    return `${bandNames[c.band] ?? 'Box'}: driver ${nth(c.driver)} hits a ${c.what === 'driver' ? 'neighbouring driver' : c.what === 'wall' ? 'cabinet wall' : c.what}, about ${room} short of room behind it, keeping ${formatLength(MOTOR_CLEAR_M * 1000, u)} ${u} clear of the motor; ${HINT[c.what]}${est}.`;
  });
}
