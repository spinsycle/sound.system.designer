// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// More brace kinds (app 1.33), mixed with the window frames of cabinet.ts: shelf, dowel, rib, corner, block and driver-magnet braces.
// Each takes its own air, has its own cut-list rows, and the app draws it in 3D. Sizes are fixed defaults for a rectangular interior.
import type { Panel } from './cabinet';

export type ExtraBrace = 'shelf' | 'dowel' | 'rib' | 'corner' | 'block' | 'magnet';
export interface BraceItem {
  kind: ExtraBrace;
  count: number;
}
export const EXTRA_BRACES: readonly { id: ExtraBrace; label: string; hint: string }[] = [
  { id: 'shelf', label: 'Shelf brace', hint: 'a panel from side to side and from the back wall to behind the drivers, half of it cut out' },
  { id: 'dowel', label: 'Dowel or rod', hint: 'a 25 mm dowel from side to side, ties the two sides together for very little air' },
  { id: 'rib', label: 'Rib', hint: 'a 50 mm strip glued up the inside of a side panel, stiffens it and splits it into smaller areas' },
  { id: 'corner', label: 'Corner (triangle)', hint: 'a triangular strip with 75 mm legs glued into an upright corner' },
  { id: 'block', label: 'Block', hint: 'a 50 mm block glued to the middle of a side panel, local stiffness' },
  { id: 'magnet', label: 'Magnet support', hint: 'a board from the back wall to the driver motor, notched round it, for a heavy magnet' },
];

// ponytail: fixed sizes for every box; make them editable per brace when a build asks for it
/** Dowel diameter, m. */
export const DOWEL_D = 0.025;
/** Rib width (its depth off the panel is the board thickness), m. */
export const RIB_W = 0.05;
/** Leg of a corner brace's right triangle, m. */
export const CORNER_LEG = 0.075;
/** Side of a block brace (its thickness is the board's), m. */
export const BLOCK_SIDE = 0.05;
/** Share of a shelf brace cut out. */
export const SHELF_OPEN = 0.5;
/** Width of a magnet support board, m. */
export const MAGNET_BAR = 0.1;
/** Most of one kind in one box. */
export const EXTRA_BRACE_MAX = 12;

/**
 * Length of a magnet support, and the depth of a shelf brace: from the back wall to the motor of a driver reaching `reachM` behind the
 * inside of the front, m (a shelf stops behind the drivers so it never crosses one).
 */
export const magnetBarLength = (dI: number, reachM: number): number => Math.max(dI - reachM, 0);

/** Air one brace of a kind takes in an interior w x h x d, board t, m3. `reachM`: how far the deepest driver reaches into the box. */
export function extraBraceVolume(kind: ExtraBrace, w: number, h: number, d: number, t: number, reachM = 0): number {
  switch (kind) {
    case 'shelf':
      return w * magnetBarLength(d, reachM) * t * (1 - SHELF_OPEN);
    case 'dowel':
      return Math.PI * (DOWEL_D / 2) ** 2 * w;
    case 'rib':
      return RIB_W * t * h;
    case 'corner':
      return (CORNER_LEG ** 2 / 2) * h;
    case 'block':
      return BLOCK_SIDE ** 2 * t;
    case 'magnet':
      return MAGNET_BAR * t * magnetBarLength(d, reachM);
  }
}

/** Air all the items take, m3. */
export const extraBracesVolume = (items: readonly BraceItem[], w: number, h: number, d: number, t: number, reachM = 0): number =>
  items.reduce((a, b) => a + b.count * extraBraceVolume(b.kind, w, h, d, t, reachM), 0);

/** Cut-list rows of the items cut from sheet (a dowel is stock, not sheet: see dowelLengthM). */
export function extraBracePanels(items: readonly BraceItem[], w: number, h: number, d: number, reachM = 0): Panel[] {
  const out: Panel[] = [];
  for (const b of items) {
    if (b.count <= 0) continue;
    if (b.kind === 'shelf' && magnetBarLength(d, reachM) > 0) out.push({ name: 'Shelf brace', l: w, w: magnetBarLength(d, reachM), qty: b.count });
    if (b.kind === 'rib') out.push({ name: 'Rib brace', l: h, w: RIB_W, qty: b.count });
    if (b.kind === 'corner') out.push({ name: 'Corner brace (triangle)', l: h, w: CORNER_LEG, qty: b.count });
    if (b.kind === 'block') out.push({ name: 'Block brace', l: BLOCK_SIDE, w: BLOCK_SIDE, qty: b.count });
    if (b.kind === 'magnet' && magnetBarLength(d, reachM) > 0) out.push({ name: 'Magnet support brace', l: magnetBarLength(d, reachM), w: MAGNET_BAR, qty: b.count });
  }
  return out;
}

/** Dowel stock the items need: each dowel spans the interior width, m. */
export const dowelLengthM = (items: readonly BraceItem[], w: number): number => items.reduce((a, b) => a + (b.kind === 'dowel' ? b.count * w : 0), 0);
