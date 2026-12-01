// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Cut list, sheet layout and bill of materials for a project. Pure functions; the Build page draws what comes back.
// Spec: "Cabinet, cut list and sheets". Metric only (millimetres on the page, metres inside).
import * as P from '@soundsystemdesigner/physics';
import { baffleDepthOf, boxWallsOf, DEFAULT_TAPER, outerOf } from './build';
import { type FrontRing, checkFront, ringOf, tweeterName, wooferName } from './carfront';
import { type CarSub, computeCarElectric, computeCarSub, mountDepthCm } from './carsub';
import { type BaffleGeo, arrangementOf, slotLabel } from './loudspeaker';
import { type Mount, MOTOR_CLEAR_M, designMount, driverLabel, driverPrice } from './mount';
import type { PriceKey } from './pricing';
import { type Design, builtHorn, portForSpeed, portLabel, portSpeedOf, bp6RearPortLengthM, bp8InnerPortLengthM, bp8RearPortLengthM, compute, driverOf, flareOf, isIso, portLengthOf, portOpeningM, prOf, tlGeometryOf, tlLineVolumeM3 } from './model';
import { DEFAULT_PLACEMENT, type Band, type Project, bandDriverPowerW, bandName, summary } from './system';
import { type Units, formatLength } from './units';
import type { DriverAt, PortOffset } from './build';
import { DRIVER_WALLS, type DriverWall, type WallFrame, edgeRoom, holdIn, wallFrames } from './walls';

/** Joint spacing for screws, m. */
export const SCREW_SPACING = 0.15;
/** Face area one bottle of wood glue covers when laminating, m2. */
export const OUTER_GLUE_M2_PER_BOTTLE = 1;
/** Length of joint one bottle of glue does, m. */
export const GLUE_PER_BOTTLE = 10;
/** Margin kept between a hole and the baffle edge or another hole, m. */
export const HOLE_MARGIN = 0.02;
/** Space between two holes on a speaker baffle, m. */
export const HOLE_GAP = 0.03;
/** Smallest interior side and depth of a speaker cabinet, m. */
const MIN_INTERIOR = 0.05;
const MIN_DEPTH = 0.1;
const ceilTenth = (v: number): number => Math.ceil(v * 10 - 1e-9) / 10;

export interface Cutout {
  kind: 'driver' | 'port';
  /** Round: the hole's diameter. Rectangular: the longer side, so every fit check can treat it as a bounding size. */
  diameterM: number;
  /** A rectangular port hole (shape 'rect') has these sides; absent means round. */
  shape?: 'round' | 'rect';
  wM?: number;
  hM?: number;
  /** A driver mounted the other way from the cabinet's setting (push-pull side by side): true = motor outside. */
  magnetOut?: boolean;
  /** A driver's frame, depth and motor (database numbers or estimates), for the 3D view and the clearance check. */
  mount?: Mount;
  /** A slot port against a wall (1.20): gridHoles puts it against the bottom (or, when taller than wide, a side) wall. */
  onWall?: boolean;
  /** A driver's number in its cabinet (1.46): the front's (or a bottom baffle's) in order, then the back wall's. */
  dk?: number;
  /** A port's number in its cabinet (1.47), once one is put on another wall: the front's in order, then the back wall's, as before. */
  pk?: number;
  /** A driver placed by hand (1.46): how far it landed from where the app puts it on its wall, m (across, down, as seen from outside). */
  at?: { dx: number; dy: number };
}

/** A positioned hole on a baffle (m from the top-left). */
export interface Hole extends Cutout {
  cx: number;
  cy: number;
}

/** A port as built: round tube, or rectangular opening built from sheet. `diameterM` is the equivalent diameter for a rectangle. */
export interface PortBuild {
  diameterM: number;
  lengthM: number;
  shape?: 'round' | 'rect';
  wM?: number;
  hM?: number;
  /** A slot built against a wall of the box: the wall is one of its four sides (1.20). */
  onWall?: boolean;
  /** Vertical: the long side runs up the baffle (a slot then lies against a side wall, else against the bottom). */
  vertical?: boolean;
}

export interface Cabinet {
  title: string;
  /** Where the baffle holes sit (m from the top-left of the baffle), when the layout is not the automatic centred stack. */
  holes?: Hole[];
  /** Push-pull: the holes of the drivers on the back wall, positions as seen from behind. */
  rearHoles?: Hole[];
  /** The baffle is the bottom panel and the drivers fire at the floor. */
  facing?: 'front' | 'down';
  /** Driver motors stick out through the baffle (the cone stays inside). */
  magnetOut?: boolean;
  /** Gap under a cabinet whose baffle faces down, m. */
  clearanceM?: number;
  /** A folded horn's layout: the legs, the septa (also in `panels`) and the box. */
  fold?: P.FoldLayout;
  /**
   * A folded horn's driver chamber, built into the top of its box: above a shelf, the full inside width, `depthM` deep from the front
   * and `heightM` tall inside (its own back wall when shallower than the box). The driver is on the front baffle, or, `shelf`, on the shelf
   * facing down into the horn. `throatDepthM` is the shelf opening to the first leg, from the front.
   */
  chamber?: { heightM: number; depthM: number; airM3: number; driverOn: 'front' | 'shelf'; throatDepthM: number; driverM: number };
  /** A TQWT's column: flat front, closed top, mouth open at the bottom, the back a staircase of straight sloping sections. */
  column?: P.Column;
  /** More brace kinds in a rectangular box (1.33), and how far its deepest driver reaches in from the inside of the front (a magnet support's length). */
  extraBraces?: { items: P.BraceItem[]; reachM: number };
  /** A wedge enclosure's geometry (the baffle drawing uses `geometry` with the sloping baffle as its height). */
  wedge?: P.WedgeGeometry;
  /** A tapered box (trapezoid or tower): `geometry` describes its baffle at the wide end, this the whole shape. */
  taper?: P.TaperGeometry;
  /** Outside width, height and depth for a caption, when `geometry` describes the baffle. */
  outside?: [number, number, number];
  /** Horizontal chamber partitions of a speaker: distance down from the top of the interior to the shelf, m. */
  shelves?: number[];
  geometry: P.BoxGeometry;
  panels: P.Panel[];
  cutouts: Cutout[];
  /** Damping lining to cover the walls other than the baffle, m2. */
  liningM2: number;
  /** A double baffle's outer layer in front of this cabinet's baffle, m thick (1.20). */
  outerM?: number;
  /** Each wall's own board (1.48), m; absent: every wall `wallOf`. */
  walls?: P.BoxWalls;
  /** Drivers placed by hand on a wall other than the baffle and the back (1.46), positions as seen from outside that wall (walls.ts). */
  wallHoles?: Partial<Record<DriverWall, Hole[]>>;
  /** Front ports moved by hand (1.26): each one's offset from its automatic place, m (x right, y down the baffle). holePositions applies it. */
  portShift?: { dx: number; dy: number }[];
  /**
   * A straight horn inside its box (1.20): the flare runs back from the mouth in the front baffle, a gap (the throat chamber), the
   * driver board with the driver facing forward into the throat, and the sealed rear chamber behind it, m.
   */
  hornBox?: { lengthM: number; gapM: number; chamberM: number; canW: number; canH: number; widthM: number; sections: P.HornSection[]; driver: Cutout };
}

export interface HornRows {
  sections: P.HornSection[];
}

export interface BandBuild {
  name: string;
  summary: string;
  /** Identical cabinets of this band (one per driver). */
  count: number;
  driver: string;
  /** Every kind of driver in one cabinet set, with how many each cabinet holds. */
  /** With a database driver's own price, when it has one. */
  drivers: { name: string; qty: number; price?: number }[];
  cabinets: Cabinet[];
  horn: HornRows | null;
  /** Round port tube per cabinet, when the band has one. */
  port: PortBuild | null;
  /** Every port tube in one cabinet (a speaker may have one per ported driver); `port` is the first. */
  ports: PortBuild[];
  /** Tubes inside the box that join two chambers (an 8th-order band-pass's port 1): no hole in the baffle, but in the bill of materials. */
  innerPorts?: PortBuild[];
  /** Flat parts that are not panels of a box (adapter rings), listed by their bounding rectangle, in metres. */
  parts?: { part: string; l: number; w: number; qty: number; note: string }[];
  /** Adapter rings to draw. */
  rings?: FrontRing[];
  /** Car install: whether the box fits its vehicle space (outside size and the space, m). */
  fit?: { fits: boolean; outside: [number, number, number]; space: [number, number, number] | null };
  /** Loose fibre stuffing for a transmission line, kg per cabinet set. */
  stuffingKg?: number;
  /** What the band's port does: its air speed and how it was sized (1.20). */
  notes?: string[];
  warnings: string[];
}

export interface CutRow {
  band: string;
  part: string;
  /** mm */
  l: number;
  w: number;
  qty: number;
  note: string;
  /** Its board, mm, when the build uses more than one (1.48). */
  tMm?: number;
}

export interface BomLine {
  item: string;
  qty: number;
  unit: string;
  note: string;
  /** How the price list prices it (1.21): a key, and how many of the key's units one unit of qty is (default 1). */
  key?: PriceKey;
  per?: number;
  /** A sheet line's sheet: thickness, and the size for a whole sheet. */
  sheet?: { thicknessMm: number; lengthMm?: number; widthMm?: number };
  /** Its own price, each, in the price list's currency (a database driver's). */
  unitPrice?: number;
}

export interface SheetPiece {
  label: string;
  /** Index of the band the piece belongs to, for colouring. */
  band: number;
  placement: P.Placement;
}

export interface BuildView {
  bands: BandBuild[];
  cutList: CutRow[];
  /** One entry per physical piece, with where it sits on its sheet (metres). */
  pieces: SheetPiece[];
  sheets: number;
  /** Each sheet's board, m (1.48): a layout per board, thickest first. */
  sheetT: number[];
  /** Share of the sheet area not covered by pieces, 0 to 1. */
  waste: number;
  bom: BomLine[];
  warnings: string[];
  notes: string[];
}

const mm = (m: number): number => Math.round(m * 1000);
/** A length in metres as text in the chosen unit, with its unit: "465 mm" or "18 5/16 in". */
/** Below this the stock is too thin for screws: 3 mm, 1/8 in and 1/16 in flat stock for desktop builds. */
export const THIN_STOCK_MM = 4;

const fl = (m: number, u: Units): string => `${formatLength(m * 1000, u)} ${u}`;
/** Joint length in metres as text: metres, or feet. */
const fj = (m: number, u: Units): string => (u === 'in' ? `${(m / 0.3048).toFixed(1)} ft` : `${m.toFixed(1)} m`);

/** The cutout a design's port makes in a baffle. */
const portCutout = (d: Design): Cutout => {
  if (d.portShape !== 'rect') return { kind: 'port', diameterM: d.portDiameterCm / 100 };
  const o = portOpeningM(d);
  return { kind: 'port', shape: 'rect', wM: o.wM, hM: o.hM, diameterM: Math.max(o.wM, o.hM) };
};
/** A port of the design at a length. */
const portBuilt = (d: Design, lengthM: number): PortBuild => {
  const c = portCutout(d);
  return c.shape === 'rect'
    ? { diameterM: Math.sqrt((4 * c.wM! * c.hM!) / Math.PI), lengthM, shape: 'rect', wM: c.wM, hM: c.hM, ...(d.portOnWall ? { onWall: true, vertical: c.hM! > c.wM! } : {}) }
    : { diameterM: c.diameterM, lengthM };
};
const portCut = (x: PortBuild): Cutout => (x.shape === 'rect' ? { kind: 'port', shape: 'rect', wM: x.wM, hM: x.hM, diameterM: Math.max(x.wM!, x.hM!), ...(x.onWall ? { onWall: true } : {}) } : { kind: 'port', diameterM: x.diameterM });
/**
 * Air a slot against a wall displaces (1.20): its outer box less the side the wall stands in for, (long + 2 wall) x (short + wall)
 * over its length, m^3.
 */
export const slotPortDisplacement = (longM: number, shortM: number, lengthM: number, wallM: number): number => (longM + 2 * wallM) * (shortM + wallM) * lengthM;
/**
 * Air displaced by a port: a round tube at its outer volume, a rectangular port at its outer box (walls of the box material), a slot
 * against a wall at its outer box less the wall's side. `outerM` is a double baffle's outer layer: that much of the port's length runs
 * through the outer baffle, outside the box (1.20).
 */
const portDispOf = (x: PortBuild, wallM: number, outerM = 0): number => {
  const len = Math.max(x.lengthM - outerM, 0);
  if (x.shape !== 'rect') return P.portDisplacement(x.diameterM, len);
  if (x.onWall) return slotPortDisplacement(Math.max(x.wM!, x.hM!), Math.min(x.wM!, x.hM!), len, wallM);
  return P.rectPortDisplacement(x.wM!, x.hM!, len, wallM);
};
/** Drivers bought for each driver of a design: two for an isobaric pair (1.32). */
export const driversPer = (d: Design): number => (isIso(d) ? 2 : 1);

/**
 * What `pairs` isobaric pairs add to a build (1.32), each pair's first driver already counted as one. Clamshell and magnet to magnet:
 * the second driver's displacement, inside the box. Tunnel: a sealed square tunnel behind the baffle round the rear driver, its inside
 * as wide as the driver's frame and as deep as the front driver (plus 1 cm), closed by a back board the rear driver sits on; its whole
 * outside is taken from the box's air.
 */
export function isoBuild(d: Design, pairs: number, m: Mount, t: number): { disp: number; parts: NonNullable<BandBuild['parts']> } {
  if (!isIso(d) || pairs <= 0) return { disp: 0, parts: [] };
  if (d.iso.mount !== 'tunnel') return { disp: pairs * P.driverDisplacementMount(driverOf(d).sd, false), parts: [] };
  const a = m.outsideM;
  const len = m.depthM + ISO_TUNNEL_GAP;
  return {
    disp: pairs * (a + 2 * t) ** 2 * (len + t),
    parts: [
      { part: 'Isobaric tunnel: top and bottom', l: len, w: a + 2 * t, qty: 2 * pairs, note: `a ${mm(a)} mm square tunnel behind the baffle, round the driver's hole` },
      { part: 'Isobaric tunnel: sides', l: len, w: a, qty: 2 * pairs, note: 'between the top and bottom pieces' },
      { part: 'Isobaric tunnel: back board', l: a + 2 * t, w: a + 2 * t, qty: pairs, note: `the rear driver sits on it, facing front: cut a ${mm(m.cutoutM)} mm hole` },
    ],
  };
}
/** Room between the front driver's motor and the tunnel's back board, m. */
export const ISO_TUNNEL_GAP = 0.01;

/** The sheet pieces of rectangular ports (inside w x h, length l): top and bottom, and two sides. */
function rectPortParts(ports: PortBuild[], wallM: number, slopeDeg?: number): NonNullable<BandBuild['parts']> {
  const out: NonNullable<BandBuild['parts']> = [];
  const groups = new Map<string, { x: PortBuild; n: number }>();
  for (const x of ports) if (x.shape === 'rect') {
    const k = `${x.wM}/${x.hM}/${x.lengthM}/${x.onWall === true}`;
    groups.set(k, { x, n: (groups.get(k)?.n ?? 0) + 1 });
  }
  for (const { x, n } of groups.values()) {
    if (x.onWall) {
      // a slot: the box wall is its fourth side. Lying on the bottom: a top across two sides; against a side wall: a top and bottom and one side
      const long = Math.max(x.wM!, x.hM!);
      const short = Math.min(x.wM!, x.hM!);
      const where = x.vertical ? 'against a side wall' : 'on the bottom wall';
      out.push({ part: `Slot port (${where}): cover`, l: x.lengthM, w: long + 2 * wallM, qty: n, note: `inside ${mm(x.wM!)} x ${mm(x.hM!)} mm, ${mm(x.lengthM)} mm long; the box wall is its fourth side` });
      // on a wedge the bottom slot stays level, so its front meets the sloping baffle at an angle (1.30)
      const bevel = slopeDeg !== undefined && !x.vertical ? `; bevel the front edges ${(Math.round(slopeDeg * 10) / 10).toString()} degrees to meet the sloping baffle` : '';
      out.push({ part: `Slot port (${where}): ends`, l: x.lengthM, w: short, qty: 2 * n, note: `between the wall and the cover${bevel}` });
      continue;
    }
    out.push({ part: 'Rectangular port: top and bottom', l: x.lengthM, w: x.wM! + 2 * wallM, qty: 2 * n, note: `inside ${mm(x.wM!)} x ${mm(x.hM!)} mm, ${mm(x.lengthM)} mm long` });
    out.push({ part: 'Rectangular port: sides', l: x.lengthM, w: x.hM!, qty: 2 * n, note: 'between the top and bottom pieces' });
  }
  return out;
}
/** Warnings when the placed holes run outside the baffle or each other. */
function fitHoles(name: string, holes: Hole[], wO: number, hO: number, u: Units, warnings: string[]): void {
  if (holes.length === 0) return;
  const ext = holes.map((h) => ({ ...sizeOf(h), cx: h.cx, cy: h.cy }));
  const left = Math.min(...ext.map((h) => h.cx - h.w / 2));
  const right = Math.max(...ext.map((h) => h.cx + h.w / 2));
  const top = Math.min(...ext.map((h) => h.cy - h.h / 2));
  const bottom = Math.max(...ext.map((h) => h.cy + h.h / 2));
  if (left < HOLE_MARGIN - 1e-9 || right > wO - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the holes do not fit the ${formatLength(wO * 1000, u)} wide baffle. Use fewer columns, a wider box or smaller parts.`);
  if (top < HOLE_MARGIN - 1e-9 || bottom > hO - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the holes do not fit the ${fl(hO, u)} high baffle. Use fewer rows, a taller box or smaller parts.`);
}
/** Drivers firing at the floor need room to breathe: about a quarter of the cone diameter, and the port the same. */
function floorWarning(name: string, l: Design['layout'], widest: number, u: Units, warnings: string[]): void {
  if (l.facing === 'down' && l.clearanceCm / 100 < widest / 4 - 1e-9) warnings.push(`${name}: the drivers fire down with ${fl(l.clearanceCm / 100, u)} of floor clearance; leave at least ${fl(widest / 4, u)} (a quarter of the widest hole) or the output chokes.`);
}
/** Front and back counts of a push-pull cabinet; an odd or single driver is not push-pull. */
const pushPullSplit = (n: number, on: boolean): { front: number; back: number } => (on && n >= 2 ? { front: Math.ceil(n / 2), back: Math.floor(n / 2) } : { front: n, back: 0 });

/** Where a cabinet's baffle holes sit, to scale: centred across, stacked and centred down, y from the top edge (m). */
export interface HolePos {
  kind: Cutout['kind'];
  cx: number;
  cy: number;
  /** Bounding radius: half the diameter, or half the longer side of a rectangle. */
  r: number;
  shape: 'round' | 'rect';
  /** Per-driver motor position when it differs from the cabinet's; absent follows the cabinet. */
  magnetOut?: boolean;
  /** Width and height of the hole (both the diameter when round), m. */
  w: number;
  h: number;
  mount?: Mount;
  dk?: number;
  pk?: number;
  at?: { dx: number; dy: number };
}

