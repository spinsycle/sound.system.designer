// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// What a user chooses about the physical build: wall material, sheet size, box shape, bracing. Pure data and clamping.
import * as P from '@soundsystemdesigner/physics';
import type { Range } from './model';
import { DRIVER_WALLS, type DriverWall } from './walls';
import { num } from './units';

/** The shape of a box: rectangular, or tapered (the side walls angle in over the depth, or lean in over the height: a tower). */
export type BoxShape = 'box' | 'trapezoid' | 'tower';
export const BOX_SHAPES: readonly { id: BoxShape; label: string }[] = [
  { id: 'box', label: 'Rectangular' },
  { id: 'trapezoid', label: 'Trapezoid: wide front, narrow back' },
  { id: 'tower', label: 'Tapered tower: wide bottom, narrow top' },
];
/** Narrow end over wide end of a tapered box. */
export const TAPER_RANGE: Range = { label: 'Narrow end over wide end', unit: '', min: 0.3, max: 1, linear: true };
export const DEFAULT_TAPER = 0.7;

/** How the box is shaped and braced; one per band. Interior proportions width : height : depth (the wide end's width for a tapered box). */
export interface BuildOpts {
  rw: number;
  rh: number;
  rd: number;
  brace: P.Brace;
  /** Absent means rectangular. */
  shape?: BoxShape;
  /** Narrow end over wide end of a tapered box (absent: the default). */
  taper?: number;
  /**
   * A second front baffle glued over the first (1.20): the drivers mount on the inner one and the outer one has holes the size of
   * their frames, so the rings sit flush. `outerMm` is its thickness; 0 is the wall material's.
   */
  doubleBaffle?: boolean;
  outerMm?: number;
  /** Braces placed by hand (1.25): each one's share of the interior depth behind the front. Absent, or not one per brace: placed automatically. */
  braceAt?: number[];
  /** Ports moved by hand (1.26): each front port's offset from where the app puts it, cm (across to the right, down the baffle). */
  portAt?: PortOffset[];
  /** More brace kinds (1.33), mixed with the window frames of `brace`: shelf, dowel, rib, corner, block, magnet support. Rectangular boxes only. */
  extraBraces?: P.BraceItem[];
  /** Drivers placed by hand (1.46): per driver of one cabinet (passive radiators too), the wall it goes on and its offset there. */
  driverAt?: DriverAt[];
  /** Board per panel (1.48), mm: a wall left out is the project's wall material. Rectangular boxes and the car wedge. */
  wallMm?: WallMm;
  /**
   * A PA band's baffle in the system sum (1.51): absent, half space (a box on the ground or in a stack, as before); 'diffraction', a
   * free-standing box (a top on a pole) with the edge diffraction from where its drivers sit; 'step', the width-only shelf.
   */
  baffle?: 'diffraction' | 'step';
}

/** The panels that can take their own board (1.48). */
export type WallKey = keyof P.BoxWalls;
export type WallMm = Partial<Record<WallKey, number>>;
export const WALL_KEYS: readonly { id: WallKey; label: string }[] = [
  { id: 'front', label: 'Front baffle' },
  { id: 'back', label: 'Back' },
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
  { id: 'sides', label: 'Sides' },
  { id: 'inner', label: 'Braces, dividers, shelves' },
];

/** Stored boards per panel: known panels, each clamped to the wall thickness range; none: absent (every panel the wall material). */
export const sanitizeWallMm = (v: unknown): { wallMm?: WallMm } => {
  if (!v || typeof v !== 'object') return {};
  const out: WallMm = {};
  for (const { id } of WALL_KEYS) {
    const x = (v as Record<string, unknown>)[id];
    if (typeof x === 'number' && Number.isFinite(x) && x > 0) out[id] = P.clamp(x, SHOP_RANGES.thicknessMm.min, SHOP_RANGES.thicknessMm.max);
  }
  return Object.keys(out).length ? { wallMm: out } : {};
};

/** Each wall's board, m, from the boards set per panel and the wall material `tM` (m); undefined when no panel has its own (one board, as before 1.48). */
export const boxWallsOf = (o: { wallMm?: WallMm }, tM: number): P.BoxWalls | undefined => {
  const w = o.wallMm;
  if (!w || !WALL_KEYS.some((k) => w[k.id] !== undefined)) return undefined;
  const of = (k: WallKey): number => (w[k] !== undefined ? w[k]! / 1000 : tM);
  return { front: of('front'), back: of('back'), top: of('top'), bottom: of('bottom'), sides: of('sides'), inner: of('inner') };
};

