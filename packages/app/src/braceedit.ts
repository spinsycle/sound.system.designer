// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Moving a brace by hand (1.25): where the 3D view's drag or number puts a brace, and storing the placement in the project.
import type { DriverAt, PortOffset } from './build';
import type { BraceRef } from './layout3d';
import type { DriverWall } from './walls';
import { type Project, sanitizeProject } from './system';
import { type Units, fromMm, parseLength } from './units';

/** The braces' shares of the depth with brace k moved to `fromFrontM` behind the inside of the front. braceSpots keeps them apart and inside. */
export const placeBrace = (ref: BraceRef, k: number, fromFrontM: number): number[] => ref.at.map((f, i) => (i === k ? fromFrontM / ref.dI : f));

/** Brace k moved `forwardM` towards the front (negative: towards the back). */
export const moveBrace = (ref: BraceRef, k: number, forwardM: number): number[] => placeBrace(ref, k, ref.at[k]! * ref.dI - forwardM);

/**
 * The project with a cabinet's braces placed (`at`, shares of the depth) or back to automatic (undefined). `band` is the 3D view's band:
 * a PA band, or 0 for the home speaker and the car subwoofer, which have one cabinet each.
 */
export function withBraceAt(p: Project, band: number, at: number[] | undefined): Project {
  // a share of exactly 0 or 1 is not stored (the sanitizer wants strictly inside); braceSpots would move it off the wall anyway
  const clean = at?.map((f) => Math.min(Math.max(f, 1e-6), 1 - 1e-6));
  const put = <T extends { braceAt?: number[] }>(o: T): T => {
    const { braceAt: _, ...rest } = o;
    return (clean ? { ...rest, braceAt: clean } : rest) as T;
  };
  if (p.kind === 'speaker') return sanitizeProject({ ...p, speaker: put(p.speaker) });
  if (p.kind === 'car') return sanitizeProject({ ...p, car: { ...p.car, build: put(p.car.build) } });
  return sanitizeProject({ ...p, bands: p.bands.map((b, i) => (i === band ? { ...b, build: put(b.build) } : b)) });
}

/**
 * The project with front port k of a cabinet moved to (dxCm, dyCm) from its automatic place, of `n` front ports (the others keep
 * their offsets, 0 where none was set); `undefined` puts every port of the cabinet back. `band` as for withBraceAt.
 */
export function withPortAt(p: Project, band: number, move: { k: number; n: number; wall?: DriverWall; dxCm: number; dyCm: number } | undefined): Project {
  const put = <T extends { portAt?: PortOffset[] }>(o: T): T => {
    const { portAt: old, ...rest } = o;
    if (!move) return rest as T;
    const at = Array.from({ length: Math.max(move.n, move.k + 1) }, (_, i) => (i === move.k ? { ...(move.wall ? { wall: move.wall } : {}), dxCm: move.dxCm, dyCm: move.dyCm } : (old?.[i] ?? { dxCm: 0, dyCm: 0 })));
    return { ...rest, portAt: at } as T;
  };
  // a home speaker's ports used to be nudged together (portPos, before 1.27): Reset takes that back too, so every port is at the app's spot
  if (p.kind === 'speaker') return sanitizeProject({ ...p, speaker: put(move ? p.speaker : { ...p.speaker, portPos: { ...p.speaker.portPos, dxCm: 0, dyCm: 0 } }) });
  if (p.kind === 'car') return sanitizeProject({ ...p, car: { ...p.car, build: put(p.car.build) } });
  return sanitizeProject({ ...p, bands: p.bands.map((b, i) => (i === band ? { ...b, build: put(b.build) } : b)) });
}

/**
 * The project with driver k of a cabinet placed (1.46): on `wall` (undefined: where the app puts it) at (dxCm, dyCm) from the app's spot
 * there, of `n` drivers (the others keep theirs, unplaced where none was set); `undefined` puts every driver of the cabinet back. `band` as
 * for withBraceAt.
 */
export function withDriverAt(p: Project, band: number, move: { k: number; n: number; at: DriverAt } | undefined): Project {
  const put = <T extends { driverAt?: DriverAt[] }>(o: T): T => {
    const { driverAt: old, ...rest } = o;
    if (!move) return rest as T;
    const at = Array.from({ length: Math.max(move.n, move.k + 1) }, (_, i) => (i === move.k ? move.at : (old?.[i] ?? { dxCm: 0, dyCm: 0 })));
    return { ...rest, driverAt: at } as T;
  };
  if (p.kind === 'speaker') return sanitizeProject({ ...p, speaker: put(p.speaker) });
  if (p.kind === 'car') return sanitizeProject({ ...p, car: { ...p.car, build: put(p.car.build) } });
  return sanitizeProject({ ...p, bands: p.bands.map((b, i) => (i === band ? { ...b, build: put(b.build) } : b)) });
}

/** A typed offset in the project's units (fractions in inches), which may be negative (left, or up), unlike a length. Null when unreadable. */
export function parseOffset(text: string, u: Units): number | null {
  const neg = /^\s*[-−]/.test(text);
  const mm = parseLength(neg ? text.replace(/^\s*[-−]/, '') : text, u);
  return mm === null ? null : (neg ? -1 : 1) * fromMm(mm, u);
}
