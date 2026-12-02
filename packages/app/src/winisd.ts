// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// WinISD export (1.57): a driver file (.wdr) and a project file (.wpr) as plain text. The format is read from real files saved by WinISD (vault note
// "WinISD file format (from real files)"), never from memory: INI sections, SI units, CRLF lines. Sealed, ported (round or rectangular port),
// 4th and 6th order band-pass and passive-radiator boxes; isobaric and several drivers sharing one box are flags. Other box types return a reason.
import * as P from '@soundsystemdesigner/physics';
import { type Design, driverOf, isIso, portAreaM2, prOf, singleDriverOf } from './model';

/** The speed of sound and air density WinISD writes in every file; port lengths are written with them so WinISD reads back the designed tuning. */
export const WINISD_C = 343.68;
export const WINISD_RHO = 1.20095;
/** WinISD box type numbers, from the saved files. */
export const WINISD_BTYPE = { sealed: 0, ported: 1, bandpass: 2, bandpass6: 3, passive: 4 } as const;
/** Written where the app's model has no loss (QL 0, a passive radiator's mechanical Q): WinISD needs a number and 100 is its own "no loss" default. */
const LOSSLESS_Q = 100;
const SPL_REF = 10 * Math.log10(((WINISD_RHO * WINISD_C) / (2 * Math.PI)) / 4e-10);

/** Numbers as WinISD writes them: plain decimals, 12 significant digits, no exponent. */
export function num(x: number): string {
  if (!Number.isFinite(x)) return '0';
  const s = String(Number(x.toPrecision(12)));
  return /e/i.test(s) ? Number(x.toPrecision(12)).toFixed(14).replace(/0+$/, '').replace(/\.$/, '') : s;
}
const ini = (rows: [string, number | string][]): string => rows.map(([k, v]) => `${k}=${typeof v === 'number' ? num(v) : v}`).join('\r\n');
const section = (name: string, rows: [string, number | string][]): string => `[${name}]\r\n${ini(rows)}\r\n`;

/** Port length with WinISD's own constants (flanged and free end, 0.732 of the equivalent diameter), m. */
export const portLengthWinisd = (vbM3: number, fb: number, areaM2: number): number => {
  const dEq = Math.sqrt((4 * areaM2) / Math.PI);
  return (WINISD_C * WINISD_C * areaM2) / (4 * Math.PI * Math.PI * fb * fb * vbM3) - 0.732 * dEq;
};

const NOMINAL = [1, 2, 3, 4, 6, 8, 12, 16];
const nominalOf = (re: number): number => NOMINAL.reduce((a, b) => (Math.abs(b - re) < Math.abs(a - re) ? b : a));

export interface WinisdDriverOptions {
  /** Name shown in WinISD; the file's Brand. */
  brand?: string;
  model?: string;
}

/** The driver's lines, shared by the .wdr and the .wpr. `project` adds the two keys only a project file has. */
function driverRows(sp: P.DriverSpec, o: WinisdDriverOptions, project: boolean): [string, number | string][] {
  const dv = P.deriveDriver(sp);
  const eta = ((4 * Math.PI * Math.PI) / WINISD_C ** 3) * (sp.fs ** 3 * sp.vasM3) / sp.qes;
  const dd = 2 * Math.sqrt(sp.sd / Math.PI);
  const rows: [string, number | string][] = [
    ['Brand', o.brand ?? sp.name],
    ['Model', o.model ?? ''],
    ['Manufacturer', ''],
    ['ProvidedBy', 'Sound System Designer'],
    ['Comment', ''],
    ['DateAdded', 20260101],
    ['DateModified', 20260101],
    ['Qts', dv.qts],
    ['Znom', nominalOf(sp.re)],
    ['Fs', sp.fs],
    ['Pe', sp.pe],
    ['SPL', SPL_REF + 10 * Math.log10(eta)],
    ['Re', sp.re],
    ['Le', sp.le ?? 0],
    ['fLe', 0],
    ['KLe', 0],
    ['BL', dv.bl],
    ['Xmax', sp.xmax],
    ['Cms', dv.cms],
    ['Qms', sp.qms],
    ['Qes', sp.qes],
    ['Rms', dv.rms],
    ['Mms', dv.mms],
    ['Sd', sp.sd],
    ['Vas', sp.vasM3],
    ['Dia', 0],
    ['Vd', 0],
    ['no', eta],
    ['Dd', dd],
    ['EBP', sp.fs / sp.qes],
    ['numVC', 1],
    ['Hc', 0],
    ['Hg', 0],
    ['SPLmax', 0],
    ['SPLmaxLF', 0],
    ['USPL', 0],
    ['alfaVC', project ? 0.0039 : 0],
    ['Rt', 0],
    ['Ct', 0],
    ['gamma', 0],
    ['Rme', 0],
    ['Mpow', 0],
    ['Mcost', 0],
    ['Gloss', 0],
  ];
  if (project) rows.push(['VCCon', 1]);
  rows.push(['c', WINISD_C], ['roo', WINISD_RHO], ['Thick', 0], ['Depth', 0], ['MagDepth', 0], ['Magnet', 0], ['Basket', 0], ['Outer', 0], ['Vcd', 0], ['DVol', 0]);
  if (project) rows.push(['ParState', 'E'.repeat(49)]);
  return rows;
}