/** The baffle's board plus a double baffle's outer layer, m: what a front port runs through before it is inside the box. A baffle facing down is the bottom. */
export const baffleDepthOf = (o: { wallMm?: WallMm; doubleBaffle?: boolean; outerMm?: number }, wallMm: number, down = false): number =>
  (o.wallMm?.[down ? 'bottom' : 'front'] ?? wallMm) / 1000 + outerOf(o, wallMm);

/**
 * A port moved by hand: cm across (right) and down its wall from its automatic place there. `wall` (1.47): the wall it is on, absent the one
 * the app puts it on; on another wall it starts centred, as seen from outside that wall.
 */
export interface PortOffset {
  wall?: DriverWall;
  dxCm: number;
  dyCm: number;
}

/**
 * A driver placed by hand (1.46): the wall it is mounted on (absent: the one the app puts it on) and cm across and down that wall, as seen
 * from outside it, from where the app puts it there.
 */
export interface DriverAt {
  wall?: DriverWall;
  dxCm: number;
  dyCm: number;
}

/** Stored driver places: one to forty, each a known wall (or none) and two numbers within 5 m, else none (every driver where the app puts it). */
export const sanitizeDriverAt = (v: unknown): { driverAt?: DriverAt[] } => {
  const ok = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) <= 500;
  if (!Array.isArray(v) || v.length < 1 || v.length > 40) return {};
  const out = v.map((o) => {
    if (!o || typeof o !== 'object') return null;
    const d = o as DriverAt;
    if (!ok(d.dxCm) || !ok(d.dyCm)) return null;
    return { ...(DRIVER_WALLS.includes(d.wall as DriverWall) ? { wall: d.wall } : {}), dxCm: d.dxCm, dyCm: d.dyCm };
  });
  return out.every((o) => o !== null) ? { driverAt: out as DriverAt[] } : {};
};

/** Thickness of the outer baffle when it is not the wall's own. */
export const OUTER_RANGE: Range = { label: 'Outer baffle thickness', unit: 'mm', min: 1.5, max: 50, linear: true };
/** The outer baffle's thickness, m: 0 without a double baffle, the wall's when none is set. */
export const outerOf = (o: { doubleBaffle?: boolean; outerMm?: number }, wallMm: number): number => (o.doubleBaffle ? (o.outerMm || wallMm) / 1000 : 0);
/** Stored brace places: one to twenty shares of the depth strictly between 0 and 1, else none (placed automatically). */
export const sanitizeBraceAt = (v: unknown): { braceAt?: number[] } =>
  Array.isArray(v) && v.length >= 1 && v.length <= 20 && v.every((x) => typeof x === 'number' && x > 0 && x < 1) ? { braceAt: [...(v as number[])] } : {};

/** Stored port offsets: one to twenty, each two numbers within 5 m, else none (every port where the app puts it). */
export const sanitizePortAt = (v: unknown): { portAt?: PortOffset[] } => {
  const ok = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) <= 500;
  if (!Array.isArray(v) || v.length < 1 || v.length > 20) return {};
  const out = v.map((o) => {
    if (!o || typeof o !== 'object') return null;
    const d = o as PortOffset;
    return ok(d.dxCm) && ok(d.dyCm) ? { ...(DRIVER_WALLS.includes(d.wall as DriverWall) ? { wall: d.wall } : {}), dxCm: d.dxCm, dyCm: d.dyCm } : null;
  });
  return out.every((o) => o !== null) ? { portAt: out as PortOffset[] } : {};
};

/** Stored extra braces (1.33): known kinds with a whole count of 1 to the most, one entry per kind, a size within its range when given; none: absent. */
export const sanitizeExtraBraces = (v: unknown): { extraBraces?: P.BraceItem[] } => {
  if (!Array.isArray(v)) return {};
  const out: P.BraceItem[] = [];
  for (const o of v) {
    const k = o && typeof o === 'object' ? (o as P.BraceItem).kind : undefined;
    const n = o && typeof o === 'object' ? (o as P.BraceItem).count : undefined;
    if (P.EXTRA_BRACES.some((b) => b.id === k) && typeof n === 'number' && Number.isFinite(n) && !out.some((b) => b.kind === k)) {
      const count = Math.round(P.clamp(n, 0, P.EXTRA_BRACE_MAX));
      const sz = (o as P.BraceItem).size;
      const r = P.BRACE_SIZES[k!];
      if (count > 0) out.push({ kind: k!, count, ...(typeof sz === 'number' && Number.isFinite(sz) ? { size: P.clamp(sz, r.min, r.max) } : {}) });
    }
  }
  return out.length ? { extraBraces: out } : {};
};

