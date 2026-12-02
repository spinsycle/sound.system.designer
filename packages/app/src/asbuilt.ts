// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The box page's As built tab (1.56, spec "Box fit (app only, v0.35)"): a measured impedance of the finished box against the design,
// the box's own numbers fitted from it, and what to change.
import * as P from '@soundsystemdesigner/physics';
import { type Design, driverOf, isIso, portLengthOf, prOf, rawEvaluator } from './model';
import { fmt } from './units';

/** QL under this is a leak (the designs assume 7). */
export const LEAK_QL = 5;
/** A fit this far off the measurement (rms of the relative residual) is not shown: the file is not this box. */
export const BAD_FIT_RMS = 0.3;
/** A tuning or volume within this of the design is left alone in the advice. */
const TUNING_OK_HZ = 0.5;
const VOLUME_OK = 0.03;

export type AsBuiltKind = P.BoxFitKind;

/** The box types the fit knows; null for the rest, with the reason. */
export function asBuiltKindOf(d: Design): { kind: AsBuiltKind } | { reason: string } {
  if (isIso(d)) return { reason: 'An isobaric pair is not fitted.' };
  if (d.type === 'sealed' || d.type === 'ported' || d.type === 'passive') return { kind: d.type };
  return { reason: 'Only sealed, ported and passive-radiator boxes are fitted: a band-pass, line or horn has more going on than one impedance curve can tell.' };
}

export interface AsBuiltRow {
  label: string;
  designed: string;
  built: string;
}
export interface AsBuilt {
  kind: AsBuiltKind;
  fit: P.BoxFit;
  rows: AsBuiltRow[];
  /** What to do, in plain words. */
  advice: string[];
  leak: boolean;
  /** The design with the fitted numbers put in. */
  applied: Design;
  /** Curves on `freqs`: the design's impedance, the measurement and the fitted model (ohm and degrees). */
  freqs: number[];
  designedOhm: number[];
  measuredOhm: number[];
  fittedOhm: number[];
  designedDeg: number[];
  measuredDeg: number[] | null;
  fittedDeg: number[];
  /** The measurement holds a phase column, so the fit used the whole complex impedance. */
  usedPhase: boolean;
  pointsUsed: number;
}
export type AsBuiltResult = { ok: true; value: AsBuilt } | { ok: false; error: string };

/** The coil's inductance in series as the box page has it, H. */
const leOf = (d: Design): number => {
  const driver = driverOf(d);
  return d.voiceCoilLe ? (driver.le ?? P.estimateLeH(driver)) : (driver.le ?? 0);
};

const pct = (built: number, designed: number): string => `${built >= designed ? '+' : '-'}${Math.abs((built / designed - 1) * 100).toFixed(1)} %`;