const holePos = (h: Cutout, cx: number, cy: number): HolePos => ({ kind: h.kind, cx, cy, r: h.diameterM / 2, shape: h.shape === 'rect' ? 'rect' : 'round', w: h.shape === 'rect' ? h.wM! : h.diameterM, h: h.shape === 'rect' ? h.hM! : h.diameterM, ...(h.magnetOut === undefined ? {} : { magnetOut: h.magnetOut }), ...(h.mount ? { mount: h.mount } : {}), ...(h.dk === undefined ? {} : { dk: h.dk }), ...(h.pk === undefined ? {} : { pk: h.pk }), ...(h.at ? { at: h.at } : {}) });

export function holePositions(c: Cabinet, rear = false): HolePos[] {
  if (rear) {
    const back = (c.rearHoles ?? []).map((h) => holePos(h, h.cx, h.cy));
    // the back wall's ports take the offsets after the front's (1.27)
    return c.portShift && c.rearHoles ? shiftPorts(c, c.rearHoles, back, frontPortCount(c), true) : back;
  }
  const src: readonly Cutout[] = c.holes ?? c.cutouts;
  let base: HolePos[];
  if (c.holes) base = c.holes.map((h) => holePos(h, h.cx, h.cy));
  else {
    // the centred stack: only round holes reach it (a rectangular or slot port makes a band lay its holes out with gridHoles)
    const gap = 0.02;
    const room = (h: Cutout): number => h.diameterM + 2 * frameRing(h);
    const total = c.cutouts.reduce((a, h) => a + room(h), 0) + gap * Math.max(c.cutouts.length - 1, 0);
    let y = (c.geometry.hO - total) / 2;
    base = c.cutouts.map((h) => {
      const cy = y + room(h) / 2;
      y += room(h) + gap;
      return holePos(h, c.geometry.wO / 2, cy);
    });
  }
  return c.portShift ? shiftPorts(c, src, base) : base;
}

/** The wall a cabinet's baffle (`holes`) is: the bottom when the drivers fire at the floor, else the front. */
export const baffleWall = (c: Cabinet): DriverWall => (c.facing === 'down' ? 'bottom' : 'front');

/**
 * Every wall of a cabinet that has holes, with them placed (1.46): the baffle, the back wall, then the walls drivers were put on by hand.
 * Driver numbers (`dk`) run over the baffle's then the back's in order, as placeDrivers counts them.
 */
export function wallsWithHoles(c: Cabinet): { wall: DriverWall; holes: HolePos[] }[] {
  const out: { wall: DriverWall; holes: HolePos[] }[] = [];
  let k = 0;
  const number = (hs: HolePos[]): HolePos[] => hs.map((h) => (h.kind === 'driver' ? { ...h, dk: h.dk ?? k++ } : h));
  out.push({ wall: baffleWall(c), holes: number(holePositions(c)) });
  if (c.rearHoles?.length) out.push({ wall: 'back', holes: number(holePositions(c, true)) });
  for (const w of DRIVER_WALLS) {
    const hs = c.wallHoles?.[w];
    if (hs?.length) out.push({ wall: w, holes: hs.map((h) => holePos(h, h.cx, h.cy)) });
  }
  return out.filter((x) => x.holes.length > 0);
}

/** Which cut-list panel a wall is. */
const WALL_PANEL: Record<DriverWall, RegExp> = { front: /^Front baffle/, back: /^Back/, top: /^Top/, bottom: /^(Bottom|Top and bottom)/, left: /^Sides/, right: /^Sides/ };
/** A panel's note for the drivers and ports put on a wall other than the baffle and the back (1.46, 1.47): which one, and its holes. */
function wallHoleNote(c: Cabinet, pn: P.Panel, u: Units): string {
  const out: string[] = [];
  for (const w of DRIVER_WALLS) {
    const hs = c.wallHoles?.[w];
    if (!hs?.length || !WALL_PANEL[w].test(pn.name)) continue;
    const kinds = (['driver', 'port'] as const).map((kind) => {
      const of = hs.filter((h) => h.kind === kind);
      const sizes = [...new Set(of.map((h) => (h.shape === 'rect' ? `${fl(h.wM!, u)} x ${fl(h.hM!, u)}` : fl(h.diameterM, u))))].join(', ');
      return of.length ? `${of.length} ${kind} hole${of.length > 1 ? 's' : ''} ${sizes}` : '';
    });
    out.push(`${w === 'left' || w === 'right' ? `the ${w} one` : `the ${w}`}: ${kinds.filter(Boolean).join(' and ')}, placed as its drawing shows`);
  }
  return out.join('; ');
}

/** Why a cabinet's drivers stay where the design puts them (1.46), or null when they can go on any wall. */
export function driverFixed(c: Cabinet): string | null {
  if (c.fold || c.chamber) return "a folded horn's driver sits in its chamber at the top of the horn";
  if (c.hornBox) return "a horn's driver sits at the throat";
  if (c.column) return "a TQWT's driver place along the line is part of its design";
  return null;
}

/** A cabinet's wall thickness, m: with a board per wall (1.48), the thickest, so a hole held that far in clears every wall. */
/** Panels cut from a board of their own (1.48); undefined: the wall material. */
const withT = (ps: P.Panel[], t?: number): P.Panel[] => (t === undefined ? ps : ps.map((p) => ({ ...p, t })));

const wallOf = (c: Cabinet): number => (c.walls ? Math.max(c.walls.front, c.walls.back, c.walls.top, c.walls.bottom, c.walls.sides) : (c.geometry.wO - c.geometry.wI) / 2);

/**
 * Drivers placed by hand (1.46). Driver k (as wallsWithHoles numbers them) moves to its wall: on the wall it is on already it moves by the
 * offset; on another it leaves its place (the holes it leaves keep theirs), is laid out with the others moved there as the app lays out a
 * baffle, then moved by the offset. Each is held a wall thickness inside its wall's outline. Isobaric pairs and horn drivers stay put.
 */
export function placeDrivers(c: Cabinet, at: readonly (DriverAt | undefined)[], name: string, u: Units, warnings: string[]): void {
  if (!at.some(Boolean)) return;
  const why = driverFixed(c);
  if (why) {
    warnings.push(`${name}: the drivers stay where the design puts them (${why}).`);
    return;
  }
  const t = wallOf(c);
  const frames = wallFrames(c, t);
  const home = baffleWall(c);
  // the baffle's holes where they land now (before any port is moved), so taking a driver off leaves the rest where they were
  const base = holePositions({ ...c, portShift: undefined });
  const front: Hole[] = (c.holes ?? c.cutouts).map((h, i) => ({ ...h, cx: base[i]!.cx, cy: base[i]!.cy }));
  const rear: Hole[] = (c.rearHoles ?? []).map((h) => ({ ...h }));
  let k = 0;
  for (const h of [...front, ...rear]) if (h.kind === 'driver') h.dk = k++;
  const lists: Partial<Record<DriverWall, Hole[]>> = { [home]: front, back: rear };
  const moved: Partial<Record<DriverWall, Hole[]>> = {};
  const hold = (w: DriverWall, h: Hole, dx: number, dy: number, auto: { cx: number; cy: number }): void => {
    const f = frames[w]!;
    const s = sizeOf(h);
    const p = holdIn(f, t, auto.cx + dx, auto.cy + dy, { w: s.w, h: s.h, round: h.shape !== 'rect' });
    if (!p.fits) warnings.push(`${name}: driver ${h.dk! + 1} does not fit the ${w} wall (${fl(f.w, u)} x ${fl(f.h, u)}); pick a bigger wall.`);
    h.cx = p.cx;
    h.cy = p.cy;
    h.at = { dx: p.cx - auto.cx, dy: p.cy - auto.cy };
  };
  for (const [from, list] of [[home, front], ['back', rear]] as const) {
    for (const h of [...list]) {
      const a = h.kind === 'driver' ? at[h.dk!] : undefined;
      if (!a) continue;
      const to = a.wall ?? from;
      if (!frames[to]) continue;
      if (to === from) hold(to, h, a.dxCm / 100, a.dyCm / 100, { cx: h.cx, cy: h.cy });
      else {
        list.splice(list.indexOf(h), 1);
        (moved[to] ??= []).push(h);
      }
    }
  }
  for (const w of DRIVER_WALLS) {
    const hs = moved[w];
    if (!hs) continue;
    const f = frames[w]!;
    const auto = gridHoles(hs, [], 0, f.w, f.h);
    hs.forEach((h, i) => {
      const a = at[h.dk!]!;
      hold(w, h, a.dxCm / 100, a.dyCm / 100, auto[i]!);
    });
    if (w === home || w === 'back') lists[w]!.push(...hs);
    else (c.wallHoles ??= {})[w] = hs;
  }
  c.holes = front;
  c.rearHoles = rear.length ? rear : undefined;
}

/**
 * Ports put on another wall by hand (1.47). Every port is numbered (`pk`) as before, the front's then the back's; port k with a wall other
 * than its own leaves its place (the holes it leaves keep theirs), is laid out with the others moved there, moved by its offset and held a
 * wall thickness inside the wall's outline. A port on its own wall is left to `portShift`. A slot is built against its wall, so it stays.
 */
export function placePorts(c: Cabinet, at: readonly (PortOffset | undefined)[], name: string, u: Units, warnings: string[]): void {
  if (!at.some((a) => a?.wall)) return;
  const why = driverFixed(c);
  if (why) {
    warnings.push(`${name}: the ports stay where the design puts them (${why}).`);
    return;
  }
  const t = wallOf(c);
  const frames = wallFrames(c, t);
  const home = baffleWall(c);
  const base = holePositions({ ...c, portShift: undefined });
  const front: Hole[] = (c.holes ?? c.cutouts).map((h, i) => ({ ...h, cx: base[i]!.cx, cy: base[i]!.cy }));
  const rear: Hole[] = (c.rearHoles ?? []).map((h) => ({ ...h }));
  let k = 0;
  for (const h of [...front, ...rear]) if (h.kind === 'port') h.pk = k++;
  const moved: Partial<Record<DriverWall, Hole[]>> = {};
  for (const [from, list] of [[home, front], ['back', rear]] as const) {
    for (const h of [...list]) {
      const to = h.kind === 'port' ? at[h.pk!]?.wall : undefined;
      if (!to || to === from || !frames[to]) continue;
      if (h.onWall) {
        warnings.push(`${name}: port ${h.pk! + 1} is a slot built against its wall, so it stays on the ${from}; make it a round or rectangular port to move it.`);
        continue;
      }
      list.splice(list.indexOf(h), 1);
      (moved[to] ??= []).push(h);
    }
  }
  for (const w of DRIVER_WALLS) {
    const hs = moved[w];
    if (!hs) continue;
    const f = frames[w]!;
    const auto = gridHoles(hs, [], 0, f.w, f.h);
    hs.forEach((h, i) => {
      const a = at[h.pk!]!;
      const s = sizeOf(h);
      const p = holdIn(f, t, auto[i]!.cx + a.dxCm / 100, auto[i]!.cy + a.dyCm / 100, { w: s.w, h: s.h, round: h.shape !== 'rect' });
      if (!p.fits) warnings.push(`${name}: port ${h.pk! + 1} does not fit the ${w} wall (${fl(f.w, u)} x ${fl(f.h, u)}); pick a bigger wall.`);
      h.cx = p.cx;
      h.cy = p.cy;
      h.at = { dx: p.cx - auto[i]!.cx, dy: p.cy - auto[i]!.cy };
    });
    if (w === home) front.push(...hs);
    else if (w === 'back') rear.push(...hs);
    else (c.wallHoles ??= {})[w] = [...(c.wallHoles?.[w] ?? []), ...hs];
  }
  c.holes = front;
  c.rearHoles = rear.length ? rear : undefined;
}

/** How deep the box is inside behind a wall, m: what a port on it can run into before it meets the far wall. */
export function depthBehind(c: Cabinet, f: WallFrame): number {
  const g = c.geometry;
  const [x, y] = f.n.map(Math.abs) as [number, number, number];
  return x > 0.5 ? g.wI : y > 0.5 ? (c.wedge ? c.wedge.hO - 2 * wallOf(c) : g.hI) : c.wedge ? c.wedge.dBottomI : c.taper ? c.taper.dI : g.dI;
}

/** Ports on a wall other than the baffle and the back (1.47) longer than the box is deep behind it. */
export function portDepthWarnings(name: string, c: Cabinet, ports: readonly PortBuild[], u: Units): string[] {
  const frames = wallFrames(c, wallOf(c));
  const out: string[] = [];
  for (const [w, hs] of Object.entries(c.wallHoles ?? {}) as [DriverWall, Hole[]][]) {
    const f = frames[w];
    if (!f) continue;
    for (const h of hs) {
      const len = h.kind === 'port' ? ports[h.pk!]?.lengthM : undefined;
      const room = depthBehind(c, f);
      if (len !== undefined && len > room + 1e-9) out.push(`${name}: port ${h.pk! + 1} is ${fl(len, u)} long, but the box is only ${fl(room, u)} deep behind the ${w} wall; put it on a deeper wall or make the box deeper.`);
    }
  }
  return out;
}

/**
 * The baffle's width and height (the slope of a wedge, the depth of a baffle facing down), and the wall thickness, m. `rear`: the back
 * wall (a plan trapezoid's narrow end; a tower's back is as wide as its front at the bottom).
 */
export function baffleSize(c: Cabinet, rear = false): { w: number; h: number; t: number } {
  const g = c.geometry;
  const w = rear && c.taper?.axis === 'plan' ? c.taper.narrowO : c.taper ? c.taper.wideO : g.wO;
  return { w, h: rear ? g.hO : c.wedge ? c.wedge.slantO : c.facing === 'down' ? g.dO : g.hO, t: (g.wO - g.wI) / 2 };
}

/** How many ports the front (or bottom) baffle has: the back wall's are numbered after them. */
export const frontPortCount = (c: Cabinet): number => (c.holes ?? c.cutouts).filter((h) => h.kind === 'port').length;

/** Which way a slot along a wall may slide: along the bottom (x) when it lies flat, up a side (y) when it stands; absent: any way. */
export const slotSlide = (h: Cutout): 'x' | 'y' | undefined => (h.onWall ? ((h.hM ?? 0) > (h.wM ?? 0) ? 'y' : 'x') : undefined);

/**
 * Front ports moved by hand (1.26): the k-th port moves by the k-th offset, then is held inside the baffle with its whole opening in front
 * of the air (a wall thickness in from each edge). A slot along a wall only slides along it, so the wall stays one of its sides.
 */
function shiftPorts(c: Cabinet, src: readonly Cutout[], base: HolePos[], first = 0, rear = false): HolePos[] {
  const { w: W, h: H, t } = baffleSize(c, rear);
  let k = first;
  return base.map((p, i) => {
    // a port put here from another wall (1.47) is placed with its offset already
    if (p.kind !== 'port' || p.at) return p;
    const s = c.portShift![p.pk ?? k++];
    if (!s) return p;
    // the back wall's ports are not built against a wall, so none of them is held to one direction
    const slide = rear ? undefined : slotSlide(src[i]!);
    const dx = slide === 'y' ? 0 : s.dx;
    const dy = slide === 'x' ? 0 : s.dy;
    const clamp = (v: number, half: number, size: number): number => Math.min(Math.max(v, t + half), size - t - half);
    const cx = clamp(p.cx + dx, p.w / 2, W);
    const cy = clamp(p.cy + dy, p.h / 2, H);
    return { ...p, cx, cy, ...(cx !== p.cx || cy !== p.cy ? { at: { dx: cx - p.cx, dy: cy - p.cy } } : {}) };
  });
}

/**
 * Ports moved by hand too close to a wall or a driver (1.26): air that has to turn hard into a port's mouth restricts it, so each port
 * keeps a gap at least its own size (diameter, or a slot's height) to the inside of every wall and to every driver's hole. The wall a slot
 * lies along does not count. Callers check only cabinets with moved ports (`portShift`): the app's own placement is checked where it is made.
 */
export function portGapWarnings(name: string, c: Cabinet, u: Units): string[] {
  const out: string[] = [];
  let k = 0;
  // the front (or bottom) baffle, then the back wall, numbered on
  for (const rear of [false, true]) {
  const { w: W, h: H, t } = baffleSize(c, rear);
  const src = c.holes ?? c.cutouts;
  const all = holePositions(c, rear);
  all.forEach((p, i) => {
    if (p.kind !== 'port') return;
    k++;
    const n = p.pk === undefined ? k : p.pk + 1;
    const size = Math.min(p.w, p.h);
    const slide = rear ? undefined : slotSlide(src[i]!); // walls a back-wall slot is not built against
    const walls: [string, number][] = [
      ['left', p.cx - p.w / 2 - t],
      ['right', W - t - p.cx - p.w / 2],
      ['top', p.cy - p.h / 2 - t],
      ['bottom', H - t - p.cy - p.h / 2],
    ];
    // on the back wall, seen from behind, left and right swap
    if (rear) for (const w of walls) w[0] = w[0] === 'left' ? 'right' : w[0] === 'right' ? 'left' : w[0];
    const near = walls.filter(([wall, gap]) => gap < size - 1e-9 && !(slide === 'x' && wall === 'bottom') && !(slide === 'y' && (wall === 'left' || wall === 'right')));
    for (const [wall, gap] of near) out.push(`${name}: port ${n}${rear ? ' (back wall)' : ''} is ${fl(Math.max(gap, 0), u)} from the ${wall} wall; keep at least ${fl(size, u)} (its own size) or the air turning into it restricts the flow.`);
    for (const d of all.filter((x) => x.kind === 'driver')) {
      const gap = Math.hypot(p.cx - d.cx, p.cy - d.cy) - d.r - p.r;
      if (gap < 0) out.push(`${name}: port ${n} overlaps a driver hole; move it clear.`);
      else if (gap < size - 1e-9) out.push(`${name}: port ${n} is ${fl(gap, u)} from a driver hole; keep at least ${fl(size, u)} or the air turning into it restricts the flow.`);
    }
  });
  }
  // ports on the other walls (1.47): the same gaps, to the inside of that wall's edges and to the drivers on it
  const frames = c.wallHoles ? wallFrames(c, wallOf(c)) : {};
  for (const [w, hs] of Object.entries(c.wallHoles ?? {}) as [DriverWall, Hole[]][]) {
    const f = frames[w];
    if (!f) continue;
    const t = wallOf(c);
    const all = hs.map((h) => holePos(h, h.cx, h.cy));
    for (const p of all.filter((x) => x.kind === 'port')) {
      const size = Math.min(p.w, p.h);
      const gap = edgeRoom(f.poly, p.cx, p.cy, { w: p.w, h: p.h, round: p.shape !== 'rect' }) - t;
      if (gap < size - 1e-9) out.push(`${name}: port ${p.pk! + 1} (${w} wall) is ${fl(Math.max(gap, 0), u)} from the edge of the inside; keep at least ${fl(size, u)} (its own size) or the air turning into it restricts the flow.`);
      for (const d of all.filter((x) => x.kind === 'driver')) {
        const dg = Math.hypot(p.cx - d.cx, p.cy - d.cy) - d.r - p.r;
        if (dg < 0) out.push(`${name}: port ${p.pk! + 1} (${w} wall) overlaps a driver hole; move it clear.`);
        else if (dg < size - 1e-9) out.push(`${name}: port ${p.pk! + 1} (${w} wall) is ${fl(dg, u)} from a driver hole; keep at least ${fl(size, u)} or the air turning into it restricts the flow.`);
      }
    }
  }
  return out;
}