/** A driver file (.wdr) for one driver (never the isobaric pair as one: WinISD takes the single driver and the Isobarik flag). */
export function winisdDriverFile(sp: P.DriverSpec, o: WinisdDriverOptions = {}): string {
  return section('Driver', driverRows(sp, o, false));
}

export interface WinisdOptions extends WinisdDriverOptions {
  /** Drivers sharing the box (`Nd`); the volume written is then `count` times the design's, which is per driver. */
  count?: number;
  /** Project name and creator for the file. */
  name?: string;
}
export type WinisdResult = { ok: true; text: string } | { ok: false; error: string };

const VENT_EMPTY: [string, number | string][] = [
  ['Num', 1],
  ['Shape', 1],
  ['Fb', 0],
  ['Vb', 0],
  ['dia1', 0.102],
  ['dia2', 0.102],
  ['carea', 0],
  ['len', 0],
  ['endcorrection', 0.732],
  ['crosscalc', 1],
];

/** A vent section for a port of `areaM2` (round when `round`, else width x height) tuned to `fb` in `vbM3`. */
function vent(name: string, vbM3: number, fb: number, areaM2: number, round: boolean, wM: number, hM: number): string {
  const len = Math.max(portLengthWinisd(vbM3, fb, areaM2), 0);
  return section(name, [
    ['Num', 1],
    ['Shape', round ? 1 : 2],
    ['Fb', fb],
    ['Vb', vbM3],
    ['dia1', round ? Math.sqrt((4 * areaM2) / Math.PI) : wM],
    ['dia2', round ? Math.sqrt((4 * areaM2) / Math.PI) : hM],
    ['carea', areaM2],
    ['len', len],
    ['endcorrection', 0.732],
    ['crosscalc', 1],
  ]);
}

const ventEmpty = (name: string): string => section(name, VENT_EMPTY);

