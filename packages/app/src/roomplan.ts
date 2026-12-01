// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Room page model (1.54): subs and seats in a rectangular room, the response at each seat from the room modes
// (physics/roommodes.ts), and a deterministic search for sub positions that flatten the seats.
import * as P from '@soundsystemdesigner/physics';
import { DEFAULT_DESIGN, REF_VOLTS, type Range, driverOf, rawEvaluator } from './model';
import { type Project, systemEvaluator } from './system';
import { type SavedItem } from './saved';
import { num } from './units';

export const MAX_SUBS = 4;
export const MAX_SEATS = 3;
export const ROOM_RANGES = {
  size: { label: 'Room size', unit: 'm', min: 2, max: 30 } as Range,
  rt60: { label: 'RT60', unit: 's', min: 0.2, max: 5 } as Range,
  gainDb: { label: 'Gain', unit: 'dB', min: -20, max: 12, linear: true } as Range,
  delayMs: { label: 'Delay', unit: 'ms', min: 0, max: 30, linear: true } as Range,
};
/** The search ranks flatness over this band. */
export const SEARCH_BAND_HZ = { lo: 20, hi: 120 } as const;
/** Delays the search may choose between when per-sub delay is ticked. */
const SEARCH_DELAYS_MS = [0, 3, 6, 9, 12];
const BEAM = 12;

export type Xyz = [number, number, number];
export interface RoomSub {
  /** `band:<index>` of the project, or `lib:<id>` of a saved box. */
  src: string;
  pos: Xyz;
  gainDb: number;
  delayMs: number;
  invert: boolean;
}
export interface RoomState {
  dims: Xyz;
  rt60: number;
  subs: RoomSub[];
  seats: Xyz[];
  /** The search may also set the delay of every sub after the first. Gain is left alone. */
  tune: boolean;
}

export const DEFAULT_ROOM: RoomState = {
  dims: [6, 4.5, 2.7],
  rt60: 0.5,
  subs: [{ src: 'band:0', pos: [0.15, 0.15, 0.15], gainDb: 0, delayMs: 0, invert: false }],
  seats: [[3.4, 2.2, 1.2]],
  tune: false,
};

const clampPos = (p: readonly number[], d: readonly number[]): Xyz => [0, 1, 2].map((k) => P.clamp(Number.isFinite(p[k]) ? p[k]! : d[k]! / 2, 0, d[k]!)) as Xyz;

export function sanitizeRoom(x: unknown): RoomState {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  const d = DEFAULT_ROOM;
  const dimsIn = Array.isArray(o.dims) ? o.dims : [];
  const dims = [0, 1, 2].map((k) => num(dimsIn[k], ROOM_RANGES.size, d.dims[k]!)) as Xyz;
  const subs = (Array.isArray(o.subs) ? o.subs : d.subs).slice(0, MAX_SUBS).map((s: unknown): RoomSub => {
    const r = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return { src: typeof r.src === 'string' ? r.src.slice(0, 80) : 'band:0', pos: clampPos(Array.isArray(r.pos) ? (r.pos as number[]) : [], dims), gainDb: num(r.gainDb, ROOM_RANGES.gainDb, 0), delayMs: num(r.delayMs, ROOM_RANGES.delayMs, 0), invert: r.invert === true };
  });
  const seats = (Array.isArray(o.seats) ? o.seats : d.seats).slice(0, MAX_SEATS).map((s: unknown) => clampPos(Array.isArray(s) ? (s as number[]) : [], dims));
  return { dims, rt60: num(o.rt60, ROOM_RANGES.rt60, d.rt60), subs: subs.length ? subs : d.subs, seats: seats.length ? seats : d.seats, tune: o.tune === true };
}

export interface RoomSource {
  id: string;
  label: string;
  /** Pressure at 1 m at the reference input, complex. */
  p: (f: number) => P.Cx;
}

/** Every response the subs can use: the project's bands, then the library's saved boxes. */
export function roomSources(project: Project, items: readonly SavedItem[]): RoomSource[] {
  const ev = systemEvaluator(project);
  const out: RoomSource[] = ev.bands.map((b, k) => ({ id: `band:${k}`, label: `Project band ${k + 1}`, p: b.source }));
  for (const it of items) {
    if (it.type !== 'box') continue;
    const d = it.item.design ?? DEFAULT_DESIGN;
    const raw = rawEvaluator(d, project.shop.thicknessMm / 1000);
    const pRef = P.referencePressure(driverOf(d), REF_VOLTS) * it.item.perBox;
    out.push({ id: `lib:${it.id}`, label: `Library: ${it.name}`, p: (f) => P.scale(raw(f).g, pRef) });
  }
  return out;
}

const sourceOf = (st: RoomSub, sources: readonly RoomSource[]): RoomSource => sources.find((s) => s.id === st.src) ?? sources[0]!;

export const ROOM_FREQS: readonly number[] = Array.from({ length: 110 }, (_, k) => P.ROOM_BAND_HZ.lo * (P.ROOM_BAND_HZ.hi / P.ROOM_BAND_HZ.lo) ** (k / 109));

const dims3 = (st: RoomState): P.RoomDims => ({ lx: st.dims[0], ly: st.dims[1], lz: st.dims[2] });
const delayCx = (f: number, ms: number): P.Cx => P.cx(Math.cos((2 * Math.PI * f * ms) / 1000), -Math.sin((2 * Math.PI * f * ms) / 1000));