/** Width of a tapered box's baffle at a distance below its top edge, m: the whole front for a trapezoid, narrowing towards the top of a tower. */
export function taperBaffleWidthAt(g: P.TaperGeometry, fromTopM: number): number {
  if (g.axis === 'plan') return g.wideO;
  return g.narrowO + ((g.wideO - g.narrowO) * Math.min(Math.max(fromTopM, 0), g.hO)) / g.hO;
}

/** The width of a tower's baffle where the top edge of a hole sits, when the hole with its margin does not fit there; otherwise null. */
export function taperHoleNarrow(g: P.TaperGeometry, hole: { cy: number; h: number; w: number }): number | null {
  const wide = taperBaffleWidthAt(g, hole.cy - hole.h / 2);
  return hole.w + 2 * HOLE_MARGIN > wide + 1e-9 ? wide : null;
}

/** The other brace kinds were asked for, but no box of this band is a plain rectangle to take them. */
const braceShapeWarning = (name: string): string => `${name}: the shelf, dowel, rib, corner, block and magnet braces are for a rectangular box; this one is built without them.`;

/** How far the deepest driver among the cut-outs reaches in behind the inside of the front, m (0 without one). */
const reachOf = (cutouts: readonly Cutout[], t: number): number => Math.max(0, ...cutouts.map((h) => (h.kind === 'driver' && h.mount ? h.mount.depthM - t + MOTOR_CLEAR_M : 0)));

/** Lining for the walls of a tapered box other than the baffle, m2 (to a tenth). */
function taperLining(tg: P.TaperGeometry): number {
  const side = tg.slantI * (tg.axis === 'plan' ? tg.hI : tg.dI);
  const rest = tg.axis === 'plan' ? tg.narrowI * tg.hI + ((tg.wideI + tg.narrowI) / 2) * tg.dI * 2 : ((tg.wideI + tg.narrowI) / 2) * tg.hI + (tg.wideI + tg.narrowI) * tg.dI;
  return ceilTenth(2 * side + rest);
}

/**
 * The box of a band. A tapered shape (`allowTaper`, the walls with no divider) is built when the band asks for one; otherwise a rectangle.
 * Its baffle is the front at the wide end, so `geometry` describes that and `taper` the whole shape; braces are frames across the interior.
 */
function cabinet(title: string, vNetM3: number, dispM3: number, b: Band, tM: number, divider: boolean | number, cutouts: Cutout[], shape?: { rw: number; rh: number; rd: number }, allowTaper = false): Cabinet {
  const o = shape ? { ...b.build, ...shape } : b.build;
  const kind = o.shape ?? 'box';
  if (allowTaper && kind !== 'box') {
    const tg = P.solveTaper(vNetM3, dispM3, o.rw, o.rh, o.rd, o.taper ?? DEFAULT_TAPER, kind === 'trapezoid' ? 'plan' : 'height', tM, o.brace, [], o.braceAt);
    const bg: P.BoxGeometry = { wI: tg.wideI, hI: tg.hI, dI: tg.dI, wO: tg.wideO, hO: tg.hO, dO: tg.dO, braces: tg.braces, braceAt: tg.braceAt, netM3: tg.netM3 };
    return { title, geometry: bg, panels: P.taperPanels(tg), cutouts, taper: tg, liningM2: taperLining(tg) };
  }
  const extra = o.extraBraces ?? [];
  // a board per wall (1.48): the inside is solved with the inner panels' board, the outside adds each wall's own
  const bw = boxWallsOf(o, tM);
  const reachM = reachOf(cutouts, bw ? bw.front : tM);
  const g0 = P.solveBox(vNetM3, dispM3, o.rw, o.rh, o.rd, bw ? bw.inner : tM, o.brace, divider, o.braceAt, extra, reachM);
  const g = bw ? P.outsideOf(g0, bw) : g0;
  return {
    title,
    geometry: g,
    ...(bw ? { walls: bw } : {}),
    panels: [...P.boxPanels(g, bw ?? tM, divider), ...withT(P.extraBracePanels(extra, g.wI, g.hI, g.dI, reachM), bw?.inner)],
    ...(extra.length ? { extraBraces: { items: extra, reachM } } : {}),
    cutouts,
    liningM2: ceilTenth(2 * (g.wI * g.hI + g.wI * g.dI + g.hI * g.dI) - g.wI * g.hI),
  };
}

/**
 * The box of a straight horn (1.20): as wide and as high inside as the horn with its own panels (1.29), or the driver's frame, and deep enough
 * for the flare, the throat chamber as a gap the full inside size, the driver board, and the rear chamber behind it. The rear chamber is
 * at least as deep as the driver reaches behind the board (plus the motor's clearance); deeper than its air needs, it says so.
 */
function straightHornCabinet(d: Design, sections: P.HornSection[], driverHole: Cutout, dispM3: number, t: number, name: string, u: Units, warnings: string[]): Cabinet {
  const w = d.horn.widthCm / 100;
  const lengthM = sections.reduce((a, s) => a + s.sideLen, 0);
  const mouthH = sections.length ? sections[sections.length - 1]!.h2 : 0;
  const m = driverHole.mount;
  const frame = Math.max(m ? m.outsideM : 0, driverHole.diameterM + 2 * HOLE_MARGIN);
  // the horn's own panels (top, bottom and the sides outside them) sit inside the box, so the inside is the horn plus a panel each side (1.29)
  const wI = Math.max(w + 2 * t, frame);
  const hI = Math.max(mouthH + 2 * t, frame);
  const gapM = d.horn.throatChamberL >= 0.05 ? d.horn.throatChamberL / 1000 / (wI * hI) : 0;
  // the rear chamber is a sealed can behind the driver board, just bigger than the cut-out (and the motor), as deep as its air needs
  // and at least as deep as the driver reaches; the box's back closes it, the space around it is dead
  const can = Math.max(driverHole.diameterM + 2 * CAN_CLEAR_M, m ? m.motorM + 2 * CAN_CLEAR_M : 0);
  const canW = Math.min(can, wI);
  const canH = Math.min(can, hI);
  const air = d.volumeL / 1000 + dispM3;
  const reach = m ? Math.max(m.depthM + MOTOR_CLEAR_M - t, 0) : CHAMBER_MIN_DEPTH_M;
  const chamberM = Math.max(air / (canW * canH), reach);
  if (chamberM * canW * canH > air * 1.02) warnings.push(`${name}: the sealed chamber behind the driver has to be ${fl(chamberM, u)} deep for the driver to fit, so it holds ${(Math.round((chamberM * canW * canH - dispM3) * 10000) / 10).toString()} L, more than the ${d.volumeL} L designed.`);
  const dI = lengthM + gapM + t + chamberM;
  const g: P.BoxGeometry = { wI, hI, dI, wO: wI + 2 * t, hO: hI + 2 * t, dO: dI + 2 * t, braces: 0, netM3: canW * canH * chamberM - dispM3 };
  const panels = P.boxPanels(g, t, false);
  panels.push({ name: 'Driver board', l: wI, w: hI, qty: 1 });
  if (canW < wI - 1e-9) panels.push({ name: 'Rear chamber sides', l: chamberM, w: canH, qty: 2 });
  if (canH < hI - 1e-9) panels.push({ name: 'Rear chamber top and bottom', l: chamberM, w: canW + (canW < wI - 1e-9 ? 2 * t : 0), qty: 2 });
  const mouth: Cutout = { kind: 'port', shape: 'rect', wM: w, hM: mouthH, diameterM: Math.max(w, mouthH) };
  return {
    title: 'Horn box',
    geometry: g,
    panels,
    // the driver's hole is in the board, not the baffle: listed for the gasket, not placed on the front
    cutouts: [mouth, driverHole],
    holes: [{ ...mouth, cx: g.wO / 2, cy: g.hO / 2 }],
    hornBox: { lengthM, gapM, chamberM, canW, canH, widthM: w, sections, driver: driverHole },
    liningM2: ceilTenth(2 * (canW + canH) * chamberM + canW * canH),
  };
}

/** Room round the cut-out (and the motor) inside a straight horn's rear chamber can, each side, m. */
const CAN_CLEAR_M = 0.01;

/** What the driver's chamber inside a folded box needs. */
interface ChamberSpec {
  /** Inside air, driver displacement included, m3. */
  airM3: number;
  driver: Cutout;
  /** Rear-loaded: the driver is on the front baffle. Front-loaded: it hangs from the shelf and faces down into the horn. */
  driverOn: 'front' | 'shelf';
}
/** Least depth of the driver's chamber, m, when the driver's own depth is not known. */
const CHAMBER_MIN_DEPTH_M = 0.1;

/**
 * The box of a folded horn (spec v0.14), with the driver's chamber built into its top: six walls, a shelf over the first leg
 * (the chamber sits on it, the full width and as deep as its air needs, with a back wall of its own when shallower than the box),
 * one septum panel per fold, a rectangular mouth on the front when the leg count is even, and the opening in the shelf where the
 * chamber meets the first leg.
 */
function foldedCabinet(f: P.FoldLayout, throatM2: number, t: number, title = 'Folded horn', ch?: ChamberSpec): Cabinet {
  const wI = f.wI;
  let hcI = 0;
  let dc = 0;
  let throatD = 0;
  if (ch) {
    const dia = ch.driver.diameterM + 2 * HOLE_MARGIN;
    // the chamber holds the whole driver: as deep (or, hanging from the shelf, as high) as the driver reaches behind the wall it is
    // mounted on, plus the motor's clearance; the chamber's other side follows from the air, so the air is held where it can be
    const reach = ch.driver.mount ? Math.max(CHAMBER_MIN_DEPTH_M, ch.driver.mount.depthM + MOTOR_CLEAR_M - t) : CHAMBER_MIN_DEPTH_M;
    if (ch.driverOn === 'front') {
      hcI = Math.max(dia, ch.airM3 / (wI * f.dI));
      dc = Math.min(f.dI, Math.max(ch.airM3 / (wI * hcI), reach));
    } else {
      const h0 = Math.max(reach, ch.airM3 / (wI * f.dI));
      dc = Math.min(f.dI, Math.max(ch.airM3 / (wI * h0), dia));
      hcI = Math.max(reach, ch.airM3 / (wI * dc));
    }
    throatD = ch.driverOn === 'shelf' ? ch.driver.diameterM : Math.min(throatM2 / wI, dc);
  }
  const extra = ch ? hcI + t : 0; // the chamber and its roof sit above the legs; the old top wall is the shelf
  const g: P.BoxGeometry = { wI, hI: f.hI + extra, dI: f.dI, wO: f.wO, hO: f.hO + extra, dO: f.dO, braces: 0, netM3: 0 };
  const panels = P.boxPanels(g, t, false);
  if (ch) {
    panels.push({ name: 'Chamber shelf', l: wI, w: f.dI, qty: 1 });
    if (dc < f.dI - 1e-9) panels.push({ name: 'Chamber back wall', l: wI, w: hcI, qty: 1 });
  }
  // a sloped septum is cut to its length along the slope; the angle is in the name (positive: lower at the back)
  f.septaSlant.forEach((len, k) => panels.push({ name: f.style === 'tapered' ? `Fold septum ${k + 1} (sloped ${(Math.abs(f.septaAngle[k]!) * 180 / Math.PI).toFixed(1)} deg ${f.septaAngle[k]! >= 0 ? 'down to the back' : 'up to the back'})` : `Fold septum ${k + 1}`, l: len, w: f.wI, qty: 1 }));
  g.netM3 = f.wI * f.hI * f.dI - f.septaSlant.reduce((a, l) => a + f.wI * l * t, 0);
  const rect = (w: number, h: number): Cutout => ({ kind: 'port', shape: 'rect', wM: w, hM: h, diameterM: Math.max(w, h) });
  const holes: Hole[] = [];
  const cutouts: Cutout[] = [];
  if (ch?.driverOn === 'front') {
    holes.push({ ...ch.driver, cx: f.wO / 2, cy: t + hcI / 2 });
    cutouts.push(ch.driver);
  } else if (ch) cutouts.push(ch.driver); // on the shelf: not a baffle hole, but still a driver hole to gasket
  if (!ch) {
    const throat = rect(f.wI, Math.min(throatM2 / f.wI, f.heightsFront[0]!));
    holes.push({ ...throat, cx: f.wO / 2, cy: t + f.heightsFront[0]! / 2 });
    cutouts.push(throat);
  }
  if (f.mouthAtFront) {
    const last = f.heightsFront[f.heightsFront.length - 1]!;
    const mouth = rect(f.wI, last);
    holes.push({ ...mouth, cx: f.wO / 2, cy: g.hO - t - last / 2 });
    cutouts.push(mouth);
  }
  const septaArea = f.septaSlant.reduce((a, l) => a + 2 * f.wI * l, 0);
  const chamberAir = wI * hcI * dc;
  return { title, geometry: g, panels, cutouts, holes, fold: f, ...(ch ? { chamber: { heightM: hcI, depthM: dc, airM3: chamberAir, driverOn: ch.driverOn, throatDepthM: throatD, driverM: ch.driver.diameterM } } : {}), liningM2: ceilTenth(2 * (f.wI * g.hI + f.wI * f.dI + g.hI * f.dI) - f.wI * g.hI + septaArea) };
}

/** Warning when the chamber built into a folded box had to hold more air than designed. */
function chamberAirWarning(name: string, c: Cabinet, designedM3: number, u: Units): string | null {
  const ch = c.chamber;
  if (!ch || ch.airM3 <= designedM3 * (1 + 1e-6)) return null;
  const L = (m3: number): number => Math.round(m3 * 1000 * 10) / 10;
  return `${name}: the driver's chamber is built into the top of the folded box at its full ${fl(c.geometry.wI, u)} width, and the driver (${fl(ch.driverM, u)} across) and its frame need at least that much room, so it holds ${L(ch.airM3)} L, more than the ${L(designedM3)} L designed. A narrower horn gives a smaller chamber.`;
}


/**
 * The cabinet of a TQWT (spec v0.17): a straight column with a flat front (the baffle, driver on it), a closed top, the mouth open at
 * the bottom, and the exponential taper cut as straight sections of the back and trapezoid sides. Butt joints: the front runs the full height
 * and the closed top sits on the sides.
 */
function columnCabinet(col: P.Column, driverHole: Cutout, t: number): Cabinet {
  const wO = col.wI + 2 * t;
  const hO = col.lengthM + t;
  const dO = col.depthTopI + 2 * t;
  const g: P.BoxGeometry = { wI: col.wI, hI: col.lengthM, dI: col.depthTopI, wO, hO, dO, braces: 0, netM3: col.volumeM3 };
  const panels: P.Panel[] = [
    { name: 'Front baffle', l: wO, w: hO, qty: 1 },
    { name: 'Closed top', l: wO, w: col.depthTopI + t, qty: 1 },
  ];
  col.sections.forEach((s, k) => {
    panels.push({ name: `Back section ${k + 1}`, l: col.wI, w: s.slant, qty: 1 });
    panels.push({ name: `Side section ${k + 1} (trapezoid, bounding box)`, l: s.x2 - s.x1, w: Math.max(s.d1, s.d2) + t, qty: 2 });
  });
  const holes: Hole[] = [{ ...driverHole, cx: wO / 2, cy: t + col.driverFromTop }];
  const backArea = col.sections.reduce((a, s) => a + col.wI * s.slant, 0);
  const sideArea = col.sections.reduce((a, s) => a + (s.d1 + s.d2) * (s.x2 - s.x1), 0);
  return { title: 'TQWT column', geometry: g, panels, cutouts: [driverHole], holes, column: col, liningM2: ceilTenth(col.wI * col.lengthM + backArea + sideArea) };
}

/**
 * Whether a band's box follows the Width / Height / Depth proportions. A transmission line and a TQWT take their shape from the
 * line, and every horn from its flare (folded, or straight in its Horn box, 1.20): for those the proportions do nothing.
 */
export const usesProportions = (d: Design): boolean => d.type !== 'tline' && d.type !== 'tqwt' && d.type !== 'horn';

/** The Cookbook's interior height : width : depth ratios (p. 113): Thiele's 2.6 : 1.6 : 1, then 2 : 1.44 : 1 and 1.59 : 1.26 : 1. */
export const BOOK_PROPORTIONS: readonly { label: string; rw: number; rh: number; rd: number }[] = [
  { label: '2.6 : 1.6 : 1 (Thiele)', rw: 1.6, rh: 2.6, rd: 1 },
  { label: '2 : 1.44 : 1', rw: 1.44, rh: 2, rd: 1 },
  { label: '1.59 : 1.26 : 1', rw: 1.26, rh: 1.59, rd: 1 },
];

/** Equal interior dimensions share one standing wave: the Cookbook's ratios exist to avoid that. Returns the warning, or null. */
export function proportionWarning(name: string, g: { wI: number; hI: number; dI: number }): string | null {
  const dims = [g.wI, g.hI, g.dI];
  const pairs: [number, number, string][] = [[0, 1, 'width and height'], [0, 2, 'width and depth'], [1, 2, 'height and depth']];
  for (const [a, b, label] of pairs) {
    if (Math.abs(dims[a]! - dims[b]!) <= 0.05 * Math.max(dims[a]!, dims[b]!)) return `${name}: the ${label} are within 5 % of each other, so they share a standing wave. The Cookbook (p. 113) suggests height : width : depth of 2.6 : 1.6 : 1, 2 : 1.44 : 1 or 1.59 : 1.26 : 1; fibre fill matters more than the shape, but avoid equal sides.`;
  }
  return null;
}

/** Axial standing-wave frequencies of the interior, Hz (c / 2L): standard room-mode physics, not from the Cookbook. */
export const axialModesHz = (g: { wI: number; hI: number; dI: number }): { w: number; h: number; d: number } => ({ w: P.C / (2 * g.wI), h: P.C / (2 * g.hI), d: P.C / (2 * g.dI) });