/** A project file (.wpr) for a design, or the reason it cannot be written. */
export function winisdProjectFile(d: Design, o: WinisdOptions = {}): WinisdResult {
  const n = Math.max(1, Math.round(o.count ?? 1));
  const kind = d.type;
  if (kind !== 'sealed' && kind !== 'ported' && kind !== 'bandpass' && kind !== 'bandpass6' && kind !== 'passive')
    return { ok: false, error: 'WinISD files are written for sealed, ported, 4th and 6th order band-pass and passive-radiator boxes only.' };
  const sp = singleDriverOf(d);
  const iso = isIso(d);
  const driver = driverOf(d);
  const total = (l: number): number => (Math.max(l, 0.01) * n) / 1000;
  const round = d.portShape === 'round';
  const area = portAreaM2(d) * n;
  const port = (name: string, vb: number, fb: number): string => vent(name, vb, fb, area, round, d.portWidthCm / 100, d.portHeightCm / 100);
  const qlr = d.qL > 0 ? d.qL : LOSSLESS_Q;
  const vr = total(d.volumeL);
  const box: [string, number | string][] = [['BType', WINISD_BTYPE[kind]]];
  let vents: string[] = [ventEmpty('VentFront'), ventEmpty('VentRear'), ventEmpty('VentIntra')];
  let pr = '';
  let sdf = 0;
  let sdr = 0;
  let vf = 0;
  let ff = 0;
  let fr = 0;
  let vrOut = 0;
  if (kind === 'sealed') {
    vrOut = vr;
    fr = driver.fs * Math.sqrt(1 + driver.vasM3 / (vr / n));
  } else if (kind === 'ported') {
    vrOut = vr;
    fr = d.tuneHz;
    sdr = area;
    vents = [ventEmpty('VentFront'), port('VentRear', vr, d.tuneHz), ventEmpty('VentIntra')];
  } else if (kind === 'bandpass') {
    // front chamber with the port to the room, sealed rear chamber
    vf = total(d.frontVolumeL);
    ff = d.tuneHz;
    vrOut = vr;
    fr = d.tuneHz;
    sdf = area;
    vents = [port('VentFront', vf, d.tuneHz), ventEmpty('VentRear'), ventEmpty('VentIntra')];
  } else if (kind === 'bandpass6') {
    vf = total(d.frontVolumeL);
    ff = d.tuneHz;
    vrOut = vr;
    fr = d.bp6.rearTuneHz;
    sdf = area;
    const rearA = Math.PI * (d.bp6.rearPortDiameterCm / 200) ** 2 * n;
    sdr = rearA;
    vents = [port('VentFront', vf, d.tuneHz), vent('VentRear', vr, d.bp6.rearTuneHz, rearA, true, 0, 0), ventEmpty('VentIntra')];
  } else {
    const p = prOf(d);
    vrOut = vr;
    fr = p.fbHz;
    pr = section('PassiveRadiator', [
      ['Vas', p.radiator.vapM3],
      ['Qms', LOSSLESS_Q],
      ['Fs', P.prResonance(p.radiator)],
      ['Sd', p.radiator.sdp],
      ['Xmax', d.pr.xmaxMm / 1000],
      ['Me', 0],
    ]);
  }
  const boxRows: [string, number | string][] = [
    ...box,
    ['Vf', vf],
    ['Ff', ff],
    ['Qlf', d.qL > 0 ? d.qL : 10],
    ['Qaf', 100],
    ['Qpf', 100],
    ['Vr', vrOut],
    ['Fr', fr],
    ['Qlr', qlr],
    ['Qar', 100],
    ['Qpr', 100],
    ['Vc', 0],
    ['Fc', 0],
    ['Qlc', 0],
    ['Qac', 0],
    ['Qpc', 0],
    ['Qiclfr', 100],
    ['Qiclfc', 0],
    ['Qiclcr', 0],
    ['T', 293.15],
    ['p', 101325],
    ['phi', 0.3],
    ['d', 1],
    ['Med', 0],
    ['Nd', n],
    ['Angle', 0],
    ['Isobarik', iso ? 1 : 0],
    ['alfaVC', 0.0039],
    ['dTVC', 0],
    ['Sdfport', sdf],
    ['Sdrport', sdr],
  ];
  if (kind === 'passive') boxRows.push(['Npr', 1]);
  const day = 20260101;
  const text = [
    section('ProjectInfo', [['Description', ''], ['Creator', 'Sound System Designer'], ['CreateDate', day], ['ModifyDate', day]]),
    section('Driver', driverRows(sp, { ...(o.brand ? { brand: o.brand } : {}), ...(o.model ? { model: o.model } : {}) }, true)),
    section('Box', boxRows),
    ...vents,
    section('PlotSettings', [['Color', 1355540], ['Width', 1]]),
    section('SignalSource', [['Rg', 0.1], ['P', 1]]),
    section('Filters', [['Count', 0]]),
    ...(pr ? [pr] : []),
    section('SimulatorOptions', [['VCInd', 0], ['FlatResponse', 0], ['TLPorts', 0]]),
  ].join('\r\n');
  return { ok: true, text };
}
