// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Resizing a box by dragging a face (1.49). A box's size comes from its air and its proportions: dragging a face sets one inside
// dimension, the locked ones stay, and the free ones scale together so the inside holds the same air. The result is written back as
// new proportions (a home speaker: a new baffle size), so the solver holds the air exactly as before.
import { BUILD_RANGES } from './build';
import { type Cabinet, computeBuild } from './buildlist';
import { SPEAKER_RANGES } from './loudspeaker';
import { type Project, sanitizeProject } from './system';

export type Dim = 'w' | 'h' | 'd';
export const DIMS: readonly { id: Dim; label: string }[] = [
  { id: 'w', label: 'Width' },
  { id: 'h', label: 'Height' },
  { id: 'd', label: 'Depth' },
];
type Size = Record<Dim, number>;

/** The dimension a face moves: the front and back the depth, the top and bottom the height, the sides the width. */
export const dimOfFace = (face: string): Dim => (face === 'front' || face === 'back' ? 'd' : face === 'top' || face === 'bottom' ? 'h' : 'w');

/** Why a cabinet cannot be resized by a face, or undefined when it can: a horn, a fold or a column sets its own size. */
export const resizeWhy = (c: Cabinet): string | undefined =>
  c.fold || c.column || c.hornBox ? "This box follows its horn or line, so its size is set by the design, not by dragging a face." : undefined;

/** A cabinet's inside and outside width, height and depth, m (a wedge's depth along its bottom, a tapered box's width at its wide end). */
export function sizeOf(c: Cabinet): { inside: Size; outside: Size } {
  const w = c.wedge;
  if (w) return { inside: { w: w.wI, h: w.hI, d: w.dBottomI }, outside: { w: w.wO, h: w.hO, d: c.outside?.[2] ?? c.geometry.dO } };
  const t = c.taper;
  if (t) return { inside: { w: t.wideI, h: t.hI, d: t.dI }, outside: { w: t.wideO, h: t.hO, d: t.dO } };
  const g = c.geometry;
  return { inside: { w: g.wI, h: g.hI, d: g.dI }, outside: { w: g.wO, h: g.hO, d: g.dO } };
}

/**
 * The inside with `dim` set to `to`: the locked dimensions stay, the free ones are scaled by one factor so the product (the air, for
 * every shape: a wedge's and a tapered box's volume is the product times a fixed share) is held. Null when nothing is free to give.
 */
export function holdAir(cur: Size, dim: Dim, to: number, lock: readonly Dim[], v = cur.w * cur.h * cur.d): Size | null {
  const free = DIMS.map((x) => x.id).filter((k) => k !== dim && !lock.includes(k));
  if (free.length === 0 || !(to > 0)) return null;
  const fixed = DIMS.map((x) => x.id).filter((k) => k !== dim && lock.includes(k));
  const rest = fixed.reduce((a, k) => a * cur[k], to) * free.reduce((a, k) => a * cur[k], 1);
  const f = (v / rest) ** (1 / free.length);
  const out = { ...cur, [dim]: to };
  for (const k of free) out[k] = cur[k] * f;
  return out;
}

/**
 * The project with a cabinet's inside set to `size` (from holdAir): a PA band or the car as proportions width : height : depth, the home
 * speaker as its baffle (the outside it is typed as; its depth follows from the air). Null, with nothing changed, when the shape asked for
 * is outside the proportions' or the baffle's range (`why` says which).
 */
export function withSize(p: Project, band: number, c: Cabinet, size: Size): { project: Project } | { why: string } {
  if (p.kind === 'speaker') {
    const { inside, outside } = sizeOf(c);
    const wCm = (size.w + outside.w - inside.w) * 100;
    const hCm = (size.h + outside.h - inside.h) * 100;
    const r = SPEAKER_RANGES;
    if (wCm < r.baffleWidthCm.min || wCm > r.baffleWidthCm.max || hCm < r.baffleHeightCm.min || hCm > r.baffleHeightCm.max) return { why: `That would need a baffle ${Math.round(wCm)} x ${Math.round(hCm)} cm; the baffle can be ${r.baffleWidthCm.min} to ${r.baffleWidthCm.max} cm wide and ${r.baffleHeightCm.min} to ${r.baffleHeightCm.max} cm high.` };
    return { project: sanitizeProject({ ...p, speaker: { ...p.speaker, baffleWidthCm: wCm, baffleHeightCm: hCm } }) };
  }
  // proportions near 1, so the widest spread the ranges allow is open either way
  const g = Math.cbrt(size.w * size.h * size.d);
  const ratio = { rw: size.w / g, rh: size.h / g, rd: size.d / g };
  const R = BUILD_RANGES;
  if ((['rw', 'rh', 'rd'] as const).some((k) => ratio[k] < R[k].min || ratio[k] > R[k].max)) return { why: `That shape is too long and thin: one side may be at most ${R.rw.max / R.rw.min} times another.` };
  if (p.kind === 'car') return { project: sanitizeProject({ ...p, car: { ...p.car, build: { ...p.car.build, ...ratio } } }) };
  return { project: sanitizeProject({ ...p, bands: p.bands.map((b, i) => (i === band ? { ...b, build: { ...b.build, ...ratio } } : b)) }) };
}

/**
 * The project with a cabinet's face moved: `dim` set to `to` inside, the locked dimensions kept, the air held. The box the build then
 * makes can hold a little more or less than the shape asked for (a port sized for air speed takes a different port in another shape, a
 * brace a little more wood), so the free dimensions are corrected over a few rebuilds until the dragged and locked ones are where they
 * were put. A refusal says why.
 */
export function resizeProject(p: Project, band: number, c: Cabinet, dim: Dim, to: number, lock: readonly Dim[]): { project: Project } | { why: string } {
  const why = resizeWhy(c);
  if (why) return { why };
  const s0 = sizeOf(c).inside;
  let want = holdAir(s0, dim, to, lock);
  if (!want) return { why: to > 0 ? 'Unlock a dimension to resize: the air has to go somewhere.' : 'The box cannot be that small.' };
  let r = withSize(p, band, c, want);
  for (let i = 0; i < 6 && 'project' in r; i++) {
    const got = sizeOf(computeBuild(r.project).bands[band]!.cabinets[0]!).inside;
    const off = Math.max(Math.abs(got[dim] - to), ...lock.filter((k) => k !== dim).map((k) => Math.abs(got[k] - s0[k])));
    if (off < 1e-5) break;
    // the shape asked for holds the air the build wants now: the free dimensions take the difference
    want = holdAir(want, dim, to, lock, got.w * got.h * got.d)!;
    r = withSize(p, band, c, want);
  }
  return r;
}
