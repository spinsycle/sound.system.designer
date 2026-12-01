// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A port as a duct (spec: "Port modes", v0.30, app only): the tube's own resonances, with the same end corrections as the lumped port.
import { C, RHO } from './constants';
import { type Cx, add, cx, div, jw, mul, scale } from './complex';
import type { DriverDerived, DriverSpec } from './drivers';
import { pistonImpedance } from './hornsim';

/** Free end inside the box and flanged end at the baffle, in port radii: 1.463 a in all, as `portLengthM` uses. */
export const PORT_INNER_END = 0.613;
export const PORT_OUTER_END = 0.85;

export interface DuctPort {
  /** The tube's length, m (what the cut list cuts, not the lumped port's end-corrected length). */
  lengthM: number;
  areaM2: number;
}

const radiusOf = (areaM2: number): number => Math.sqrt(areaM2 / Math.PI);

/** Acoustic impedance of the port seen from the box, Pa s/m^3: the inner end's mass, then the pipe ended by a baffled piston's radiation. */
export function portImpedance(f: number, port: DuctPort): Cx {
  const k = (2 * Math.PI * f) / C;
  const z0 = (RHO * C) / port.areaM2;
  const zr = pistonImpedance(k, port.areaM2);
  const cs = Math.cos(k * port.lengthM);
  const sn = Math.sin(k * port.lengthM);
  const pipe = div(add(scale(zr, z0 * cs), cx(0, z0 * z0 * sn)), add(cx(z0 * cs), mul(cx(0, sn), zr)));
  return add(cx(0, (2 * Math.PI * f * RHO * PORT_INNER_END * radiusOf(port.areaM2)) / port.areaM2), pipe);
}

/** First half-wave resonance of the port with its end corrections, Hz (an estimate: the tube's own, not the box's). */
export const portModeHz = (port: DuctPort): number => C / (2 * (port.lengthM + (PORT_INNER_END + PORT_OUTER_END) * radiusOf(port.areaM2)));

/**
 * A vented box with the port as a duct: the cone sees the box's compliance (and the leak, `ql`) in parallel with the port. Returns the
 * output G (the flow the compliance gives up: cone plus port, and the leaked air, as Small's lossy ported box writes it; 1 for a
 * mass-controlled cone) and the cone's displacement per volt x.
 */
export function ventedDuct(f: number, d: DriverSpec, r: DriverDerived, vbM3: number, port: DuctPort, fbHz: number, ql?: number): { g: Cx; x: Cx } {
  const s = jw(f);
  const ca = vbM3 / (RHO * C * C);
  const gl = ql === undefined ? 0 : (2 * Math.PI * fbHz * ca) / ql;
  const yp = div(cx(1), portImpedance(f, port));
  const zbox = div(cx(1), add(add(scale(s, ca), cx(gl)), yp));
  const zm = add(add(scale(s, r.mms), cx(r.rms)), div(cx(1), scale(s, r.cms)));
  const v = div(cx(r.bl), add(scale(add(zm, scale(zbox, d.sd * d.sd)), d.re), cx(r.bl * r.bl)));
  const g = mul(scale(mul(v, mul(scale(s, ca), zbox)), (d.re * r.mms) / r.bl), s);
  return { g, x: div(v, s) };
}