export function asBuilt(d: Design, curve: P.MeasuredCurve, wallM?: number): AsBuiltResult {
  const k = asBuiltKindOf(d);
  if ('reason' in k) return { ok: false, error: k.reason };
  if (curve.kind !== 'zma') return { ok: false, error: 'That is a response file, not an impedance file.' };
  const driver = driverOf(d);
  const usedPhase = curve.phaseDeg !== null;
  const hi = Math.min(P.FIT_BAND_HZ.hi, curve.freqHz[curve.freqHz.length - 1]!);
  const pts: P.ImpedancePoint[] = curve.freqHz
    .filter((f) => f >= P.FIT_BAND_HZ.lo && f <= hi)
    .map((f) => {
      const z = P.curveValue(curve, f);
      return { f, re: z.re, im: z.im };
    });
  if (pts.length < P.MIN_FIT_POINTS) return { ok: false, error: `The file has ${pts.length} points between ${P.FIT_BAND_HZ.lo} and ${P.FIT_BAND_HZ.hi} Hz; the fit needs at least ${P.MIN_FIT_POINTS}.` };

  const pr = d.type === 'passive' ? prOf(d) : null;
  const model: P.BoxModel = { kind: k.kind, driver, leH: leOf(d), ...(pr ? { vbM3: Math.max(d.volumeL, 0.01) / 1000, vapM3: pr.radiator.vapM3 } : {}) };
  const designedQl = d.type === 'sealed' ? (d.sealedQL ?? 0) : d.qL;
  const start: P.AsBuiltParams = {
    vbM3: Math.max(d.volumeL, 0.01) / 1000,
    fHz: d.type === 'ported' ? d.tuneHz : pr ? pr.fpHz : 0,
    ql: designedQl > 0 ? designedQl : d.type === 'sealed' ? 20 : 7,
  };
  let fit: P.BoxFit;
  try {
    fit = P.fitBox(model, start, pts, !usedPhase);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'The fit failed.' };
  }
  // a curve that is not this box (the wrong driver, a free-air sweep, a nonsense file) gives a fit that is far from it or on the edge of the range
  const atEdge = fit.params.vbM3 <= P.FIT_VB_M3.min * 1.001 || fit.params.vbM3 >= P.FIT_VB_M3.max * 0.999 || (k.kind !== 'sealed' && (fit.params.fHz <= P.FIT_HZ.min * 1.001 || fit.params.fHz >= P.FIT_HZ.max * 0.999));
  if (fit.rmsResidual > BAD_FIT_RMS || atEdge)
    return { ok: false, error: `The fitted box is ${(fit.rmsResidual * 100).toFixed(0)} % off this measurement on average, too far to trust. Check that the file is the impedance of this box with this design's driver in it (not a free-air sweep or another driver), and that the design's driver is the one you measured.` };
  const vbL = fit.params.vbM3 * 1000;
  const leak = fit.params.ql < LEAK_QL;
  const rows: AsBuiltRow[] = [];
  const advice: string[] = [];
  const dv = vbL / d.volumeL - 1;
  rows.push({ label: 'Volume', designed: `${fmt(d.volumeL)} L`, built: k.kind === 'passive' ? 'held' : `${fmt(vbL)} L (${pct(vbL, d.volumeL)}, +-${(fit.bands.vb * 100).toFixed(1)} %)` });
  let applied: Design;
  if (k.kind === 'sealed') {
    const fcD = driver.fs * Math.sqrt(1 + driver.vasM3 / (d.volumeL / 1000));
    const fcB = driver.fs * Math.sqrt(1 + driver.vasM3 / fit.params.vbM3);
    rows.push({ label: 'Box resonance fc (lossless)', designed: `${fmt(fcD)} Hz`, built: `${fmt(fcB)} Hz` });
    applied = { ...d, volumeL: vbL, sealedQL: fit.params.ql };
    if (Math.abs(dv) > VOLUME_OK) advice.push(`The box acts ${Math.abs(dv * 100).toFixed(0)} % ${dv < 0 ? 'smaller' : 'bigger'} than designed. Bracing, the driver and fill take up volume the design counts; a sealed box that reads bigger usually leaks a little or is stuffed.`);
    else advice.push('The volume is within 3 % of the design.');
  } else if (k.kind === 'ported') {
    const fb = fit.params.fHz;
    const diff = fb - d.tuneHz;
    rows.push({ label: 'Tuning Fb', designed: `${fmt(d.tuneHz)} Hz`, built: `${fmt(fb)} Hz (${diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(1)} Hz, +-${(fit.bands.f * 100).toFixed(1)} %)` });
    applied = { ...d, volumeL: vbL, tuneHz: fb, qL: fit.params.ql };
    // the port as built is the length that gives Fb' in the volume it has; the length for the design's tuning in that volume is the target
    const built = portLengthOf({ ...d, tuneHz: fb }, vbL);
    const wanted = portLengthOf(d, vbL);
    const dCm = (built - wanted) * 100;
    if (Math.abs(diff) <= TUNING_OK_HZ) advice.push(`Tuned within ${TUNING_OK_HZ} Hz of the design: leave the port as it is.`);
    else advice.push(`Tuned ${Math.abs(diff).toFixed(1)} Hz ${diff < 0 ? 'low' : 'high'}: ${dCm > 0 ? 'shorten' : 'lengthen'} the port ${Math.abs(dCm).toFixed(1)} cm.`);
    if (Math.abs(dv) > VOLUME_OK) advice.push(`The air volume reads ${Math.abs(dv * 100).toFixed(0)} % ${dv < 0 ? 'under' : 'over'} the design (the port tube, braces and the driver take volume; the advice above allows for what was measured).`);
    // wanted is only meaningful with a port; nothing else to say
    void wanted;
  } else {
    const fb = fit.fbHz;
    const diff = fb - (pr?.fbHz ?? d.tuneHz);
    rows.push({ label: 'Box tuning Fb', designed: `${fmt(pr?.fbHz ?? d.tuneHz)} Hz`, built: `${fmt(fb)} Hz (${diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(1)} Hz, +-${(fit.bands.f * 100).toFixed(1)} %)` });
    applied = { ...d, tuneHz: fb, qL: fit.params.ql };
    if (Math.abs(diff) <= TUNING_OK_HZ) advice.push(`Tuned within ${TUNING_OK_HZ} Hz of the design.`);
    else advice.push(`Tuned ${Math.abs(diff).toFixed(1)} Hz ${diff < 0 ? 'low' : 'high'}: ${diff < 0 ? 'take mass off the radiator' : 'add mass to the radiator'} (about ${(Math.abs(1 - (pr!.fpHz / fit.params.fHz) ** 2) * 100).toFixed(0)} % of its mass).`);
  }
  rows.push({ label: 'Leakage QL', designed: designedQl > 0 ? designedQl.toFixed(1) : 'lossless', built: `${fit.params.ql.toFixed(1)} (+-${(fit.bands.ql * 100).toFixed(0)} %)` });
  if (leak) advice.push(`QL ${fit.params.ql.toFixed(1)} is a leak (the designs assume 7 and a tight box reads 15 or more): check the baffle and terminal cup seals, the joints and the port tube.`);
  if (!usedPhase) advice.push('The file has no phase column, so only the size of the impedance was fitted: the numbers are less certain.');
  if (fit.rmsResidual > 0.08) advice.push(`The fitted curve is ${(fit.rmsResidual * 100).toFixed(0)} % off the measurement on average, so the box has something the model does not (a second resonance, a different driver or a wrong measurement).`);

  const raw = rawEvaluator(d, wallM);
  const freqs = Array.from({ length: 160 }, (_, i) => P.FIT_BAND_HZ.lo * (P.FIT_BAND_HZ.hi / P.FIT_BAND_HZ.lo) ** (i / 159));
  const deg = (z: P.Cx): number => P.phaseDeg(z);
  const fitted = freqs.map((f) => P.boxModelZ(model, fit.params, f));
  const design = freqs.map((f) => raw(f).z);
  const meas = freqs.map((f) => P.curveValue(curve, f));
  return {
    ok: true,
    value: {
      kind: k.kind,
      fit,
      rows,
      advice,
      leak,
      applied,
      freqs,
      designedOhm: design.map(P.abs),
      measuredOhm: meas.map(P.abs),
      fittedOhm: fitted.map(P.abs),
      designedDeg: design.map(deg),
      measuredDeg: usedPhase ? meas.map(deg) : null,
      fittedDeg: fitted.map(deg),
      usedPhase,
      pointsUsed: pts.length,
    },
  };
}