/** A stored outer thickness: 0 (the wall's) or a value in range. */
export const sanitizeOuterMm = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? P.clamp(v, OUTER_RANGE.min, OUTER_RANGE.max) : 0);

/** Wall material and sheet stock; one for the whole project. Millimetres. */
export interface Shop {
  thicknessMm: number;
  sheetLmm: number;
  sheetWmm: number;
  kerfMm: number;
}

export const BRACES: readonly { id: P.Brace; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'single', label: 'One window brace' },
  { id: 'window', label: 'Window braces every 0.4 m' },
];

export type BuildField = 'rw' | 'rh' | 'rd';
export const BUILD_RANGES: Record<BuildField, Range> = {
  rw: { label: 'Width', unit: '', min: 0.2, max: 5 },
  rh: { label: 'Height', unit: '', min: 0.2, max: 5 },
  rd: { label: 'Depth', unit: '', min: 0.2, max: 5 },
};
/** The Cookbook's interior ratios (p. 113): Thiele's 2.6 : 1.6 : 1 height : width : depth, which avoids equal sides and pipe resonances. */
export const DEFAULT_BUILD: BuildOpts = { rw: 1.6, rh: 2.6, rd: 1, brace: 'none', shape: 'box', taper: DEFAULT_TAPER, doubleBaffle: false, outerMm: 0 };

export type ShopField = keyof Shop;
export const SHOP_RANGES: Record<ShopField, Range> = {
  thicknessMm: { label: 'Wall thickness', unit: 'mm', min: 1.5, max: 50 },
  sheetLmm: { label: 'Sheet length', unit: 'mm', min: 300, max: 6000 },
  sheetWmm: { label: 'Sheet width', unit: 'mm', min: 300, max: 3000 },
  kerfMm: { label: 'Saw kerf', unit: 'mm', min: 0, max: 10, linear: true },
};
export const DEFAULT_SHOP: Shop = { thicknessMm: 18, sheetLmm: 2440, sheetWmm: 1220, kerfMm: 3 };

/** Generic wall stock. Thickness only: the app has no material database. */
export const MATERIALS: readonly { label: string; thicknessMm: number }[] = [
  { label: '3 mm flat stock', thicknessMm: 3 },
  { label: '6 mm flat stock', thicknessMm: 6 },
  { label: '12 mm ply', thicknessMm: 12 },
  { label: '18 mm ply', thicknessMm: 18 },
  { label: '19 mm MDF', thicknessMm: 19 },
  { label: '25 mm MDF', thicknessMm: 25 },
];

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export function sanitizeBuild(input: unknown): BuildOpts {
  const i = obj(input);
  const d = DEFAULT_BUILD;
  return {
    rw: num(i.rw, BUILD_RANGES.rw, d.rw),
    rh: num(i.rh, BUILD_RANGES.rh, d.rh),
    rd: num(i.rd, BUILD_RANGES.rd, d.rd),
    brace: BRACES.some((b) => b.id === i.brace) ? (i.brace as P.Brace) : d.brace,
    shape: BOX_SHAPES.some((b) => b.id === i.shape) ? (i.shape as BoxShape) : 'box',
    taper: num(i.taper, TAPER_RANGE, DEFAULT_TAPER),
    doubleBaffle: i.doubleBaffle === true,
    outerMm: sanitizeOuterMm(i.outerMm),
    ...sanitizeBraceAt(i.braceAt),
    ...sanitizePortAt(i.portAt),
    ...sanitizeExtraBraces(i.extraBraces),
    ...sanitizeDriverAt(i.driverAt),
    ...sanitizeWallMm(i.wallMm),
    ...(i.baffle === 'diffraction' || i.baffle === 'step' ? { baffle: i.baffle } : {}),
  };
}

export function sanitizeShop(input: unknown): Shop {
  const i = obj(input);
  const d = DEFAULT_SHOP;
  return {
    thicknessMm: num(i.thicknessMm, SHOP_RANGES.thicknessMm, d.thicknessMm),
    sheetLmm: num(i.sheetLmm, SHOP_RANGES.sheetLmm, d.sheetLmm),
    sheetWmm: num(i.sheetWmm, SHOP_RANGES.sheetWmm, d.sheetWmm),
    kerfMm: num(i.kerfMm, SHOP_RANGES.kerfMm, d.kerfMm),
  };
}