function bandBuild(b: Band, name: string, shop: Project['shop'], u: Units): BandBuild {
  const d = b.design;
  const t = shop.thicknessMm / 1000;
  const outerT = outerOf(b.build, shop.thicknessMm);
  const driver = driverOf(d);
  const lay = d.layout;
  const warnings: string[] = [];
  // several drivers can share a cabinet only for sealed and ported boxes; each keeps its own design volume of air
  const shared = d.type === 'sealed' || d.type === 'ported';
  const n = shared ? b.perBox : 1;
  if (!shared && b.perBox > 1) warnings.push(`${name}: ${b.perBox} drivers per box is for sealed and ported boxes; this ${d.type} box is built with one driver per cabinet.`);
  const dm = designMount(d);
  const driverHole: Cutout = { kind: 'driver', diameterM: dm.cutoutM, mount: dm };
  // push-pull side by side: the second half of the drivers is mounted the other way round
  const side = lay.pushPull && lay.pushPullStyle === 'side' && n >= 2;
  const nOut = side ? (lay.mount === 'out' ? Math.ceil(n / 2) : Math.floor(n / 2)) : lay.mount === 'out' ? n : 0;
  const iso = isoBuild(d, n, dm, t);
  const dDisp = (n - nOut) * P.driverDisplacementMount(driver.sd, false) + nOut * P.driverDisplacementMount(driver.sd, true) + iso.disp;
  // a tapered box takes one driver, facing front, in the default layout; anything else is built rectangular (and says so below)
  const taperOk = n === 1 && !lay.pushPull && lay.cols === 0 && lay.facing === 'front';
  const cabinets: Cabinet[] = [];
  let horn: HornRows | null = null;
  const ports: PortBuild[] = [];
  const innerPorts: PortBuild[] = [];
  const extraDrivers: { name: string; qty: number }[] = [];
  let stuffing = 0;

  const portFor = (chamberL: number): PortBuild | null => {
    const lengthM = portLengthOf(d, chamberL);
    if (!(lengthM > 0)) {
      warnings.push(`${name}: the port does not fit (its length comes out negative), so the cut list has no port tube. Fix it on the box page.`);
      return null;
    }
    return portBuilt(d, lengthM);
  };
  const portsFor = (chamberL: number): PortBuild[] => {
    const one = portFor(chamberL);
    return one ? Array.from({ length: d.type === 'ported' ? n : 1 }, () => one) : [];
  };

  if (d.type === 'sealed') {
    cabinets.push(cabinet('Box', (n * d.volumeL) / 1000, dDisp, b, t, false, Array.from({ length: n }, () => driverHole), undefined, taperOk));
  } else if (d.type === 'ported') {
    ports.push(...portsFor(d.volumeL));
    const disp = dDisp + ports.reduce((a, x) => a + portDispOf(x, t, outerT), 0);
    cabinets.push(cabinet('Box', (n * d.volumeL) / 1000, disp, b, t, false, [...Array.from({ length: n }, () => driverHole), ...ports.map(portCut)], undefined, taperOk));
  } else if (d.type === 'passive') {
    const pr = prOf(d);
    const prHole: Cutout = { kind: 'driver', diameterM: 2 * Math.sqrt(pr.radiator.sdp / Math.PI) };
    const disp = dDisp + P.driverDisplacementMount(pr.radiator.sdp, false);
    cabinets.push(cabinet('Passive-radiator box', d.volumeL / 1000, disp, b, t, false, [driverHole, prHole], undefined, taperOk));
    extraDrivers.push({ name: `Passive radiator, ${fmtCm(prHole.diameterM * 100)} cm cone`, qty: 1 });
    warnings.push(pr.addedKg >= 0 ? `${name}: add ${Math.round(pr.addedKg * 1000)} g to the passive radiator (clay, lead or a metal weight stuck to the centre) to tune the box to ${Math.round(d.tuneHz)} Hz; check the tuning by measuring the impedance dip and adjust.` : `${name}: the passive radiator alone is heavier than ${Math.round(d.tuneHz)} Hz needs (it tunes to ${Math.round(pr.fbHz)} Hz). Use a lighter or more compliant radiator.`);
    warnings.push(`${name}: the radiator can sit on the baffle beside the driver or on another wall; the Cookbook finds its position and mutual coupling negligible. It needs room to travel about twice the driver's excursion.`);
  } else if (d.type === 'tline') {
    const geo = tlGeometryOf(d);
    const exitD = 2 * Math.sqrt(geo.exitM2 / Math.PI);
    const vol = tlLineVolumeM3(geo) + geo.chamberM3;
    const lineArea = (geo.startM2 + geo.exitM2) / 2;
    const profile = P.tlProfile(geo);
    // the line folded into stacked legs (the same layout as a folded horn): the narrowest width that gives a box under 2 m deep, 2 to 8 legs
    const sug = P.suggestFoldProfile(profile, Math.max(0.25, 1.5 * Math.sqrt(geo.startM2)), t, 'stepped');
    if (sug) {
      const f = P.foldProfile(profile, sug.widthM, sug.legs, sug.depthOutM, t, 'stepped');
      // one cabinet: the driver's chamber (the model's own, or a minimal one for the frame and magnet) is built into the top of the line's box
      const air = geo.chamberM3 + dDisp;
      const lineCab = foldedCabinet(f, geo.startM2, t, 'Transmission line', { airM3: air, driver: driverHole, driverOn: 'front' });
      cabinets.push(lineCab);
      const aw = chamberAirWarning(name, lineCab, air, u);
      if (aw) warnings.push(aw);
      warnings.push(`${name}: the line is folded into ${f.heights.length} legs of ${fl(f.leg, u)} (stepped: each leg has one height, the taper's at its middle), ${fl(f.wI, u)} wide inside. The path from the driver to the exit is ${fl(geo.lengthM, u)} and the area tapers from ${Math.round(geo.startM2 * 1e4)} to ${Math.round(geo.exitM2 * 1e4)} cm2 (mean ${Math.round(lineArea * 1e4)} cm2); the exit opens on the front. Bends are not modelled and the simulation treats the line as straight.`);
      if (geo.offset > 0) warnings.push(`${name}: the driver offset along the line is not in the cut list: the line is built from the driver end.`);
    } else {
      cabinets.push(cabinet('Transmission-line box', vol, dDisp, b, t, true, [driverHole, { kind: 'port', diameterM: exitD }]));
      warnings.push(`${name}: no fold of this line fits a box up to ${P.FOLD_MAX_DEPTH_M} m deep and ${P.FOLD_MAX_WIDTH_M} m wide, so it is built as one box with a septum. The path from the driver to the exit must be ${fl(geo.lengthM, u)} long with the area tapering from ${Math.round(geo.startM2 * 1e4)} to ${Math.round(geo.exitM2 * 1e4)} cm2: place the septum and angle it so the path runs the full length, and leave the exit opening on the baffle. The cut list does not shape the taper.`);
    }
    const kg = P.densityKgM3(d.tl.densityLb) * tlLineVolumeM3(geo) * geo.stuffedShare;
    stuffing += kg;
  } else if (d.type === 'bandpass') {
    ports.push(...portsFor(d.frontVolumeL));
    const disp = dDisp + ports.reduce((a, x) => a + portDispOf(x, t, outerT), 0);
    cabinets.push(cabinet('Band-pass box', (d.volumeL + d.frontVolumeL) / 1000, disp, b, t, true, [driverHole, ...ports.map(portCut)]));
    warnings.push(`${name}: the band-pass box is one cabinet; the divider belongs ${((d.volumeL / (d.volumeL + d.frontVolumeL)) * 100).toFixed(0)} % of the interior depth from the back, and the driver mounts on it.`);
  } else if (d.type === 'bandpass8') {
    // the outer front chamber's port exits on the baffle; port 1 is a tube through the divider between the front chambers; the rear port exits on the
    // baffle ('vented'), or is a tube through the divider the driver mounts on into the inner front chamber ('chain'), or does not exist ('sealed')
    const lay = d.bp8.layout;
    ports.push(...portsFor(d.frontVolumeL));
    const rearLen = bp8RearPortLengthM(d);
    const rearBuilt = rearLen > 0 ? portBuilt({ ...d, portShape: 'round', portDiameterCm: d.bp6.rearPortDiameterCm }, rearLen) : null;
    if (lay !== 'sealed' && !rearBuilt) warnings.push(`${name}: the rear port does not fit (its length comes out negative), so the cut list has no rear port tube. Fix it on the box page.`);
    if (lay === 'vented' && rearBuilt) ports.push(rearBuilt);
    const innerLen = bp8InnerPortLengthM(d);
    const inner: PortBuild[] = [];
    if (innerLen > 0) inner.push(portBuilt({ ...d, portShape: 'round', portDiameterCm: d.bp8.innerPortDiameterCm }, innerLen));
    else warnings.push(`${name}: port 1 does not fit (its length comes out negative), so the cut list has no tube for it. Fix it on the box page.`);
    if (lay === 'chain' && rearBuilt) inner.push(rearBuilt);
    innerPorts.push(...inner);
    const disp = dDisp + ports.reduce((a, x) => a + portDispOf(x, t, outerT), 0) + inner.reduce((a, x) => a + portDispOf(x, t), 0);
    const total = d.volumeL + d.bp8.innerVolumeL + d.frontVolumeL;
    cabinets.push(cabinet('8th-order band-pass box', total / 1000, disp, b, t, 2, [driverHole, ...ports.map(portCut)]));
    const layoutText = lay === 'sealed' ? 'The rear chamber is sealed (airtight, no port).' : lay === 'chain' ? `The rear chamber's ${fl(rearLen, u)} port is a tube through the driver's divider into the inner front chamber; the outer chamber's port is the only one on the baffle.` : `The outer chamber's port and the rear chamber's ${fl(rearLen, u)} port (a tube running forward through the front chambers) both exit on the baffle.`;
    warnings.push(`${name}: the ${lay === 'sealed' ? 'rear-sealed two-stage' : '8th-order'} box is one cabinet with two dividers. From the back: the rear chamber (${((d.volumeL / total) * 100).toFixed(0)} % of the interior depth), a divider the driver mounts on, the inner front chamber, a second divider carrying port 1 (${fl(innerLen, u)} long, ${fl(d.bp8.innerPortDiameterCm / 100, u)} across) between the front chambers, then the outer front chamber up to the baffle. ${layoutText}`);
  } else if (d.type === 'tqwt') {
    const geo = tlGeometryOf(d);
    const col = P.tqwtColumn(geo, driverHole.diameterM, HOLE_MARGIN);
    cabinets.push(columnCabinet(col, driverHole, t));
    warnings.push(`${name}: the TQWT is a column ${fl(col.wI + 2 * t, u)} wide, ${fl(col.lengthM + t, u)} tall, ${fl(col.depthTopI + 2 * t, u)} deep at the closed top and ${fl(col.depthMouthI + 2 * t, u)} at the mouth. The front is flat with the driver ${fl(col.driverFromTop, u)} below the closed top (${Math.round(d.tl.offsetPct)} % of the line); the back is ${col.sections.length} straight sloping sections that follow the line's taper, so the air is ${(col.volumeM3 * 1000).toFixed(0)} L against the line's ${(tlLineVolumeM3(geo) * 1000).toFixed(0)} L.`);
    warnings.push(`${name}: the mouth is open at the bottom: stand the column on feet at least ${fl(Math.max(col.depthMouthI, 0.05), u)} high so it can breathe, or close the bottom and cut a slot of the mouth area in the front or back near the floor. The line path runs straight down, so its length is the column height.`);
    if (col.depthMouthI < 0.05) warnings.push(`${name}: the mouth is only ${fl(col.depthMouthI, u)} deep at ${fl(col.wI, u)} wide: a narrow slot. The column is as narrow as the driver allows; use a smaller mouth only with a wider box.`);
    stuffing += P.densityKgM3(d.tl.densityLb) * tlLineVolumeM3(geo) * geo.stuffedShare;
  } else if (d.type === 'bandpass6') {
    // both ports exit on the baffle: the front chamber's own, then the rear chamber's (always round), which needs a duct through the divider
    ports.push(...portsFor(d.frontVolumeL));
    const rearLen = bp6RearPortLengthM(d);
    if (rearLen > 0) ports.push(portBuilt({ ...d, portShape: 'round', portDiameterCm: d.bp6.rearPortDiameterCm }, rearLen));
    else warnings.push(`${name}: the rear port does not fit (its length comes out negative), so the cut list has no rear port tube. Fix it on the box page.`);
    const disp = dDisp + ports.reduce((a, x) => a + portDispOf(x, t, outerT), 0);
    cabinets.push(cabinet('6th-order band-pass box', (d.volumeL + d.frontVolumeL) / 1000, disp, b, t, true, [driverHole, ...ports.map(portCut)]));
    warnings.push(`${name}: the 6th-order box is one cabinet; the divider belongs ${((d.volumeL / (d.volumeL + d.frontVolumeL)) * 100).toFixed(0)} % of the interior depth from the back, the driver mounts on it, and the rear chamber's ${fl(rearLen, u)} port runs forward through the front chamber to the baffle (its own tube, counted in the port volume). Both ports vent to the room.`);
  } else {
    const rear = d.horn.loading === 'rear';
    const bh = builtHorn(d, t); // the horn as built: folded with the recommended fold when the app folds it
    const view = compute(bh, t).horn;
    if (view?.fold) {
      const f = view.fold;
      // one cabinet: the driver's chamber is built into the top of the folded box (a front-loaded horn's throat chamber is the space under the shelf)
      const air = (rear ? Math.max(d.horn.throatChamberL, 0.05) : d.volumeL) / 1000 + dDisp;
      const foldCab = foldedCabinet(f, flareOf(d).throatM2, t, 'Folded horn', { airM3: air, driver: driverHole, driverOn: rear ? 'front' : 'shelf' });
      cabinets.push(foldCab);
      const aw = chamberAirWarning(name, foldCab, air, u);
      if (aw) warnings.push(aw);
      if (!f.feasible) warnings.push(`${name}: ${bh.horn.legs} folds cannot fit this flare at ${fl(bh.horn.widthCm / 100, u)} wide: the turns alone are longer than the horn. The cut list is a stand-in; use fewer folds or a wider horn.`);
      if (!f.mouthAtFront) warnings.push(`${name}: an odd number of legs ends the horn at the back of the box, so the folded box has no mouth on the front. Use an even number of legs.`);
      if (f.dI > bh.horn.depthCm / 100 - 2 * t + 1e-9) warnings.push(`${name}: ${bh.horn.legs} legs need ${fl(f.dO, u)} of outside depth, more than the ${fl(bh.horn.depthCm / 100, u)} asked for: the folded box is built ${fl(f.dO, u)} deep.`);
      warnings.push(rear ? `${name}: the folded horn is one cabinet: the driver is on the front at the top, its chamber is built behind it above a shelf, and the horn path starts through an opening in the shelf and folds down to the mouth. Bends and losses are not modelled.` : `${name}: the folded horn is one cabinet: the driver hangs from a shelf at the top, facing down into the horn, with its sealed rear chamber above the shelf. The throat chamber is the space under the shelf, not cut separately. Bends and losses are not modelled.`);
    } else if (view) {
      // a short front-loaded horn (a scoop or a long horn is always folded): straight inside its own box, the mouth in the front baffle
      horn = { sections: P.hornPanels(view.table.map((r) => ({ x: r.xCm / 100, h: r.heightCm / 100 })), d.horn.widthCm / 100, t) };
      cabinets.push(straightHornCabinet(d, horn.sections, driverHole, dDisp, t, name, u, warnings));
      if (d.horn.panelsCm.trim() === '') warnings.push(`${name}: no panel lengths are entered, so the horn is cut as ${view.table.length - 1} straight sections along the ideal flare. Enter panel lengths on the box page to build it as simulated.`);
    }
  }

  // a tapered shape that could not be built, and what a tapered box leaves out
  const wantShape = b.build.shape ?? 'box';
  if (wantShape !== 'box') {
    const tapered = cabinets.find((c) => c.taper);
    if (!tapered) {
      const why = !['sealed', 'ported', 'passive'].includes(d.type) ? `a ${d.type} box (a divider, a fold or a flare)` : `several drivers in a box, push-pull, columns or a baffle facing down`;
      warnings.push(`${name}: the ${wantShape === 'trapezoid' ? 'trapezoid' : 'tapered tower'} shape is for sealed, ported and passive-radiator boxes with one driver facing front; this has ${why}, so it is built rectangular.`);
    } else {
      const g = tapered.taper!;
      warnings.push(`${name}: the ${g.axis === 'plan' ? 'side walls angle in over the depth' : 'side walls lean in over the height'}: ${fl(g.wideO, u)} wide at the ${g.axis === 'plan' ? 'front' : 'bottom'}, ${fl(g.narrowO, u)} at the ${g.axis === 'plan' ? 'back' : 'top'}. Cut the sides to their slant length with the ends bevelled ${(Math.round(g.angleDeg * 10) / 10).toString()} degrees (${g.axis === 'plan' ? 'the edges that meet the front and the back' : 'the edges that meet the top and the bottom'}); the trapezoid panels are drawn on the Build page. The cut sizes are for butt joints: test-fit before cutting everything.`);
    }
  }

  // drivers, the port and the layout have to fit on the baffle
  const down = lay.facing === 'down';
  const custom = n > 1 || lay.cols > 0 || lay.pushPull || down || ports.some((x) => x.shape === 'rect');
  for (const c of cabinets) {
    if (c.fold || c.hornBox) continue; // a horn's openings are the flare's, not a driver and a port; its box is sized around them
    const baffle = Math.min(c.geometry.wO, c.geometry.hO);
    const holes = c.cutouts.map((x) => x.diameterM);
    if (!custom) {
      if (holes.length > 0 && Math.max(...holes) + 2 * HOLE_MARGIN > baffle) warnings.push(`${name}: the ${fl(Math.max(...holes), u)} hole does not fit the ${formatLength(c.geometry.wO * 1000, u)} x ${fl(c.geometry.hO, u)} baffle. Change the proportions or the volume.`);
      else if (holes.length === 2 && holes[0]! + holes[1]! + 3 * HOLE_MARGIN > Math.max(c.geometry.wO, c.geometry.hO)) warnings.push(`${name}: the driver and port holes do not both fit the baffle. Change the proportions.`);
    }
  }
  for (const c of cabinets) {
    if (c.taper?.axis !== 'height') continue;
    for (const h of holePositions(c)) {
      const wide = taperHoleNarrow(c.taper, h);
      if (wide !== null) warnings.push(`${name}: the ${fl(h.w, u)} ${h.kind === 'driver' ? 'driver' : 'port'} hole reaches ${fl(Math.max(wide - h.w, 0) / 2, u)} from the leaning side wall at its upper edge; the baffle is ${fl(wide, u)} wide there. Move it down, make the box taller or less tapered, or use a smaller hole.`);
    }
  }
  const main = cabinets[0];
  if (main?.fold) {
    main.magnetOut = lay.mount === 'out';
  } else if (custom && main && shared || (custom && main && (d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8'))) {
    const g = main.geometry;
    const bh = down ? g.dO : g.hO;
    const split = side ? { front: n, back: 0 } : pushPullSplit(n, lay.pushPull);
    if (lay.pushPull && n < 2) warnings.push(`${name}: push-pull needs at least two drivers in the box; this box has one.`);
    if (lay.pushPull && n % 2 === 1) warnings.push(`${name}: push-pull works in pairs; ${n} drivers leaves one unpaired ${side ? 'with the first magnet position' : 'on the front'}.`);
    const frontDrivers: Cutout[] = Array.from({ length: split.front }, (_, i) => (side ? { ...driverHole, magnetOut: (i < Math.ceil(n / 2)) === (lay.mount === 'out') } : driverHole));
    main.holes = gridHoles(frontDrivers, ports.map(portCut), lay.cols, g.wO, bh, main.walls?.sides ?? t, main.walls ? (down ? main.walls.back : main.walls.bottom) : t);
    if (split.back > 0) main.rearHoles = gridHoles(Array.from({ length: split.back }, () => driverHole), [], lay.cols, g.wO, bh);
    main.facing = lay.facing;
    main.magnetOut = lay.mount === 'out';
    main.clearanceM = down ? lay.clearanceCm / 100 : 0;
    fitHoles(name, main.holes, g.wO, bh, u, warnings);
    if (main.rearHoles) fitHoles(name, main.rearHoles, g.wO, bh, u, warnings);
    floorWarning(name, lay, driverHole.diameterM, u, warnings);
  } else if (main) {
    main.facing = lay.facing;
    main.magnetOut = lay.mount === 'out';
  }

  const dname = driverLabel(d);
  const parts = [...rectPortParts(ports, t), ...iso.parts];
  if (b.build.extraBraces?.length && !cabinets.some((c) => c.extraBraces)) warnings.push(braceShapeWarning(name));
  for (const c of cabinets) {
    if (c.fold || c.wedge || c.column || c.taper || c.hornBox) continue;
    const pw = proportionWarning(name, c.geometry);
    if (pw) warnings.push(pw);
  }
  return { name, summary: summary(d), count: b.count / n, driver: dname, drivers: [{ name: dname, qty: n * driversPer(d), ...driverPrice(d) }, ...extraDrivers], cabinets, horn, port: ports[0] ?? null, ports, ...(innerPorts.length ? { innerPorts } : {}), warnings, ...(parts.length ? { parts } : {}), ...(stuffing > 0 ? { stuffingKg: stuffing } : {}) };
}

/**
 * A tapered box whose baffle (the wide end: wI wide, hI high inside) is fixed: only the depth follows from the air. `solveTaper` scales
 * proportions, so the depth proportion that makes the scale 1 is found by passes (the braces' wood depends on the size).
 */
function solveTaperFixedBaffle(vNet: number, disp: number, wI: number, hI: number, taper: number, axis: P.TaperAxis, t: number, brace: P.Brace, shelfFrac: readonly number[] = [], braceFrac?: readonly number[]): P.TaperGeometry {
  let g = P.solveTaper(vNet, disp, wI, hI, 1, taper, axis, t, brace, shelfFrac, braceFrac);
  for (let pass = 0; pass < 8; pass++) {
    const rd = (vNet + disp + g.braceM3 + g.shelfM3) / (((1 + taper) / 2) * wI * hI);
    g = P.solveTaper(vNet, disp, wI, hI, rd, taper, axis, t, brace, shelfFrac, braceFrac);
  }
  return g;
}

/**
 * One cabinet for a loudspeaker: the baffle is the size asked for, the depth follows from the air its chambers hold plus
 * everything inside (drivers, port tubes, chamber partitions, braces). Drivers sit centred across the baffle in the
 * arrangement's order from the top, the whole stack a third of the way down; ports go under the lowest driver.
 */
export function speakerBuild(p: Project): BandBuild {
  const sp = p.speaker;
  const arr = arrangementOf(sp.arrangement);
  const name = 'Speaker';
  const u = p.units;
  const t = p.shop.thicknessMm / 1000;
  const outerT = outerOf(sp, p.shop.thicknessMm);
  const warnings: string[] = [];
  // a board per wall (1.48), rectangular cabinets only: the baffle size you asked for is the outside, so the inside loses each wall's own
  const bw0 = boxWallsOf(sp, t);
  const bwRect = bw0 && sp.boxShape === 'box' ? bw0 : undefined;
  if (bw0 && !bwRect) warnings.push(`${name}: a board per panel is for a rectangular cabinet; this ${sp.boxShape === 'trapezoid' ? 'trapezoid' : 'tower'} is built from the wall material throughout.`);
  const W = bwRect ?? P.sameWalls(t);
  const wI = Math.max(sp.baffleWidthCm / 100 - 2 * W.sides, MIN_INTERIOR);
  const hI = Math.max(sp.baffleHeightCm / 100 - W.top - W.bottom, MIN_INTERIOR);
  const drivers: BandBuild['drivers'] = [];
  const ports: BandBuild['ports'] = [];
  const prHoles: Cutout[] = [];
  const diameters: number[] = [];
  const mounts: Mount[] = [];
  let air = 0;
  let disp = 0;
  const isoParts: NonNullable<BandBuild['parts']> = [];
  arr.slots.forEach((spec, k) => {
    const s = sp.slots[k]!;
    const d = s.design;
    const driver = driverOf(d);
    const dname = driverLabel(d);
    drivers.push({ name: dname, qty: spec.count * driversPer(d), ...driverPrice(d) });
    const m = designMount(d);
    mounts.push(m);
    diameters.push(m.cutoutM);
    const iso = isoBuild(d, spec.count, m, t);
    isoParts.push(...iso.parts);
    disp += spec.count * P.driverDisplacementMount(driver.sd, d.layout.mount === 'out') + iso.disp;
    // an open-baffle driver has no chamber, and a tweeter has its sealed back built in: neither adds air or a partition
    if (s.open || spec.role === 'tweeter') return;
    air += d.volumeL / 1000;
    if (d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8' || d.type === 'horn' || d.type === 'tline' || d.type === 'tqwt') warnings.push(`${slotLabel(arr, k)}: a ${d.type} slot is built as a sealed chamber here; the cut list has no ${d.type === 'horn' ? 'horn' : d.type === 'tline' || d.type === 'tqwt' ? 'line' : 'divider'}. Use sealed, ported or passive radiator.`);
    if (d.type === 'passive') {
      // one radiator for each driver of the slot, each in its share of the air; its hole goes on the baffle with the others
      const each: Design = { ...d, volumeL: d.volumeL / spec.count };
      const pr = prOf(each);
      const prDia = 2 * Math.sqrt(pr.radiator.sdp / Math.PI);
      for (let i = 0; i < spec.count; i++) {
        prHoles.push({ kind: 'driver', diameterM: prDia });
        disp += P.driverDisplacementMount(pr.radiator.sdp, false);
      }
      drivers.push({ name: `Passive radiator, ${fmtCm(prDia * 100)} cm cone`, qty: spec.count });
      warnings.push(pr.addedKg >= 0 ? `${slotLabel(arr, k)}: add ${Math.round(pr.addedKg * 1000)} g to each passive radiator (clay, lead or a metal weight stuck to the centre) to tune the box to ${Math.round(d.tuneHz)} Hz; check the tuning by measuring the impedance dip and adjust.` : `${slotLabel(arr, k)}: each passive radiator alone is heavier than ${Math.round(d.tuneHz)} Hz needs (it tunes to ${Math.round(pr.fbHz)} Hz). Use a lighter or more compliant radiator.`);
    }
    if (d.type === 'ported') {
      for (let i = 0; i < spec.count; i++) {
        const lengthM = portLengthOf(d, d.volumeL / spec.count);
        if (!(lengthM > 0)) {
          warnings.push(`${slotLabel(arr, k)}: the port does not fit (its length comes out negative), so the cut list has no port tube. Fix the tuning, diameter or volume.`);
          break;
        }
        const built = portBuilt(d, lengthM);
        ports.push(built);
        disp += portDispOf(built, t, outerT);
      }
    }
  });
  // chambers in baffle order from the top: a shared slot is one chamber (where it first appears), separate ones one per driver
  const chamberAir: number[] = [];
  const seen = new Set<number>();
  for (const k of arr.layout) {
    const s = sp.slots[k]!;
    const spec = arr.slots[k]!;
    if (s.open || spec.role === 'tweeter') continue;
    if (sp.chambers === 'separate') chamberAir.push(s.design.volumeL / spec.count);
    else if (!seen.has(k)) {
      seen.add(k);
      chamberAir.push(s.design.volumeL);
    }
  }
  const partitions = Math.max(chamberAir.length - 1, 0);
  // the other brace kinds (1.33) in a rectangular cabinet; the magnet support reaches the deepest driver
  const spExtra = sp.extraBraces ?? [];
  const spReach = Math.max(0, ...mounts.map((m) => m.depthM - W.front + MOTOR_CLEAR_M));
  let braces = 0;
  let nBraces = 0;
  let dI = MIN_DEPTH;
  for (let pass = 0; pass < 8; pass++) {
    // the shelves are wI x dI x t each, so their wood grows with the depth: solve for it directly
    dI = Math.max((air + disp + braces) / (wI * Math.max(hI - partitions * W.inner, MIN_INTERIOR)), MIN_DEPTH);
    nBraces = P.braceCount(sp.brace, dI);
    braces = nBraces * P.braceVolume(wI, hI, W.inner) + P.extraBracesVolume(spExtra, wI, hI, dI, W.inner, spReach);
  }
  // a trapezoid or tower: the baffle is its wide end; it needs one chamber, one column, a baffle facing front and the ports under the drivers
  const lay1 = sp.slots[0]!.design.layout;
  const wantShape = sp.boxShape;
  const taperOk = lay1.cols <= 1 && lay1.facing === 'front';
  // the air above each chamber partition, as a share of all of it: where the shelves go
  const totalAir = chamberAir.reduce((a, b) => a + b, 0);
  let running = 0;
  const shelfFrac = chamberAir.slice(0, -1).map((a) => (running += a) / totalAir);
  const tg = wantShape !== 'box' && taperOk ? solveTaperFixedBaffle(air, disp, wI, hI, sp.taper, wantShape === 'trapezoid' ? 'plan' : 'height', t, sp.brace, shelfFrac, sp.braceAt) : undefined;
  if (wantShape !== 'box' && !tg) warnings.push(`${name}: the ${wantShape === 'trapezoid' ? 'trapezoid' : 'tapered tower'} shape needs one column of drivers and a baffle facing front; this has ${lay1.cols > 1 ? 'several columns' : 'a baffle facing down'}, so it is built rectangular.`);
  if (tg) {
    dI = tg.dI;
    nBraces = tg.braces;
    warnings.push(`${name}: the ${tg.axis === 'plan' ? 'side walls angle in over the depth' : 'side walls lean in over the height'}: ${fl(tg.wideO, u)} wide at the ${tg.axis === 'plan' ? 'front' : 'bottom'}, ${fl(tg.narrowO, u)} at the ${tg.axis === 'plan' ? 'back' : 'top'}, ${fl(tg.dO, u)} deep, sides at ${tg.angleDeg.toFixed(1)} degrees (bevel the edges). The baffle is the wide end, so its width and height are the ones you asked for.`);
  }
  const g: P.BoxGeometry = tg
    ? { wI: tg.wideI, hI: tg.hI, dI: tg.dI, wO: tg.wideO, hO: tg.hO, dO: tg.dO, braces: tg.braces, braceAt: tg.braceAt, netM3: tg.netM3 }
    : P.outsideOf({ wI, hI, dI, wO: 0, hO: 0, dO: 0, braces: nBraces, braceAt: P.braceSpots(nBraces, dI, W.inner, sp.braceAt), netM3: wI * hI * dI - disp - braces - partitions * wI * dI * W.inner }, W);
  const panels = tg ? P.taperPanels(tg) : [...P.boxPanels(g, bwRect ?? t, false), ...withT(P.extraBracePanels(spExtra, wI, hI, dI, spReach), bwRect?.inner)];
  if (tg && spExtra.length) warnings.push(`${name}: the shelf, dowel, rib, corner, block and magnet braces are for a rectangular cabinet; this ${wantShape === 'trapezoid' ? 'trapezoid' : 'tower'} is built without them.`);
  if (partitions > 0 && !tg) panels.push({ name: 'Chamber partition', l: wI, w: dI, qty: partitions, ...(bwRect ? { t: bwRect.inner } : {}) });
  // each shelf sits where the air above it has run out: the interior is shared out in proportion to the chambers' air
  const shelves = tg ? tg.shelfAt : shelfFrac.map((f) => hI * f);

  // the holes: drivers in layout order from the top, then the ports. One column (the default) stacks them; more columns lay the
  // same order out row by row. A baffle facing down is the bottom panel, so its height is the depth.
  const lay0 = sp.slots[0]!.design.layout;
  const down = lay0.facing === 'down';
  const baffleH = down ? g.dO : g.hO;
  const pp = sp.portPos;
  // the back wall: the narrow end of a plan trapezoid, otherwise as wide as the baffle (a tower's back is a trapezoid like its front)
  const rearW = tg?.axis === 'plan' ? tg.narrowO : g.wO;
  const portHoles = ports.map(portCut);
  // a port under the drivers (the default) is part of the stack; one beside a driver or on the back is placed after it
  const below = pp.place === 'below';
  const slotHoles = below ? portHoles.filter((x) => x.onWall) : [];
  const stack: Cutout[] = [...arr.layout.map((k) => ({ kind: 'driver' as const, diameterM: diameters[k]!, mount: mounts[k]! })), ...(below ? portHoles.filter((x) => !x.onWall) : []), ...prHoles];
  let holes: Hole[];
  if (lay0.cols > 1) {
    holes = gridHoles(arr.layout.map((k) => ({ kind: 'driver' as const, diameterM: diameters[k]!, mount: mounts[k]! })), [...(below ? portHoles : []), ...prHoles], lay0.cols, g.wO, baffleH, W.sides, down ? W.back : W.bottom);
  } else {
    const room = (h: Cutout): number => h.diameterM + 2 * frameRing(h);
    const total = stack.reduce((a, h) => a + room(h), 0) + HOLE_GAP * Math.max(stack.length - 1, 0);
    let y = Math.max(HOLE_MARGIN - (stack[0] ? frameRing(stack[0]) : 0), (baffleH - total) / 3);
    const top = y;
    holes = stack.map((h) => {
      // a chamber shelf across this hole: the hole (and everything after it) moves down to clear the shelf by a hole gap, so each
      // driver sits wholly inside one chamber and no motor runs into a shelf. Shelves are measured from the top of the interior.
      if (!down) {
        for (const s of shelves) {
          const shelfTop = W.top + s - HOLE_GAP;
          const shelfBottom = W.top + s + W.inner + HOLE_GAP;
          if (y < shelfBottom && y + room(h) > shelfTop) y = shelfBottom;
        }
      }
      const cy = y + room(h) / 2;
      y += room(h) + HOLE_GAP;
      return { ...h, cx: g.wO / 2, cy };
    });
    // a slot lies on the bottom wall (or against a side when it stands up), not in the stack
    for (const sl of slotHoles) holes.push(sl.hM! > sl.wM! ? { ...sl, cx: W.sides + sl.wM! / 2, cy: baffleH / 2 } : { ...sl, cx: g.wO / 2, cy: baffleH - (down ? W.back : W.bottom) - sl.hM! / 2 });
    const bottom = holes.length ? Math.max(...holes.map((h) => h.cy + h.diameterM / 2)) : 0;
    const widest = Math.max(...stack.map((h) => h.diameterM));
    if (widest + 2 * HOLE_MARGIN > g.wO) warnings.push(`${name}: the ${fl(widest, u)} hole does not fit the ${formatLength(g.wO * 1000, u)} wide baffle. Make the baffle wider or choose a smaller driver.`);
    if (Math.max(top + total, bottom) + HOLE_MARGIN > baffleH + 1e-9) warnings.push(`${name}: the drivers and ports do not all fit the ${fl(baffleH, u)} high baffle. Make it taller.`);
  }
  let rearHoles: Hole[] | undefined;
  if (portHoles.length && !below) {
    const dx = pp.dxCm / 100;
    const dy = pp.dyCm / 100;
    if (pp.place === 'rear') {
      // on the back wall, seen from behind: a third of the way down, centred, then nudged
      rearHoles = portHoles.map((h, i) => ({ ...h, cx: rearW / 2 + dx + i * (sizeOf(h).w + HOLE_GAP), cy: baffleH / 3 + dy }));
    } else {
      // beside the first (top) or last (bottom) driver of the layout, on its right or left; further ports continue outwards
      const ref = holes[pp.place.startsWith('top') ? 0 : arr.layout.length - 1]!;
      const dir = pp.place.endsWith('right') ? 1 : -1;
      let edge = ref.cx + (dir * sizeOf(ref).w) / 2;
      portHoles.forEach((h) => {
        const w = sizeOf(h).w;
        edge += dir * HOLE_GAP;
        holes.push({ ...h, cx: edge + (dir * w) / 2 + dx, cy: ref.cy + dy });
        edge += dir * w;
      });
    }
  }
  if (lay0.cols > 1 || !below) fitHoles(name, holes, g.wO, baffleH, u, warnings);
  if (rearHoles) fitHoles(`${name} (back wall)`, rearHoles, rearW, baffleH, u, warnings);
  floorWarning(name, lay0, Math.max(...stack.map((h) => h.diameterM)), u, warnings);
  const parts = [...rectPortParts(ports, t), ...isoParts];
  const cab: Cabinet = { title: 'Cabinet', geometry: g, panels, cutouts: [...stack, ...slotHoles, ...(below ? [] : portHoles)], holes, ...(bwRect ? { walls: bwRect } : {}), ...(rearHoles ? { rearHoles } : {}), shelves, facing: down ? 'down' : 'front', clearanceM: down ? lay0.clearanceCm / 100 : 0, magnetOut: sp.slots.some((s) => s.design.layout.mount === 'out'), liningM2: tg ? taperLining(tg) : ceilTenth(2 * (g.wI * g.hI + g.wI * g.dI + g.hI * g.dI) - g.wI * g.hI), ...(tg ? { taper: tg } : {}), ...(!tg && spExtra.length ? { extraBraces: { items: spExtra, reachM: spReach } } : {}) };
  if (tg?.axis === 'height') {
    for (const h of [...holePositions(cab), ...holePositions(cab, true)]) {
      const wide = taperHoleNarrow(tg, h);
      if (wide !== null) warnings.push(`${name}: the ${fl(h.w, u)} ${h.kind === 'driver' ? 'driver' : 'port'} hole reaches ${fl(Math.max(wide - h.w, 0) / 2, u)} from the leaning side wall at its upper edge; the baffle is ${fl(wide, u)} wide there. Move it down, make the speaker taller or less tapered, or use a smaller hole.`);
    }
  }
  const sums = arr.slots.map((spec, k) => `${slotLabel(arr, k)}: ${driverOf(sp.slots[k]!.design).name}`);
  return { name, summary: `${arr.label}. ${sums.join(', ')}`, count: sp.quantity, driver: drivers[0]!.name, drivers, cabinets: [cab], horn: null, port: ports[0] ?? null, ports, warnings, ...(parts.length ? { parts } : {}) };
}

const sizeOf = (c: Cutout): { w: number; h: number } => (c.shape === 'rect' ? { w: c.wM!, h: c.hM! } : { w: c.diameterM, h: c.diameterM });
/** How much a driver's frame reaches past its cut-out on each side, m (0 for a port): holes are spaced by their frames (1.20). */
const frameRing = (c: Cutout): number => (c.kind === 'driver' && c.mount ? Math.max((c.mount.outsideM - c.diameterM) / 2, 0) : 0);

/**
 * Where a driver's frame (its outside diameter) runs past the baffle's edge, or over another driver's frame or a port opening (1.20).
 * Holes are laid out by their cut-outs with a gap that clears ordinary frames; a database driver with a wide flange, or a crowded
 * baffle, can still overlap, and that cannot be built.
 */
export function frameClashes(name: string, holes: readonly HolePos[], wO: number, hO: number, u: Units): string[] {
  const out: string[] = [];
  const frameR = (h: HolePos): number => (h.kind === 'driver' && h.mount ? Math.max(h.mount.outsideM, 2 * h.r) / 2 : h.r);
  holes.forEach((h, i) => {
    if (h.kind !== 'driver' || !h.mount) return;
    const r = frameR(h);
    if (h.cx - r < -1e-9 || h.cx + r > wO + 1e-9 || h.cy - r < -1e-9 || h.cy + r > hO + 1e-9) out.push(`${name}: a ${fl(2 * r, u)} driver frame runs past the edge of the ${formatLength(wO * 1000, u)} x ${fl(hO, u)} baffle. Make the baffle bigger or choose a smaller driver.`);
    holes.forEach((o, j) => {
      if (j <= i && o.kind === 'driver') return;
      if (j === i) return;
      // the other hole's footprint: a driver's frame, a round port's circle, a rectangular port's box (the nearest point of it)
      const overlap = o.shape === 'rect'
        ? Math.hypot(Math.max(Math.abs(h.cx - o.cx) - o.w / 2, 0), Math.max(Math.abs(h.cy - o.cy) - o.h / 2, 0)) < r - 1e-9
        : Math.hypot(h.cx - o.cx, h.cy - o.cy) < r + frameR(o) - 1e-9;
      if (overlap) out.push(`${name}: a driver's ${fl(2 * r, u)} frame overlaps ${o.kind === 'driver' ? "another driver's frame" : 'a port opening'}. Space them further apart, use a bigger baffle or a smaller part.`);
    });
  });
  return [...new Set(out)];
}

/**
 * Drivers on the baffle, `cols` to a row (0: all in one row), rows centred; the ports in the driver row after them when there is
 * one row and it fits the width, otherwise in a row under them. Positions in metres from the top-left of the baffle.
 * With one column count of 0 and round holes this is the car box's original row layout, unchanged.
 */
export function gridHoles(drivers: Cutout[], allPorts: Cutout[], cols: number, wO: number, hO: number, wallM?: number, wallY = wallM): Hole[] {
  // a slot against a wall (when the wall's thickness is known) is placed on its wall, not in a row
  const slots = wallM === undefined ? [] : allPorts.filter((x) => x.onWall);
  const ports = allPorts.filter((x) => !slots.includes(x));
  const perRow = cols > 0 ? cols : Math.max(drivers.length, 1);
  const rowWidth = (row: Cutout[]): number => row.reduce((a, b) => a + sizeOf(b).w + 2 * frameRing(b), 0) + HOLE_GAP * Math.max(row.length - 1, 0);
  const rowHeight = (row: Cutout[]): number => (row.length ? Math.max(...row.map((b) => sizeOf(b).h + 2 * frameRing(b))) : 0);
  const driverRows: Cutout[][] = [];
  for (let i = 0; i < drivers.length; i += perRow) driverRows.push(drivers.slice(i, i + perRow));
  const oneRow = driverRows.length === 1 && ports.length > 0 && rowWidth([...drivers, ...ports]) + 2 * HOLE_MARGIN <= wO;
  const rows: Cutout[][] = oneRow ? [[...drivers, ...ports]] : [...driverRows, ...(ports.length ? [ports] : [])];
  const total = rows.reduce((a, r) => a + rowHeight(r), 0) + HOLE_GAP * Math.max(rows.length - 1, 0);
  // the edge margin keeps the cut-outs off the edge; a frame may reach into it
  const ring = Math.max(0, ...[...drivers, ...ports].map(frameRing));
  let y = Math.max(HOLE_MARGIN - ring, (hO - total) / 2);
  const out: Hole[] = [];
  for (const row of rows) {
    let x = Math.max(HOLE_MARGIN - ring, (wO - rowWidth(row)) / 2);
    const h = rowHeight(row);
    for (const item of row) {
      const w = sizeOf(item).w + 2 * frameRing(item);
      out.push({ ...item, cx: x + w / 2, cy: y + h / 2 });
      x += w + HOLE_GAP;
    }
    y += h + HOLE_GAP;
  }
  for (const sl of slots) {
    const sz = sizeOf(sl);
    out.push(sz.h > sz.w ? { ...sl, cx: wallM! + sz.w / 2, cy: hO / 2 } : { ...sl, cx: wO / 2, cy: hO - wallY! - sz.h / 2 });
  }
  return out;
}

/** The front speakers of a car install: the checks they add, their drivers and the adapter ring parts. */
function carFrontExtras(fr: CarSub['front']): { ring: FrontRing | null; warnings: string[]; drivers: BandBuild['drivers']; parts: NonNullable<BandBuild['parts']> } {
  const ring = fr.enabled ? ringOf(fr) : null;
  const warnings: string[] = [];
  const drivers: BandBuild['drivers'] = [];
  const parts: NonNullable<BandBuild['parts']> = [];
  if (fr.enabled) {
    warnings.push(...checkFront(fr).warnings);
    const wName = wooferName(fr);
    drivers.push({ name: `${wName} (front, one each side)`, qty: 2, ...(fr.wooferDriver?.price !== undefined ? { price: fr.wooferDriver.price } : {}) });
    if (fr.type === 'component') drivers.push({ name: `${tweeterName(fr)} tweeter (front, one each side)`, qty: 2, ...(fr.tweeterDriver?.price !== undefined ? { price: fr.tweeterDriver.price } : {}) });
    if (ring) parts.push({ part: ring.title, l: ring.outer.wCm / 100, w: ring.outer.hCm / 100, qty: 2, note: `${fmtCm(ring.thicknessCm)} cm thick; cut ${ring.outer.kind === 'round' ? 'a round' : 'an oval'} ring: the size listed is the outside's bounding rectangle, the cut-out is ${ring.inner.kind === 'round' ? `${fmtCm(ring.inner.wCm)} cm round` : `${fmtCm(ring.inner.wCm)} x ${fmtCm(ring.inner.hCm)} cm oval`}` });
  }
  return { ring, warnings, drivers, parts };
}

/**
 * The car subwoofer enclosure: sealed or ported, one box shared by all the subs (each sees its share of the air, each ported
 * sub has its own port), rectangular or a wedge, checked against the space it has to fit. A band-pass install is built the
 * way a PA band-pass is, one box per sub.
 */
export function carBuild(p: Project): BandBuild {
  const c = p.car;
  const d = c.design;
  const name = 'Subwoofer';
  const u = p.units;
  const t = p.shop.thicknessMm / 1000;
  const driver = driverOf(d);
  const dname = driverLabel(d);
  if (d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8') {
    // one box per sub: every volume of the install's air is shared out (the 8th-order box's inner front chamber too)
    const n = c.count;
    const band: Band = {
      design: { ...d, volumeL: d.volumeL / n, frontVolumeL: d.frontVolumeL / n, bp8: { ...d.bp8, innerVolumeL: d.bp8.innerVolumeL / n } },
      count: c.count,
      series: c.series,
      perBox: 1,
      ampPowerW: c.ampPowerW,
      ampLoadOhm: c.ampLoadOhm,
      ampMinLoadOhm: c.ampMinLoadOhm,
      build: c.build,
      trimDb: 0,
      delayMs: 0,
      invert: false,
      solo: false,
      mute: false,
      placement: DEFAULT_PLACEMENT,
    };
    const bb = bandBuild(band, name, p.shop, u);
    if (c.shape === 'wedge') bb.warnings.push(`${name}: a band-pass box is built rectangular; the wedge shape is for sealed, ported and passive-radiator boxes.`);
    // the boxes side by side against the vehicle space
    const g0 = bb.cabinets[0]!.geometry;
    const outsideAll: [number, number, number] = [g0.wO * n, g0.hO, g0.dO];
    const spc = c.space;
    const spaceDims: [number, number, number] | null = spc.id !== 'none' ? [spc.wCm / 100, spc.hCm / 100, spc.dCm / 100] : null;
    const fitsAll = !spaceDims || (outsideAll[0] <= spaceDims[0] + 1e-9 && outsideAll[1] <= spaceDims[1] + 1e-9 && outsideAll[2] <= spaceDims[2] + 1e-9);
    if (spaceDims && !fitsAll) bb.warnings.push(`${name}: ${n > 1 ? `the ${n} boxes side by side are` : 'the box is'} ${formatLength(outsideAll[0] * 1000, u)} x ${formatLength(outsideAll[1] * 1000, u)} x ${fl(outsideAll[2], u)} outside and the space is ${formatLength(spaceDims[0] * 1000, u)} x ${formatLength(spaceDims[1] * 1000, u)} x ${fl(spaceDims[2], u)}. Use a smaller box or another space.`);
    bb.fit = { fits: fitsAll, outside: outsideAll, space: spaceDims };
    const fx = carFrontExtras(c.front);
    bb.warnings.push(...fx.warnings);
    bb.drivers.push(...fx.drivers);
    if (fx.parts.length) bb.parts = [...(bb.parts ?? []), ...fx.parts];
    if (fx.ring) bb.rings = [fx.ring];
    return bb;
  }
  const warnings: string[] = [];
  if (d.type === 'horn' || d.type === 'tline' || d.type === 'tqwt') warnings.push(`${name}: ${d.type === 'horn' ? 'a horn' : d.type === 'tline' ? 'a transmission line' : 'a TQWT'} is built as a sealed box here (a car has no room for it). Use sealed, ported, passive radiator or band-pass.`);
  const ports: BandBuild['ports'] = [];
  const lay = d.layout;
  const side = lay.pushPull && lay.pushPullStyle === 'side' && c.count >= 2;
  const nOut = side ? (lay.mount === 'out' ? Math.ceil(c.count / 2) : Math.floor(c.count / 2)) : lay.mount === 'out' ? c.count : 0;
  const iso = isoBuild(d, c.count, designMount(d), t);
  let disp = (c.count - nOut) * P.driverDisplacementMount(driver.sd, false) + nOut * P.driverDisplacementMount(driver.sd, true) + iso.disp;
  if (d.type === 'ported') {
    for (let i = 0; i < c.count; i++) {
      const lengthM = portLengthOf(d, d.volumeL / c.count);
      if (!(lengthM > 0)) {
        warnings.push(`${name}: the port does not fit (its length comes out negative), so the cut list has no port tube. Fix the tuning, diameter or volume.`);
        break;
      }
      const built = portBuilt(d, lengthM);
      ports.push(built);
      disp += portDispOf(built, t, outerOf(c.build, p.shop.thicknessMm));
    }
  }
  const prHoles: Cutout[] = [];
  let prDriver: { name: string; qty: number } | null = null;
  if (d.type === 'passive') {
    // one radiator for each sub, each in its share of the air; the holes go on the baffle with the subs'
    const pr = prOf({ ...d, volumeL: d.volumeL / c.count });
    const prDia = 2 * Math.sqrt(pr.radiator.sdp / Math.PI);
    for (let i = 0; i < c.count; i++) {
      prHoles.push({ kind: 'driver', diameterM: prDia });
      disp += P.driverDisplacementMount(pr.radiator.sdp, false);
    }
    prDriver = { name: `Passive radiator, ${fmtCm(prDia * 100)} cm cone`, qty: c.count };
    warnings.push(pr.addedKg >= 0 ? `${name}: add ${Math.round(pr.addedKg * 1000)} g to each passive radiator (clay, lead or a metal weight stuck to the centre) to tune the box to ${Math.round(d.tuneHz)} Hz; check the tuning by measuring the impedance dip and adjust.` : `${name}: each passive radiator alone is heavier than ${Math.round(d.tuneHz)} Hz needs (it tunes to ${Math.round(pr.fbHz)} Hz). Use a lighter or more compliant radiator.`);
  }
  const vNet = d.volumeL / 1000;
  const o = c.build;
  const wedge = c.shape === 'wedge';
  const dm = designMount(d);
  const driverDia = dm.cutoutM;
  const split = side ? { front: c.count, back: 0 } : pushPullSplit(c.count, lay.pushPull);
  if (lay.pushPull && c.count < 2) warnings.push(`${name}: push-pull needs at least two subs; this install has one.`);
  if (lay.pushPull && c.count % 2 === 1) warnings.push(`${name}: push-pull works in pairs; ${c.count} subs leaves one unpaired on the front.`);
  const down = lay.facing === 'down' && !wedge;
  if (lay.facing === 'down' && wedge) warnings.push(`${name}: a wedge box cannot fire down; it is built firing front.`);
  const frontDrivers0: Cutout[] = Array.from({ length: split.front }, (_, i) => ({ kind: 'driver', diameterM: driverDia, mount: dm, ...(side ? { magnetOut: (i < Math.ceil(c.count / 2)) === (lay.mount === 'out') } : {}) }));
  const rearDrivers0: Cutout[] = Array.from({ length: split.back }, () => ({ kind: 'driver', diameterM: driverDia, mount: dm }));
  let g: P.BoxGeometry;
  let panels: P.Panel[];
  let cabWedge: P.WedgeGeometry | undefined;
  let baffleH: number;
  let outside: [number, number, number];
  let lining: number;
  let carReach = 0;
  // a board per wall (1.48)
  const bw = boxWallsOf(o, t);
  const W = bw ?? P.sameWalls(t);
  if (wedge) {
    const w = P.solveWedge(vNet, disp, o.rw, o.rh, o.rd, c.taper, W);
    cabWedge = w;
    g = { wI: w.wI, hI: w.slantO - W.top - W.bottom, dI: w.dBottomI, wO: w.wO, hO: w.slantO, dO: w.dBottomI + W.front + W.back, braces: 0, netM3: w.netM3 };
    panels = P.wedgePanels(w, bw);
    baffleH = w.slantO;
    outside = [w.wO, w.hO, w.dBottomI + W.front + W.back];
    lining = ceilTenth(w.wI * w.hI + w.wI * w.dBottomI + w.wI * w.dTopI + w.hI * (w.dBottomI + w.dTopI));
  } else {
    carReach = reachOf(frontDrivers0, W.front);
    const g0 = P.solveBox(vNet, disp, o.rw, o.rh, o.rd, W.inner, o.brace, false, o.braceAt, o.extraBraces ?? [], carReach);
    g = bw ? P.outsideOf(g0, bw) : g0;
    panels = [...P.boxPanels(g, bw ?? t, false), ...withT(P.extraBracePanels(o.extraBraces ?? [], g.wI, g.hI, g.dI, carReach), bw?.inner)];
    baffleH = g.hO;
    outside = [g.wO, g.hO, g.dO];
    lining = ceilTenth(2 * (g.wI * g.hI + g.wI * g.dI + g.hI * g.dI) - g.wI * g.hI);
  }
  if (down) baffleH = g.dO;
  let holes = gridHoles(frontDrivers0, [...ports.map(portCut), ...prHoles], lay.cols, g.wO, baffleH, W.sides, down ? W.back : W.bottom);
  if (cabWedge) {
    // a slot on the bottom of a wedge lies level on the bottom panel (1.30): its opening in the slope is taller by slant / height
    const k = cabWedge.slantO / cabWedge.hO;
    holes = holes.map((h) => (slotSlide(h) === 'x' ? { ...h, hM: h.hM! * k, cy: baffleH - (W.bottom + h.hM! / 2) * k } : h));
  }
  const rearHoles = rearDrivers0.length ? gridHoles(rearDrivers0, [], lay.cols, g.wO, baffleH) : undefined;
  const cutouts: Cutout[] = holes.map((h) => ({ kind: h.kind, diameterM: h.diameterM, shape: h.shape, wM: h.wM, hM: h.hM, ...(h.mount ? { mount: h.mount } : {}), ...(h.onWall ? { onWall: true } : {}) }));
  // the holes must stay inside the baffle with a margin: the placement starts at the margin when a row is wider than the baffle
  const ext = holes.map((h) => ({ ...sizeOf(h), cx: h.cx, cy: h.cy }));
  const left = Math.min(...ext.map((h) => h.cx - h.w / 2));
  const right = Math.max(...ext.map((h) => h.cx + h.w / 2));
  const topEdge = Math.min(...ext.map((h) => h.cy - h.h / 2));
  const bottomEdge = Math.max(...ext.map((h) => h.cy + h.h / 2));
  if (left < HOLE_MARGIN - 1e-9 || right > g.wO - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the holes in a row do not fit the ${formatLength(g.wO * 1000, u)} wide baffle. Make the box wider or use fewer or smaller subs.`);
  if (topEdge < HOLE_MARGIN - 1e-9 || bottomEdge > baffleH - HOLE_MARGIN + 1e-9) warnings.push(`${name}: the sub${ports.length ? 's and ports' : 's'} do not fit the ${fl(baffleH, u)} high baffle. Make the box taller${wedge ? ' or less sloped' : ''}.`);
  if (rearHoles) fitHoles(name, rearHoles, g.wO, baffleH, u, warnings);
  floorWarning(name, { ...lay, facing: down ? 'down' : 'front' }, driverDia, u, warnings);
  // the driver needs depth behind the baffle: the shallowest part of the box is the top of a wedge
  const need = mountDepthCm(driver.name) / 100;
  const depth = cabWedge ? Math.min(cabWedge.dBottomI, cabWedge.dTopI) : g.dI;
  if (need > 0 && depth < need) warnings.push(`${name}: the box is ${fl(depth, u)} deep inside and this driver needs about ${fl(need, u)} behind the baffle. Make it deeper or choose a shallow-mount sub.`);

  // a port runs along the depth of the box: one longer than the inside is deep has to be folded
  const longest = ports.length ? Math.max(...ports.map((x) => x.lengthM)) : 0;
  const portRoom = cabWedge ? Math.min(...holes.filter((h) => h.kind === 'port').map((h) => wedgePortRoom(cabWedge!, h.cy, W.bottom, slotSlide(h) === 'x'))) : g.dI;
  if (longest > portRoom + 1e-9) warnings.push(`${name}: the ports are ${fl(longest, u)} long and the box ${cabWedge ? `has ${fl(portRoom, u)} of room behind the baffle` : `is ${fl(portRoom, u)} deep inside`}. Fold them (a bent tube or a slot port), use a narrower port, tune higher or add air.`);
  const sp = c.space;
  const limited = sp.id !== 'none';
  const space: [number, number, number] | null = limited ? [sp.wCm / 100, sp.hCm / 100, sp.dCm / 100] : null;
  const fits = !space || (outside[0] <= space[0] + 1e-9 && outside[1] <= space[1] + 1e-9 && outside[2] <= space[2] + 1e-9);
  if (space && !fits) warnings.push(`${name}: the box is ${formatLength(outside[0] * 1000, u)} x ${formatLength(outside[1] * 1000, u)} x ${fl(outside[2], u)} outside and the space is ${formatLength(space[0] * 1000, u)} x ${formatLength(space[1] * 1000, u)} x ${fl(space[2], u)}. Use Fit to the space, a smaller box, or a wedge.`);

  // the front speakers: the adapter rings they sit on, and what the fit check says
  const fx = carFrontExtras(c.front);
  warnings.push(...fx.warnings);
  const frontDrivers = fx.drivers;
  const ring = fx.ring;
  if (wedge && o.extraBraces?.length) warnings.push(braceShapeWarning(name));
  const parts: NonNullable<BandBuild['parts']> = [...iso.parts, ...rectPortParts(ports, t, cabWedge ? (Math.atan2(cabWedge.dBottomI - cabWedge.dTopI, cabWedge.hO) * 180) / Math.PI : undefined), ...fx.parts];
  const cab: Cabinet = { title: wedge ? 'Wedge box' : 'Box', geometry: g, panels, cutouts, holes, ...(bw ? { walls: bw } : {}), ...(rearHoles ? { rearHoles } : {}), facing: down ? 'down' : 'front', magnetOut: lay.mount === 'out', clearanceM: down ? lay.clearanceCm / 100 : 0, wedge: cabWedge, outside, liningM2: lining, ...(!wedge && o.extraBraces?.length ? { extraBraces: { items: o.extraBraces, reachM: carReach } } : {}) };
  const sum = `${c.count > 1 ? `${c.count} x ` : ''}${driver.name}, ${fmtL(d.volumeL)} L ${d.type}${wedge ? ' wedge' : ''}`;
  return { name, summary: sum, count: 1, driver: dname, drivers: [{ name: dname, qty: c.count * driversPer(d), ...driverPrice(d) }, ...(prDriver ? [prDriver] : []), ...frontDrivers], cabinets: [cab], horn: null, port: ports[0] ?? null, ports, warnings, fit: { fits, outside, space }, parts, rings: ring ? [ring] : [] };
}

const fmtCm = (v: number): string => (Math.round(v * 10) / 10).toString();
const fmtL = (v: number): string => (v < 10 ? v.toFixed(1) : v.toFixed(0));

/** Where a brace-frame row's braces go, behind the inside of the front ("Brace frame 2 of 3" is the second one); empty for other rows. */
export function bracePlaces(c: Cabinet, pn: P.Panel, u: Units): string {
  if (!pn.name.startsWith('Brace frame')) return '';
  const at = c.taper?.braceAt ?? c.geometry.braceAt ?? [];
  const k = /Brace frame (\d+) of/.exec(pn.name);
  const here = k ? at.slice(Number(k[1]) - 1, Number(k[1])) : at;
  return here.length ? `${here.map((z) => fl(z, u)).join(', ')} behind the inside of the front` : '';
}

/** What a cut-list row says about a panel: a window to cut out, a trapezoid's outline, a bevel. */
export function panelNote(pn: P.Panel, u: Units): string {
  const bits: string[] = [];
  if (pn.name.endsWith('frame') || pn.name.startsWith('Brace frame')) bits.push('cut the window out');
  if (pn.name === 'Shelf brace') bits.push('cut out the middle, about half its area, leaving a frame; glue it to the sides, front and back');
  if (pn.name === 'Rib brace') bits.push('glue it up the inside of a side panel, on edge');
  if (pn.name === 'Corner brace (triangle)') bits.push('rip each strip corner to corner into a triangle; glue it into an upright corner');
  if (pn.name === 'Block brace') bits.push('glue it to the middle of a side panel');
  if (pn.name === 'Magnet support brace') bits.push('glue it to the back wall; notch the front end round the driver motor and pad it with felt');
  if (pn.poly) {
    const top = pn.poly[2]![0] - pn.poly[3]![0];
    bits.push(`trapezoid: ${fl(pn.poly[1]![0] - pn.poly[0]![0], u)} on one edge and ${fl(top, u)} on the parallel one; the bounding rectangle is listed`);
  }
  if (pn.bevelDeg !== undefined) bits.push(`bevel ${(Math.round(pn.bevelDeg * 10) / 10).toString()} degrees on ${pn.bevelEdges ?? 'its ends'}`);
  return bits.join('; ');
}

/** Air speeds the port fit tries, m/s: the clean target first, then a little faster each step up to the most it should run. */
const FIT_SPEEDS: readonly number[] = Array.from({ length: P.PORT_SPEED_MAX - P.PORT_SPEED_TARGET + 1 }, (_, k) => P.PORT_SPEED_TARGET + k);
/** Steps of a PA box's depth when even the fastest port does not fit: 10 % deeper each, up to about 4 times. */
const FIT_GROW: readonly number[] = Array.from({ length: 16 }, (_, k) => 1.1 ** k);

/**
 * Whether every front port of a build fits inside its cabinet: the tube inside the box (its length less the baffle it passes through,
 * outer layer included) must end at least one port diameter (the round equivalent) short of the opposite wall, so the air can turn.
 * A baffle facing down sends the port up, so the room is the height.
 */
/**
 * Room for a port behind a wedge's sloping baffle (1.30), m, from its opening `cy` down the slope from the top edge. A port runs square to
 * the baffle, back and down, until it meets the back or the bottom panel; a slot lying level on the bottom (`level`) runs straight back.
 */
export function wedgePortRoom(w: P.WedgeGeometry, cy: number, t: number, level = false): number {
  const delta = w.dBottomI - w.dTopI;
  const y = w.hO - (cy * w.hO) / w.slantO;
  const back = w.dBottomI - (delta * y) / w.hO; // straight back from the face at this height
  if (level) return back;
  return Math.min((back * w.slantO) / w.hO, delta > 1e-12 ? ((y - t) * w.slantO) / delta : Infinity);
}

/** Whether a grown box still takes its widest hole across its baffle (a deeper box holding the same air has a smaller face). */
const facesFit = (bb: BandBuild): boolean => bb.cabinets.every((c) => c.cutouts.every((h) => sizeOf(h).w + 2 * HOLE_MARGIN <= c.geometry.wO + 1e-9 && sizeOf(h).h + 2 * HOLE_MARGIN <= c.geometry.hO + 1e-9));

export function portsFit(bb: BandBuild, frontM: number, facingDown = false): boolean {
  const c = bb.cabinets[0];
  if (!c || bb.ports.length === 0) return true;
  const room = facingDown ? c.geometry.hI : c.wedge ? Math.min(c.wedge.dTopI, c.wedge.dBottomI) : c.geometry.dI;
  return bb.ports.every((x) => x.lengthM - frontM <= room - x.diameterM + 1e-9);
}

const speedText = (ps: P.PortSpeed, powerW: number, who: string): string =>
  `air speed in the port ${ps.speedMs.toFixed(1)} m/s at ${Math.round(powerW)} W per driver (${who})${ps.limited ? ', the cone held at Xmax' : ''}`;
const speedWarning = (name: string, ps: P.PortSpeed): string | null =>
  ps.speedMs > P.PORT_SPEED_MAX + 1e-9 ? `${name}: the air in the port reaches ${ps.speedMs.toFixed(1)} m/s, above ${P.PORT_SPEED_MAX} m/s: expect port noise. Widen the port, use more ports or turn on Size the port for air speed.` : null;

/**
 * A PA band's build with its port sized for air speed (1.20). With Size the port on: the port for 17 m/s at the band's amplifier;
 * where its tube does not fit the box, 18, 19 ... up to 30 m/s; then the box 10 % deeper at a time with the air held, until it fits.
 * Off: the port as typed, with a warning when it does not fit. Either way the band notes the air speed.
 */
function fitBand(b: Band, name: string, shop: Project['shop'], u: Units): BandBuild {
  const d = b.design;
  if (d.type !== 'ported') return bandBuild(b, name, shop, u);
  const power = bandDriverPowerW(b);
  const down = d.layout.facing === 'down';
  const frontM = baffleDepthOf(b.build, shop.thicknessMm, down);
  const at = (des: Design, grow: number): BandBuild => bandBuild({ ...b, design: des, build: { ...b.build, rd: b.build.rd * grow } }, name, shop, u);
  let des = d;
  let grow = 1;
  let v = at(d, 1);
  let fits = portsFit(v, frontM, down);
  if (d.portAuto) {
    search: for (const g of FIT_GROW) {
      for (const sp of g === 1 ? FIT_SPEEDS : [P.PORT_SPEED_MAX]) {
        des = portForSpeed(d, power, sp);
        grow = g;
        v = at(des, g);
        fits = portsFit(v, frontM, down) && (g === 1 || facesFit(v));
        if (fits) break search;
      }
    }
  }
  const ps = portSpeedOf(des, power)!;
  v.notes = [`${name}: port ${portLabel(des)}${v.port ? `, ${fl(v.port.lengthM, u)} long` : ''}; ${speedText(ps, power, "the band's amplifier")}.`];
  if (d.portAuto && grow > 1 + 1e-9 && fits) v.notes.push(`${name}: the port did not fit at ${P.PORT_SPEED_MAX} m/s, so the box is ${Math.round((grow - 1) * 100)} % deeper than its proportions (the air is the same; the tuning holds).`);
  const sw = speedWarning(name, ps);
  if (sw) v.warnings.push(sw);
  if (!fits && d.portAuto) {
    // nothing fitted: the fastest port in the box as proportioned, and say why
    des = portForSpeed(d, power, P.PORT_SPEED_MAX);
    v = at(des, 1);
    v.notes = [`${name}: port ${portLabel(des)}${v.port ? `, ${fl(v.port.lengthM, u)} long` : ''}; ${speedText(portSpeedOf(des, power)!, power, "the band's amplifier")}.`];
  }
  if (!fits) v.warnings.push(`${name}: the port tube is longer than the box is deep (it must end a port's width short of the back wall). ${d.portAuto ? 'A deeper box with the same air is too small across for the driver: use a bigger box or a higher tuning.' : 'Turn on Size the port for air speed, narrow the port or make the box deeper.'}`);
  return v;
}

/** The home speaker with its ported slots sized for air speed (1.20): each at its driver's rated power, 17 m/s and up to 30 where the tube does not fit; the cabinet's depth comes from its air, so it does not grow. */
function fitSpeaker(p: Project): BandBuild {
  const sp = p.speaker;
  const arr = arrangementOf(sp.arrangement);
  const frontM = baffleDepthOf(sp, p.shop.thicknessMm, sp.slots[0]!.design.layout.facing === 'down');
  const ported = arr.slots.map((spec, k) => ({ k, count: spec.count, s: sp.slots[k]! })).filter((x) => x.s.design.type === 'ported' && !x.s.open);
  const withSpeed = (speed: number): Project => ({
    ...p,
    speaker: {
      ...sp,
      slots: sp.slots.map((s, k) => {
        const x = ported.find((y) => y.k === k);
        return x && s.design.portAuto ? { ...s, design: portForSpeed(s.design, driverOf(s.design).pe, speed, s.design.volumeL / x.count) } : s;
      }),
    },
  });
  let q = p;
  let v = speakerBuild(p);
  let fits = portsFit(v, frontM);
  if (ported.some((x) => x.s.design.portAuto)) {
    for (const speed of FIT_SPEEDS) {
      q = withSpeed(speed);
      v = speakerBuild(q);
      fits = portsFit(v, frontM);
      if (fits) break;
    }
  }
  v.notes = [];
  for (const x of ported) {
    const des = q.speaker.slots[x.k]!.design;
    const power = driverOf(des).pe;
    const ps = portSpeedOf(des, power, des.volumeL / x.count);
    if (!ps) continue;
    v.notes.push(`${slotLabel(arr, x.k)}: port ${portLabel(des)}; ${speedText(ps, power, "the driver's rated power")}.`);
    const sw = speedWarning(slotLabel(arr, x.k), ps);
    if (sw) v.warnings.push(sw);
  }
  if (!fits) v.warnings.push('Speaker: a port tube is longer than the cabinet is deep (it must end a port\'s width short of the back wall). Make the baffle smaller so the cabinet gets deeper, use a narrower port, or put the port on the back.');
  return v;
}

/**
 * The speaker's front baffle for the diffraction model (1.50): its outside outline and where each slot's drivers sit on it, m from the
 * top-left, as the cut list places them (drivers moved by hand included). Null when the baffle fires at the floor.
 */
export function speakerBaffle(p: Project): BaffleGeo | null {
  const sp = p.speaker;
  const bb = fitSpeaker(p);
  const c = bb.cabinets[0]!;
  if (c.facing === 'down') return null;
  if (sp.driverAt?.length && !sp.slots.some((s) => isIso(s.design))) placeDrivers(c, sp.driverAt, bb.name, p.units, []);
  const front = wallsWithHoles(c).find((w) => w.wall === 'front');
  const layout = arrangementOf(sp.arrangement).layout;
  const spots = (front?.holes ?? []).filter((h) => h.kind === 'driver' && h.dk !== undefined && h.dk < layout.length).map((h) => ({ slot: layout[h.dk!]!, x: h.cx, y: h.cy }));
  return { outline: frontOutline(c), spots };
}

/** A cabinet's front baffle outline, outside, m from the top-left: a tower's narrows towards the top; a plan trapezoid's front is its wide end. */
function frontOutline(c: Cabinet): [number, number][] {
  const tg = c.taper;
  const w = tg ? tg.wideO : c.geometry.wO;
  const h = c.geometry.hO;
  return tg?.axis === 'height' ? [[(w - tg.narrowO) / 2, 0], [(w + tg.narrowO) / 2, 0], [w, h], [0, h]] : [[0, 0], [w, 0], [w, h], [0, h]];
}

/**
 * Each active PA band's front baffle for the system sum (1.51), when the band asks for a baffle model: the outline and its drivers'
 * centres (slot 0), as the cut list places them. Null for a band without one, and for a horn, a folded horn, a line or a baffle facing
 * the floor (no flat front baffle with the drivers on it).
 */
export function bandBaffles(p: Project): (BaffleGeo | null)[] {
  return p.bands.slice(0, p.nBands).map((b, k) => {
    if (!b.build.baffle) return null;
    const bb = fitBand(b, bandName(p.nBands, k), p.shop, p.units);
    const c = bb.cabinets[0];
    // a folded horn's driver can sit on its front, in its chamber; a straight horn's sits on a board inside its horn box, so no front holes
    if (!c || c.fold || c.column || c.wedge || c.facing === 'down') return null;
    if (b.build.driverAt?.length && !isIso(b.design)) placeDrivers(c, b.build.driverAt, bb.name, p.units, []);
    const front = wallsWithHoles(c).find((w) => w.wall === 'front');
    const spots = (front?.holes ?? []).filter((h) => h.kind === 'driver').map((h) => ({ slot: 0, x: h.cx, y: h.cy }));
    return spots.length ? { outline: frontOutline(c), spots } : null;
  });
}

/** The car subwoofer with its port sized for air speed (1.20): at the amplifier's power shared over the subs, 17 m/s and up to 30 where the tube does not fit the box. */
function fitCar(p: Project): BandBuild {
  const c = p.car;
  const d = c.design;
  if (d.type !== 'ported') return carBuild(p);
  const power = c.ampPowerW / c.count;
  const chamberL = d.volumeL / c.count;
  const frontM = baffleDepthOf(c.build, p.shop.thicknessMm, d.layout.facing === 'down');
  let des = d;
  let grow = 1;
  let v = carBuild(p);
  if (d.portAuto) {
    search: for (const g of FIT_GROW) {
      for (const speed of g === 1 ? FIT_SPEEDS : [P.PORT_SPEED_MAX]) {
        des = portForSpeed(d, power, speed, chamberL);
        grow = g;
        v = carBuild({ ...p, car: { ...c, design: des, build: { ...c.build, rd: c.build.rd * g } } });
        if (portsFit(v, frontM) && (g === 1 || facesFit(v))) break search;
      }
    }
    if (!(portsFit(v, frontM) && (grow === 1 || facesFit(v)))) {
      grow = 1;
      des = portForSpeed(d, power, P.PORT_SPEED_MAX, chamberL);
      v = carBuild({ ...p, car: { ...c, design: des } });
    }
  }
  const ps = portSpeedOf(des, power, chamberL)!;
  v.notes = [`Subwoofer: port ${portLabel(des)}; ${speedText(ps, power, "the amplifier's power shared over the subs")}.`];
  if (grow > 1 + 1e-9) v.notes.push(`Subwoofer: the port did not fit at ${P.PORT_SPEED_MAX} m/s, so the box is ${Math.round((grow - 1) * 100)} % deeper than its proportions (the air is the same; the tuning holds). Check it still fits the space.`);
  const sw = speedWarning('Subwoofer', ps);
  if (sw) v.warnings.push(sw);
  return v;
}

/** A double baffle's outer layer: the hole a driver's frame sits in, its outside diameter plus this, m (1 mm all round). */
export const OUTER_HOLE_CLEARANCE_M = 0.002;

/**
 * The outer baffle's holes (1.20): every hole of the inner baffle at the same place, a driver's widened to its frame (outside diameter
 * plus 2 mm) so the ring sits flush, a port's unchanged.
 */
export function outerHoles(c: Cabinet): Hole[] {
  return holePositions(c).map((h) => {
    const base: Cutout = h.shape === 'rect' ? { kind: h.kind, shape: 'rect', wM: h.w, hM: h.h, diameterM: 2 * h.r } : { kind: h.kind, diameterM: 2 * h.r };
    if (h.kind === 'driver' && h.mount) return { ...base, diameterM: h.mount.outsideM + OUTER_HOLE_CLEARANCE_M, cx: h.cx, cy: h.cy };
    return { ...base, cx: h.cx, cy: h.cy };
  });
}

/** The outer baffle as a cabinet of its own for the drawings and the SVG: the same outline, the outer holes where the inner ones are (1.20). */
export function outerCabinet(c: Cabinet): Cabinet {
  const holes = outerHoles(c);
  return { ...c, title: `${c.title}, outer baffle`, holes, cutouts: holes, rearHoles: undefined };
}

/**
 * Puts a double baffle on a build (1.20): each cabinet whose front is a plain baffle gets an outer baffle the same outline, with the
 * holes of outerHoles, glued over it. Folded, wedge and column boxes, horns and a baffle facing down keep a single baffle, with a
 * warning. The outer layer's thickness against each driver's flange is checked: a flange thicker than the layer stands proud.
 */
function applyDoubleBaffle(bb: BandBuild, outerM: number, u: Units): void {
  if (!(outerM > 0)) return;
  const name = bb.name;
  if (bb.cabinets.some((c) => c.wedge || c.column || c.facing === 'down')) {
    bb.warnings.push(`${name}: a double baffle is for a plain front baffle; this box keeps a single baffle.`);
    return;
  }
  for (const c of bb.cabinets) {
    const front = c.panels.find((pn) => pn.name.startsWith('Front baffle'));
    if (!front || c.cutouts.length === 0) continue;
    c.outerM = outerM;
    const holes = outerHoles(c);
    const sizes = [...new Set(holes.filter((h) => h.kind === 'driver').map((h) => fl(h.diameterM, u)))].join(', ');
    const note = `glued over the front baffle; driver holes ${sizes} for the frames to sit in`;
    // its own board (1.48): nested on the sheets of that thickness
    c.panels.push({ ...front, name: bb.cabinets.length === 1 ? 'Outer baffle' : `Outer baffle (${c.title})`, t: outerM, note });
    // the ports and a horn's mouth are the inner baffle's own openings (checked there); only the frame-sized driver holes are new
    fitHoles(`${name} (outer baffle)`, holes.filter((h) => h.kind === 'driver'), c.geometry.wO, c.geometry.hO, u, bb.warnings);
    const mounts = new Set(holePositions(c).filter((x) => x.kind === 'driver' && x.mount).map((x) => x.mount!));
    for (const m of mounts) {
      if (m.flangeM > outerM + 1e-9) bb.warnings.push(`${name}: the driver's flange is ${fl(m.flangeM, u)} thick, more than the ${fl(outerM, u)} outer baffle, so the ring stands ${fl(m.flangeM - outerM, u)} proud. Use thicker stock for the outer baffle or rebate it.`);
      else if (outerM - m.flangeM > 0.002) (bb.notes ??= []).push(`${name}: the driver's ring sits ${fl(outerM - m.flangeM, u)} below the face of the outer baffle${m.estimated ? ' (its flange thickness is estimated)' : ''}; outer stock as thick as the flange makes it flush.`);
    }
  }
}

export function computeBuild(p: Project): BuildView {
  const wallM = p.shop.thicknessMm / 1000;
  const bands0 = p.kind === 'speaker' ? [fitSpeaker(p)] : p.kind === 'car' ? [fitCar(p)] : p.bands.slice(0, p.nBands).map((b, k) => fitBand(b, bandName(p.nBands, k), p.shop, p.units));
  const bands = bands0;
  // drivers placed by hand (1.46): first, so the ports and the double baffle see where they went
  const driverAt = p.kind === 'speaker' ? [p.speaker.driverAt] : p.kind === 'car' ? [p.car.build.driverAt] : p.bands.slice(0, p.nBands).map((b) => b.build.driverAt);
  const iso = p.kind === 'speaker' ? [p.speaker.slots.some((s) => isIso(s.design))] : p.kind === 'car' ? [isIso(p.car.design)] : p.bands.slice(0, p.nBands).map((b) => isIso(b.design));
  bands.forEach((bb, k) => {
    const at = driverAt[k];
    if (!at?.length) return;
    if (iso[k] || bb.horn) {
      bb.warnings.push(`${bb.name}: the drivers stay where the design puts them (${iso[k] ? 'an isobaric pair is built round its tunnel on the front' : "a horn's driver sits at its throat"}).`);
      return;
    }
    for (const c of bb.cabinets) placeDrivers(c, at, bb.name, p.units, bb.warnings);
  });
  // ports moved by hand (1.26): every cabinet of the band, before anything reads the holes
  const portAt = p.kind === 'speaker' ? [p.speaker.portAt] : p.kind === 'car' ? [p.car.build.portAt] : p.bands.slice(0, p.nBands).map((b) => b.build.portAt);
  bands.forEach((bb, k) => {
    const at = portAt[k];
    if (!at?.length) return;
    for (const c of bb.cabinets) {
      // on another wall first (1.47), then the offsets of the ports on their own wall
      placePorts(c, at, bb.name, p.units, bb.warnings);
      c.portShift = at.map((s) => ({ dx: s.dxCm / 100, dy: s.dyCm / 100 }));
      bb.warnings.push(...portGapWarnings(bb.name, c, p.units), ...portDepthWarnings(bb.name, c, bb.ports, p.units));
    }
  });
  // the walls holes were put on by hand: holes that overlap there
  for (const bb of bands) {
    for (const c of bb.cabinets) {
      if (!c.wallHoles) continue;
      const frames = wallFrames(c, wallOf(c));
      for (const [w, hs] of Object.entries(c.wallHoles) as [DriverWall, Hole[]][]) bb.warnings.push(...frameClashes(`${bb.name} (${w} wall)`, hs.map((h) => holePos(h, h.cx, h.cy)), frames[w]!.w, frames[w]!.h, p.units));
    }
  }
  if (p.kind === 'speaker') applyDoubleBaffle(bands[0]!, outerOf(p.speaker, p.shop.thicknessMm), p.units);
  else if (p.kind === 'car') applyDoubleBaffle(bands[0]!, outerOf(p.car.build, p.shop.thicknessMm), p.units);
  else bands.forEach((bb, k) => applyDoubleBaffle(bb, outerOf(p.bands[k]!.build, p.shop.thicknessMm), p.units));
  for (const bb of bands) for (const c of bb.cabinets) if (!c.fold) bb.warnings.push(...frameClashes(bb.name, holePositions(c), c.taper ? c.taper.wideO : c.geometry.wO, c.wedge ? c.wedge.slantO ?? c.geometry.hO : c.geometry.hO, p.units));
  const cutList: CutRow[] = [];
  const raw: { label: string; band: number; l: number; w: number; t: number; poly?: [number, number][] }[] = [];
  // more than one board in the build (1.48): every cut-list line says its own
  const boards = new Set([wallM, ...bands.flatMap((b) => b.cabinets.flatMap((c) => c.panels.map((pn) => pn.t ?? wallM)))].map((x) => Math.round(x * 1e6)));
  const add = (band: BandBuild, part: string, l: number, w: number, qtyEach: number, note: string, poly?: [number, number][], t = wallM): void => {
    const qty = qtyEach * band.count;
    const n = [boards.size > 1 ? `${fl(t, p.units)} board` : '', note].filter(Boolean).join('; ');
    cutList.push({ band: band.name, part, l: mm(l), w: mm(w), qty, note: band.count > 1 ? `${n}${n ? '; ' : ''}${band.count} cabinets` : n, ...(boards.size > 1 ? { tMm: Math.round(t * 1e5) / 100 } : {}) });
    for (let i = 0; i < qty; i++) raw.push({ label: `${band.name} ${part}`, band: bands.indexOf(band), l, w, t, ...(poly ? { poly } : {}) });
  };
  for (const bb of bands) {
    for (const c of bb.cabinets) {
      for (const pn of c.panels) add(bb, bb.cabinets.length > 1 ? `${c.title}: ${pn.name}` : pn.name, pn.l, pn.w, pn.qty, [panelNote(pn, p.units), bracePlaces(c, pn, p.units), wallHoleNote(c, pn, p.units), pn.note].filter(Boolean).join('; '), pn.poly, pn.t);
    }
    for (const pt of bb.parts ?? []) add(bb, pt.part, pt.l, pt.w, pt.qty, pt.note);
    bb.horn?.sections.forEach((s, k) => {
      const u = p.units;
      add(bb, `Horn ${k + 1}: top and bottom`, s.slant, s.width, 2, 'straight, across the horn width');
      add(bb, `Horn ${k + 1}: sides`, s.sideLen, s.sideH, 2, s.sidePoly ? `trapezoid: ${fl(s.sideH, u)} on one edge and ${fl(s.sidePoly[2]![0] - s.sidePoly[3]![0], u)} on the parallel one, ${fl(s.sideLen, u)} apart; the bounding rectangle is listed` : 'rectangle', s.sidePoly);
    });
  }

  const sheetL = p.shop.sheetLmm / 1000;
  const sheetW = p.shop.sheetWmm / 1000;
  // one layout per board (1.48), thickest first; sheets numbered on across the boards
  const byBoard = [...new Set(raw.map((r) => r.t))].sort((a, b) => b - a);
  const placements: P.Placement[] = new Array(raw.length);
  const sheetT: number[] = [];
  const perBoard: { t: number; sheets: number; used: number }[] = [];
  for (const t of byBoard) {
    const idx = raw.flatMap((r, i) => (r.t === t ? [i] : []));
    const pk = P.packNested(idx.map((i) => raw[i]!), sheetL, sheetW, p.shop.kerfMm / 1000);
    const first = sheetT.length;
    idx.forEach((i, k) => {
      const pl = pk.placements[k]!;
      placements[i] = pl.sheet < 0 ? pl : { ...pl, sheet: pl.sheet + first };
    });
    for (let s = 0; s < pk.sheets; s++) sheetT.push(t);
    perBoard.push({ t, sheets: pk.sheets, used: idx.filter((i) => placements[i]!.sheet >= 0).reduce((a, i) => a + (placements[i]!.poly ? P.polyArea(placements[i]!.poly!) : placements[i]!.w * placements[i]!.h), 0) });
  }
  const packed = { sheets: sheetT.length, placements };
  const pieces = raw.map((r, i) => ({ label: r.label, band: r.band, placement: packed.placements[i]! }));
  const warnings = bands.flatMap((b) => b.warnings);
  const oversize = [...new Set(pieces.filter((x) => x.placement.sheet < 0).map((x) => x.label))];
  for (const label of oversize) warnings.push(`${label} is larger than a ${formatLength(p.shop.sheetLmm, p.units)} x ${fl(p.shop.sheetWmm / 1000, p.units)} sheet: split it or choose a bigger sheet. It is left off the sheet count.`);
  const usedArea = pieces.filter((x) => x.placement.sheet >= 0).reduce((a, x) => a + (x.placement.poly ? P.polyArea(x.placement.poly) : x.placement.w * x.placement.h), 0);
  const waste = packed.sheets > 0 ? 1 - usedArea / (packed.sheets * sheetL * sheetW) : 0;

  const jointM = raw.reduce((a, r) => a + 2 * (r.l + r.w), 0) / 2;
  const bom: BomLine[] = [];
  for (const b of perBoard) {
    if (b.sheets === 0) continue;
    const w = 1 - b.used / (b.sheets * sheetL * sheetW);
    const tMm = b.t === wallM ? p.shop.thicknessMm : Math.round(b.t * 1e5) / 100;
    bom.push({ item: `Sheet ${formatLength(p.shop.sheetLmm, p.units)} x ${formatLength(p.shop.sheetWmm, p.units)} ${p.units}, ${fl(b.t, p.units)}`, qty: b.sheets, unit: 'sheets', note: `${(w * 100).toFixed(0)} % waste with this layout`, key: 'sheet', sheet: { thicknessMm: tMm, lengthMm: p.shop.sheetLmm, widthMm: p.shop.sheetWmm } });
  }
  const byDriver = new Map<string, { qty: number; price?: number }>();
  for (const bb of bands) {
    for (const dr of bb.drivers) {
      const have = byDriver.get(dr.name);
      const price = have?.price ?? dr.price;
      byDriver.set(dr.name, { qty: (have?.qty ?? 0) + bb.count * dr.qty, ...(price !== undefined ? { price } : {}) });
    }
  }
  for (const [name, x] of byDriver) bom.push({ item: name, qty: x.qty, unit: 'pcs', note: '', ...(x.price !== undefined ? { unitPrice: x.price } : {}) });
  for (const bb of bands) {
    const tubes = new Map<string, { qty: number; port: (typeof bb.ports)[number] }>();
    for (const port of [...bb.ports, ...(bb.innerPorts ?? [])]) {
      if (port.shape === 'rect') continue;
      const key = `${port.diameterM}/${port.lengthM}`;
      tubes.set(key, { qty: (tubes.get(key)?.qty ?? 0) + bb.count, port });
    }
    for (const { qty, port } of tubes.values()) bom.push({ item: `Round port tube, ${fl(port.diameterM, p.units)} inside, ${fl(port.lengthM, p.units)} long`, qty, unit: 'pcs', note: `${bb.name}; cut from longer stock`, key: 'portTubeM', per: port.lengthM });
  }
  // dowel braces (1.33): stock, not sheet; each spans the inside width of its box
  const dowels = new Map<number, number>(); // diameter -> metres
  for (const b of bands) for (const c of b.cabinets) for (const it of c.extraBraces?.items ?? []) if (it.kind === 'dowel') dowels.set(P.braceSize(it), (dowels.get(P.braceSize(it)) ?? 0) + b.count * it.count * c.geometry.wI);
  for (const [dia, m] of dowels) bom.push({ item: `Dowel or rod, ${fl(dia, p.units)} diameter`, qty: Math.ceil(m * 10 - 1e-9) / 10, unit: 'm', note: 'brace stock: cut each to the inside width and glue it between the sides' });
  const screws = Math.ceil(jointM / SCREW_SPACING - 1e-9);
  if (raw.length > 0) {
    if (p.shop.thicknessMm >= THIN_STOCK_MM) bom.push({ item: 'Wood screws', qty: screws, unit: 'pcs', note: `one per ${fl(SCREW_SPACING, p.units)} of joint (${fj(jointM, p.units)})`, key: 'screws100', per: 0.01 });
    bom.push({ item: 'Wood glue', qty: Math.ceil(jointM / GLUE_PER_BOTTLE - 1e-9), unit: 'bottles', note: `one per ${fj(GLUE_PER_BOTTLE, p.units)} of joint`, key: 'glue' });
  }
  const cabs = bands.reduce((a, b) => a + b.count * Math.max(b.cabinets.length, 1), 0);
  if (cabs > 0) bom.push({ item: 'Speaker terminal or connector', qty: bands.reduce((a, b) => a + b.count, 0), unit: 'pcs', note: p.kind === 'speaker' ? 'one per speaker' : p.kind === 'car' ? 'one per install' : 'one per driver cabinet', key: 'terminal' });
  // the wire inside the boxes (1.21): one twin run per driver from the terminal on the back, up the height and along the depth
  const wireM = bands.reduce((a, b) => a + b.count * b.cabinets.reduce((s, c) => s + c.cutouts.filter((x) => x.kind === 'driver').length * (c.geometry.hO + c.geometry.dO), 0), 0);
  if (wireM > 0) bom.push({ item: 'Speaker wire (inside the cabinets)', qty: Math.ceil(wireM * 10 - 1e-9) / 10, unit: 'm', note: 'twin cable, one run per driver from the terminal: the box height plus its depth', key: 'wireM' });
  const lining = bands.reduce((a, b) => a + b.count * b.cabinets.reduce((s, c) => s + c.liningM2, 0), 0);
  if (p.kind === 'car') {
    // the 12 V parts, sized by the electrical check: a power cable and an equal ground, the fuse and its holder at the battery
    const e = computeCarElectric(p.car, computeCarSub(p.car).limits);
    bom.push({ item: `Power cable, ${p.car.cableAwg} AWG`, qty: Math.round(p.car.cableM * 10) / 10, unit: 'm', note: 'battery to amplifier, through the fuse', key: 'cableM' });
    bom.push({ item: `Ground cable, ${p.car.cableAwg} AWG`, qty: Math.round(p.car.cableM * 10) / 10, unit: 'm', note: 'the same gauge and length as the power cable (the model counts the return the same)', key: 'cableM' });
    bom.push({ item: `Fuse and fuse holder, ${e.fuseA} A`, qty: 1, unit: 'pcs', note: 'within about 45 cm of the battery', key: 'fuse' });
  }
  if (lining > 0) bom.push({ item: 'Damping material (wall lining)', qty: Math.round(lining * 10) / 10, unit: 'm2', note: 'all walls except the baffle', key: 'dampingM2' });
  const stuffKg = bands.reduce((a, b) => a + b.count * (b.stuffingKg ?? 0), 0);
  if (stuffKg > 0) bom.push({ item: 'Line stuffing (loose fibre)', qty: Math.round(stuffKg * 100) / 100, unit: 'kg', note: 'Cookbook Table 4.1 density; none in the last 20 % of the line', key: 'stuffingKg' });
  // Cookbook ch. 5 (p. 115): an airtight gasket under each driver flange, plus a silicone bead
  const holeRim = bands.reduce((a, b) => a + b.count * b.cabinets.reduce((s, c) => s + c.cutouts.filter((x) => x.kind === 'driver').reduce((q, x) => q + Math.PI * x.diameterM, 0), 0), 0);
  if (holeRim > 0) bom.push({ item: 'Driver gasket (foam or rubber strip)', qty: Math.ceil(holeRim * 1.1 * 10 - 1e-9) / 10, unit: 'm', note: 'one turn under every driver flange; a 6 mm silicone bead on the flange also seals and damps', key: 'gasketM' });
  // a double baffle: glue spread over the whole face and screws from the inside on a 15 cm grid; its own stock when not the walls'
  const outerFace = bands.reduce((a, b) => a + b.count * b.cabinets.reduce((s, c) => s + (c.outerM ? c.geometry.wO * c.geometry.hO : 0), 0), 0);
  if (outerFace > 0) {
    bom.push({ item: 'Wood glue for the outer baffle', qty: Math.ceil(outerFace / OUTER_GLUE_M2_PER_BOTTLE - 1e-9), unit: 'bottles', note: `spread over the whole face (${(Math.round(outerFace * 100) / 100).toString()} m2), about ${OUTER_GLUE_M2_PER_BOTTLE} m2 a bottle; clamp or screw while it sets`, key: 'glue' });
    bom.push({ item: 'Wood screws for the outer baffle', qty: Math.ceil(outerFace / (SCREW_SPACING * SCREW_SPACING) - 1e-9), unit: 'pcs', note: `driven from inside the box on a ${fl(SCREW_SPACING, p.units)} grid, short enough not to break through the face`, key: 'screws100', per: 0.01 });
  }
  const wallArea = bands.reduce((a, b) => a + b.count * b.cabinets.reduce((s, c) => s + 2 * (c.geometry.wO * c.geometry.hO + c.geometry.wO * c.geometry.dO + c.geometry.hO * c.geometry.dO), 0), 0);
  if (p.shop.thicknessMm < 15 && wallArea > 0) bom.push({ item: 'Wall damping sheet (roofing felt or bitumen)', qty: Math.ceil(wallArea * 0.6 * 10 - 1e-9) / 10, unit: 'm2', note: 'Cookbook p. 114: thin walls need heavy damping; 4 to 6 layers of felt over 50 to 75 % of the walls and the baffle, or a constrained layer', key: 'feltM2' });

  // the walls' boards: an outer baffle is glued to one, so it is not a wall of its own
  const walls = raw.filter((r) => !r.label.includes('Outer baffle'));
  const thinnest = walls.length ? Math.min(...walls.map((r) => r.t)) : wallM;
  if (thinnest < 0.012 - 1e-9) warnings.push(`The ${fl(thinnest, p.units)} wall is thinner than the Cookbook's lightest approach (1/2 in, 12 mm, marine plywood with heavy damping): large panels will ring. Use thicker sheet, brace each panel and damp the walls.`);
  if (thinnest * 1000 < THIN_STOCK_MM - 1e-9) warnings.push(`At ${fl(thinnest, p.units)} the walls are flat stock: glue the joints only, no screws (they split it or break through), and brace every panel.`);
  const rooms = bands.filter((b) => b.cabinets.some((c) => !c.fold && !c.wedge && !c.taper));
  const modes = rooms.slice(0, 1).flatMap((b) => {
    const g = b.cabinets.find((c) => !c.fold && !c.wedge && !c.taper)!.geometry;
    const m = axialModesHz(g);
    return [`Axial standing waves of the first box (${b.name}) at ${Math.round(m.w)}, ${Math.round(m.h)} and ${Math.round(m.d)} Hz (width, height, depth; c / 2L, standard physics). Fibre fill damps them; the Cookbook finds shape and ratio secondary once the box is filled, and vented boxes (fill under half) show them more.`];
  });
  const notes = [
    ...(p.kind === 'car' ? ['The amplifier, ring terminals and the remote lead are not in this list; the cable and fuse follow the 12 V check. A wedge is cut with plain butt joints: expect to bevel the baffle edges and the sides.'] : []),
    ...(p.kind === 'speaker' ? ['The crossover is not part of this list: the speaker is designed with an active crossover. A passive network, its parts and the wiring are yours to add.'] : []),
    'Butt joints, no rabbets or mitres: add allowance yourself if you cut them. Hole sizes are estimates: check the driver datasheet.',
    'The shelf layout is a heuristic: a good hand layout, or a nesting tool, often saves a sheet. Pieces lie long side along the sheet, so grain direction is not respected.',
    `Driver displacement is estimated at 0.15 Sd^1.5, a round port tube at its outer volume, a window brace as a ${fl(0.05, p.units)} frame: boxes are sized so the air left is the designed volume.`,
    ...modes,
    'Fill (Cookbook ch. 5): a sealed box takes full fibre fill; keep a vented box under about half full and never block the port. Brace each large panel; a single brace off centre (about 40 % of the depth) avoids halving the panel exactly, since two equal halves ring together. Crossing dowels or 3/4 x 2 in lumber braces work as well as a window frame.',
    'Baffle (Cookbook ch. 6): edge diffraction adds up to about 1.5 to 3 dB of ripple between 1 and 10 kHz on a flat baffle. Small round-overs (3/4 in) do little; an edge radius or bevel of several inches is needed to see the effect. Felt or foam on the baffle (1/4 in, around the drivers) smoothed the response in the book\'s tests. Floor-standing boxes want three spikes and weight at the base.',
    ...(p.kind === 'speaker' ? ['Driver position (Cookbook ch. 6): keep the baffle symmetrical; put the woofer at the top with the tweeter below it or at the bottom with the tweeter above it so the tilts cancel; a tweeter offset to the side smooths the response but tilts the pattern about 15 degrees; a 2.5-way trades lobing for vertical asymmetry and loses some depth of image; centre-channel woofers sit close or 5 to 8 in from the centre each.'] : []),
    ...bands.flatMap((b) => b.notes ?? []),
  ];
  return { bands, cutList, pieces, sheets: packed.sheets, sheetT, waste, bom, warnings, notes };
}
