// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Placement (1.54): what a box or speaker stands against. The boundary shelf itself is physics/room.ts boundaryShelf.
import { type Range } from './model';
import { num } from './units';

/** Boundaries the source is next to: 0 free field, 1 floor or wall, 2 edge (floor + wall), 3 corner; and the distance to them, m. */
export interface Placement {
  boundary: 0 | 1 | 2 | 3;
  distM: number;
}
export const PLACEMENT_DIST_RANGE: Range = { label: 'Distance to the boundary', unit: 'm', min: 0.1, max: 5 };
export const DEFAULT_PLACEMENT: Placement = { boundary: 0, distM: 1 };
export const PLACEMENT_LABELS = ['Free field', 'Floor or wall', 'Edge (floor and wall)', 'Corner'] as const;

export function sanitizePlacement(x: unknown): Placement {
  const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
  const n = o.boundary;
  return { boundary: n === 1 || n === 2 || n === 3 ? n : 0, distM: num(o.distM, PLACEMENT_DIST_RANGE, DEFAULT_PLACEMENT.distM) };
}