/** The complex pressure at each seat as a function of frequency (1.55 plays it; the Room page plots its level). */
export function seatTransfers(st: RoomState, sources: readonly RoomSource[]): (f: number) => P.Cx[] {
  const d = dims3(st);
  const modes = P.roomModes(d);
  const subShape = st.subs.map((s) => P.modeShapes(modes, d, s.pos));
  const subSrc = st.subs.map((s) => sourceOf(s, sources));
  const seatShape = st.seats.map((seat) => P.modeShapes(modes, d, seat));
  return (f) =>
    seatShape.map((sh) => {
      let sum = P.cx(0);
      st.subs.forEach((s, i) => {
        const h = P.roomTransfer(f, modes, subShape[i]!, sh, d, st.rt60);
        sum = P.add(sum, P.scale(P.mul(P.mul(h, subSrc[i]!.p(f)), delayCx(f, s.delayMs)), 10 ** (s.gainDb / 20) * (s.invert ? -1 : 1)));
      });
      return sum;
    });
}

/** dB SPL at each seat on the given frequencies. */
export function seatResponses(st: RoomState, sources: readonly RoomSource[], freqs: readonly number[] = ROOM_FREQS): number[][] {
  const at = seatTransfers(st, sources);
  const rows = st.seats.map((): number[] => []);
  for (const f of freqs) at(f).forEach((c, k) => rows[k]!.push(P.splDb(Math.max(P.abs(c), 1e-12))));
  return rows;
}

/** Flatness over seats and frequencies: the standard deviation of every seat's dB values in the search band, pooled, dB. Lower is flatter. */
export function flatness(db: readonly (readonly number[])[], freqs: readonly number[] = ROOM_FREQS): number {
  const v = db.flatMap((row) => row.filter((_, i) => freqs[i]! >= SEARCH_BAND_HZ.lo && freqs[i]! <= SEARCH_BAND_HZ.hi));
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}

export interface Layout {
  subs: { pos: Xyz; delayMs: number }[];
  /** Flatness, dB (lower is flatter). */
  score: number;
}

const SEARCH_FREQS: readonly number[] = Array.from({ length: 36 }, (_, k) => SEARCH_BAND_HZ.lo * (SEARCH_BAND_HZ.hi / SEARCH_BAND_HZ.lo) ** (k / 35));

/**
 * The best places for the subs, ranked. Candidate spots are a 5 x 5 floor plan (corners, wall midpoints, quarter points and
 * the centre) at each sub's own height. The subs are placed one after another and the best 12 partial layouts are kept at
 * each step (a beam search), so it is deterministic and costs a few thousand sums, not a million.
 */
export function findPositions(st: RoomState, sources: readonly RoomSource[], top = 5): Layout[] {
  const d = dims3(st);
  const modes = P.roomModes(d);
  const fr = SEARCH_FREQS;
  const xs = [0.15, st.dims[0] / 4, st.dims[0] / 2, (3 * st.dims[0]) / 4, st.dims[0] - 0.15];
  const ys = [0.15, st.dims[1] / 4, st.dims[1] / 2, (3 * st.dims[1]) / 4, st.dims[1] - 0.15];
  const seatShapes = st.seats.map((s) => P.modeShapes(modes, d, s));
  // per sub and spot: its pressure at every seat and frequency, with its own response, gain and polarity, no delay yet
  const spots = st.subs.map((s) => {
    const src = sourceOf(s, sources);
    const g = 10 ** (s.gainDb / 20) * (s.invert ? -1 : 1);
    return xs.flatMap((x) =>
      ys.map((y): { pos: Xyz; h: P.Cx[][] } => {
        const pos: Xyz = [x, y, s.pos[2]];
        const shape = P.modeShapes(modes, d, pos);
        return { pos, h: seatShapes.map((sh) => fr.map((f) => P.scale(P.mul(P.roomTransfer(f, modes, shape, sh, d, st.rt60), src.p(f)), g))) };
      }),
    );
  });
  interface Partial {
    picks: { spot: number; delayMs: number }[];
    sum: P.Cx[][];
    score: number;
  }
  const score = (sum: P.Cx[][]): number => flatness(sum.map((row) => row.map((c) => P.splDb(Math.max(P.abs(c), 1e-12)))), fr);
  let beam: Partial[] = [{ picks: [], sum: st.seats.map(() => fr.map(() => P.cx(0))), score: 0 }];
  st.subs.forEach((_, i) => {
    const delays = st.tune && i > 0 ? SEARCH_DELAYS_MS : [st.subs[i]!.delayMs];
    const next: Partial[] = [];
    for (const b of beam)
      spots[i]!.forEach((spot, si) => {
        for (const dl of delays) {
          const sum = b.sum.map((row, a) => row.map((c, k) => P.add(c, P.mul(spot.h[a]![k]!, delayCx(fr[k]!, dl)))));
          next.push({ picks: [...b.picks, { spot: si, delayMs: dl }], sum, score: score(sum) });
        }
      });
    next.sort((a, b) => a.score - b.score);
    // one layout per set of places: identical subs swapped round are the same layout
    const seen = new Set<string>();
    beam = next
      .filter((n) => {
        const key = n.picks
          .map((p, k) => `${st.subs[k]!.src}@${spots[k]![p.spot]!.pos[0].toFixed(2)},${spots[k]![p.spot]!.pos[1].toFixed(2)}`)
          .sort()
          .join('|');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, BEAM);
  });
  return beam.slice(0, top).map((b) => ({ score: b.score, subs: b.picks.map((p, k) => ({ pos: spots[k]![p.spot]!.pos, delayMs: p.delayMs })) }));
}
