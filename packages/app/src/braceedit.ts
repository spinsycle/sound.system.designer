// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Moving a brace by hand (1.25): where the 3D view's drag or number puts a brace, and storing the placement in the project.
import type { BraceRef } from './layout3d';
import { type Project, sanitizeProject } from './system';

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
