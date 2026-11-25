// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Ported box (spec: "Ported box", Small 1973), lossless. alpha = Vas/Vb, fb = port tuning.
import { C } from './constants';
import { type Cx, abs, dB, div, jw, poly, scale } from './complex';
import type { DriverDerived, DriverSpec } from './drivers';

const tau = (f: number): number => 1 / (2 * Math.PI * f);

/**
 * D(s), coefficients highest power first. `ql` is Small's box-leakage Q (Cookbook ch. 2 designs at QL = 7; 3 is a leaky
 * or heavily stuffed box, 15 a tight one); left out it is lossless (QL = infinity), which is what the plugin parity uses.
 */
export function ventedDenCoefs(fs: number, qts: number, alpha: number, fb: number, ql?: number): number[] {
  const ts = tau(fs);
  const tb = tau(fb);
  const l = ql === undefined ? 0 : 1 / ql;
  return [tb * tb * ts * ts, (tb * tb * ts) / qts + ts * ts * tb * l, (alpha + 1) * tb * tb + ts * ts + ((ts * tb) / qts) * l, ts / qts + tb * l, 1];
}

export function ventedG(f: number, fs: number, qts: number, alpha: number, fb: number, ql?: number): Cx {
  const s = jw(f);
  const ts = tau(fs);
  const tb = tau(fb);
  return div(poly([tb * tb * ts * ts, 0, 0, 0, 0], s), poly(ventedDenCoefs(fs, qts, alpha, fb, ql), s));
}

/** Cone displacement per volt, m/V. Zero at fb. */
export function ventedX(f: number, d: DriverSpec, r: DriverDerived, alpha: number, fb: number, ql?: number): Cx {
  const s = jw(f);
  const ts = tau(d.fs);
  const tb = tau(fb);
  const num = scale(poly([tb * tb, ql === undefined ? 0 : tb / ql, 1], s), (r.bl / (d.re * r.mms)) * ts * ts);
  return div(num, poly(ventedDenCoefs(d.fs, r.qts, alpha, fb, ql), s));
}

/** Lower -3 dB frequency of the ported response: scan up from 0.05 Fs, then bisect. Returns -1 if none below 4 Fs. */
export function ventedF3(fs: number, qts: number, alpha: number, fb: number, ql?: number): number {
  const above = (f: number): boolean => dB(abs(ventedG(f, fs, qts, alpha, fb, ql))) >= -3;
  let prev = 0.05 * fs;
  for (let f = prev; f < 4 * fs; f *= 1.0005) {
    if (above(f)) {
      let lo = prev;
      let hi = f;
      for (let i = 0; i < 80; ++i) {
        const mid = 0.5 * (lo + hi);
        if (above(mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    prev = f;
  }
  return -1;
}

/** Port length for a round port of diameter d (end correction 0.73 d in all: one flanged end 0.85 a plus one free end 0.61 a, Cookbook p. 69), m. Can be negative: the port does not fit. */
export function portLengthM(vbM3: number, fb: number, dPortM: number): number {
  const sp = Math.PI * (dPortM / 2) * (dPortM / 2);
  return (C * C * sp) / (4 * Math.PI * Math.PI * fb * fb * vbM3) - 0.732 * dPortM;
}

/**
 * Port length for a round port that joins two chambers (spec v0.19): both ends are flanged inside enclosures, 0.85 a each, so the end correction is
 * 0.85 d in all (a port to open air has one flanged and one free end, 0.732 d), m. Can be negative: the port does not fit.
 */
export function portLengthInternalM(vbM3: number, fb: number, dPortM: number): number {
  const sp = Math.PI * (dPortM / 2) * (dPortM / 2);
  return (C * C * sp) / (4 * Math.PI * Math.PI * fb * fb * vbM3) - 0.85 * dPortM;
}

/**
 * Port length for any cross-section of area `areaM2` (spec v0.13): the flanged end correction uses the equivalent diameter sqrt(4A/pi).
 * ponytail: the end correction of a slot differs a little from a round port's; a measured slot correction is the upgrade if it matters.
 */
export function portLengthFromAreaM(vbM3: number, fb: number, areaM2: number): number {
  const dEq = Math.sqrt((4 * areaM2) / Math.PI);
  return (C * C * areaM2) / (4 * Math.PI * Math.PI * fb * fb * vbM3) - 0.732 * dEq;
}

/**
 * Port volume velocity per volt in a lossless vented box, m^3/s/V (spec v0.25): the cone's s*Sd*X times wb^2/(s^2+wb^2), whose
 * (s^2 tb^2 + 1) cancels the displacement numerator, so it is finite at fb.
 */
export function ventedPortU(f: number, d: DriverSpec, r: DriverDerived, alpha: number, fb: number): Cx {
  const s = jw(f);
  const ts = tau(d.fs);
  const num = scale(s, d.sd * (r.bl / (d.re * r.mms)) * ts * ts);
  return div(num, poly(ventedDenCoefs(d.fs, r.qts, alpha, fb), s));
}

/** Peak air speed in a port, and what set it. */
export interface PortSpeed {
  /** Peak air speed in the port, m/s. */
  speedMs: number;
  /** Peak voltage used: sqrt(2 P Re), or lower when the cone would pass Xmax. */
  volts: number;
  /** Frequency of the peak, Hz. */
  fPeakHz: number;
  /** True when Xmax, not the power, set the voltage. */
  limited: boolean;
}
/** Air speed guide figures, m/s: clean up to 17, some chuffing up to 30, port noise above. */
export const PORT_SPEED_TARGET = 17;
export const PORT_SPEED_MAX = 30;

/**
 * Peak port air speed at a design power (spec v0.25): the peak voltage sqrt(2 P Re), lowered if the cone would pass Xmax, times the
 * largest port volume velocity per volt, over the port's area. Both maxima over n log-spaced points from fb/sqrt(2) to 4 fb (a
 * subsonic filter is assumed below). Lossless: leakage would only lower the flow.
 */
export function portSpeed(d: DriverSpec, r: DriverDerived, alpha: number, fb: number, powerW: number, areaM2: number, xmaxM = d.xmax, n = 400): PortSpeed {
  const lo = fb / Math.SQRT2;
  const hi = 4 * fb;
  const vPeak = Math.sqrt(2 * powerW * d.re);
  let xMax = 0;
  let uMax = 0;
  let fPeak = lo;
  for (let i = 0; i < n; i++) {
    const f = lo * (hi / lo) ** (i / (n - 1));
    xMax = Math.max(xMax, abs(ventedX(f, d, r, alpha, fb)));
    const u = abs(ventedPortU(f, d, r, alpha, fb));
    if (u > uMax) (uMax = u), (fPeak = f);
  }
  const volts = Math.min(vPeak, xmaxM / xMax);
  return { speedMs: (uMax * volts) / areaM2, volts, fPeakHz: fPeak, limited: volts < vPeak };
}
