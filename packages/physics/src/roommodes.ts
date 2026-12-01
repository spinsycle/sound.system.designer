// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Room modes (spec "Room modes (app only, v0.33)"): a rectangular room with rigid walls as a sum of standing waves.
import { C } from './constants';
import { type Cx, cx } from './complex';

export interface RoomDims {
  lx: number;
  ly: number;
  lz: number;
}
export type Pos = readonly [number, number, number];
export interface Mode {
  hz: number;
  n: readonly [number, number, number];
  /** 1/Lambda: 2 for each non-zero index. */
  weight: number;
}

/** Modes are summed up to here so the top of the 20-250 Hz view is not cut short. */
export const ROOM_MODE_MAX_HZ = 400;
export const ROOM_BAND_HZ = { lo: 20, hi: 250 } as const;
/** Amplitude decay rate of every mode: 60 dB in t60. */
export const modeDamping = (t60: number): number => 6.9 / Math.max(t60, 0.05);

export function roomModes(d: RoomDims, fmax = ROOM_MODE_MAX_HZ): Mode[] {
  const out: Mode[] = [];
  const top = (l: number): number => Math.floor((2 * l * fmax) / C) + 1;
  for (let nx = 0; nx <= top(d.lx); nx++)
    for (let ny = 0; ny <= top(d.ly); ny++)
      for (let nz = 0; nz <= top(d.lz); nz++) {
        const hz = (C / 2) * Math.hypot(nx / d.lx, ny / d.ly, nz / d.lz);
        if (hz <= fmax) out.push({ hz, n: [nx, ny, nz], weight: 2 ** ((nx > 0 ? 1 : 0) + (ny > 0 ? 1 : 0) + (nz > 0 ? 1 : 0)) });
      }
  return out.sort((a, b) => a.hz - b.hz);
}

/** psi_n at a point, for every mode in order. */
export function modeShapes(modes: readonly Mode[], d: RoomDims, p: Pos): Float64Array {
  const s = new Float64Array(modes.length);
  modes.forEach((m, i) => {
    s[i] = Math.cos((m.n[0] * Math.PI * p[0]) / d.lx) * Math.cos((m.n[1] * Math.PI * p[1]) / d.ly) * Math.cos((m.n[2] * Math.PI * p[2]) / d.lz);
  });
  return s;
}

/** Pressure at the listener per unit 1 m free-field pressure of the source, from precomputed mode shapes. */
export function roomTransfer(f: number, modes: readonly Mode[], src: Float64Array, lst: Float64Array, d: RoomDims, t60: number): Cx {
  const w = 2 * Math.PI * f;
  const dw = 2 * modeDamping(t60) * w;
  let re = 0;
  let im = 0;
  for (let i = 0; i < modes.length; i++) {
    const wn = 2 * Math.PI * modes[i]!.hz;
    const k = (src[i]! * lst[i]! * modes[i]!.weight) / ((wn * wn - w * w) ** 2 + dw * dw);
    re += k * (wn * wn - w * w);
    im -= k * dw;
  }
  const g = (4 * Math.PI * C * C) / (d.lx * d.ly * d.lz);
  return cx(re * g, im * g);
}

/** Convenience form from positions. */
export function roomH(f: number, d: RoomDims, t60: number, src: Pos, lst: Pos): Cx {
  const modes = roomModes(d);
  return roomTransfer(f, modes, modeShapes(modes, d, src), modeShapes(modes, d, lst), d, t60);
}
