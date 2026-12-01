// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Length units for the Build page and the exported files: millimetres or inches. Everything is stored in millimetres (or
// metres inside the libraries); only what is shown, typed and written to files is converted. Pure functions.
import * as P from '@soundsystemdesigner/physics';
import type { Shop } from './build';
import type { Range } from './model';

export type Units = 'mm' | 'in';
export const MM_PER_IN = 25.4;
export const UNITS: readonly { id: Units; label: string }[] = [
  { id: 'mm', label: 'Millimetres' },
  { id: 'in', label: 'Inches' },
];

/** A length in millimetres as the number to show in the chosen unit. */
export const fromMm = (mm: number, u: Units): number => (u === 'in' ? mm / MM_PER_IN : mm);
/** A length in the chosen unit as millimetres. */
export const toMm = (v: number, u: Units): number => (u === 'in' ? v * MM_PER_IN : v);

/** A length as a shop would write it: whole millimetres, or inches to the nearest 1/16 as "15 5/8". */
export function formatLength(mm: number, u: Units): string {
  if (u === 'mm') return String(Math.round(mm));
  const sixteenths = Math.round((mm / MM_PER_IN) * 16);
  const whole = Math.floor(sixteenths / 16);
  const rest = sixteenths % 16;
  if (rest === 0) return String(whole);
  let n = rest;
  let d = 16;
  while (n > 0 && n % 2 === 0) {
    n /= 2;
    d /= 2;
  }
  return whole === 0 ? `${n}/${d}` : `${whole} ${n}/${d}`;
}

/** A length as a plain decimal for a spreadsheet or a file: millimetres to 0.1, inches to 0.001. */
export function formatDecimal(mm: number, u: Units): string {
  return u === 'mm' ? String(Math.round(mm * 10) / 10) : String(Math.round((mm / MM_PER_IN) * 1000) / 1000);
}

/** "mm" or "in" after a number. */
export const unitName = (u: Units): string => u;

/**
 * Read a typed length into millimetres. Accepts decimals ("0.75"), fractions ("3/4"), mixed numbers ("1 1/2"), and an
 * optional unit that overrides the chosen one ("19 mm", "3/4 in", 3/4"). Null when it is not a length.
 */
export function parseLength(text: string, u: Units): number | null {
  let t = text.trim().toLowerCase();
  let unit = u;
  const m = /\s*(mm|in|"|”)$/.exec(t);
  if (m) {
    unit = m[1] === 'mm' ? 'mm' : 'in';
    t = t.slice(0, m.index).trim();
  }
  if (t === '') return null;
  const mixed = /^(\d+)(?:\s+|\s*-\s*)(\d+)\/(\d+)$/.exec(t); // "1 1/2", or "5-1/2" as datasheets write it
  const frac = /^(\d+)\/(\d+)$/.exec(t);
  let v: number;
  if (mixed) {
    v = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  } else if (frac) {
    v = Number(frac[1]) / Number(frac[2]);
  } else if (/^\d*\.?\d+$/.test(t) || /^\d+\.$/.test(t)) {
    v = Number(t);
  } else return null;
  return Number.isFinite(v) ? toMm(v, unit) : null;
}

/**
 * The app-wide unit system (1.34): metric (mm, litres, cm², g, kg) or imperial (in, ft³, in², oz, lb). An app preference, not part
 * of a project; the Build page's length unit follows it. Stored values stay SI (or litres where the model keeps litres).
 */
export type UnitSystem = 'metric' | 'imperial';
export const UNIT_SYSTEMS: readonly { id: UnitSystem; label: string }[] = [
  { id: 'metric', label: 'Metric' },
  { id: 'imperial', label: 'Imperial' },
];
export const lengthUnitOf = (s: UnitSystem): Units => (s === 'imperial' ? 'in' : 'mm');
export const L_PER_FT3 = 28.316846592;
export const M3_PER_FT3 = L_PER_FT3 / 1000;
export const M2_PER_IN2 = 6.4516e-4;
export const KG_PER_LB = 0.45359237;
export const KG_PER_OZ = 0.028349523125;
/** A volume in litres as the number shown: litres or cubic feet. */
export const volFromL = (l: number, s: UnitSystem): number => (s === 'imperial' ? l / L_PER_FT3 : l);
export const volToL = (v: number, s: UnitSystem): number => (s === 'imperial' ? v * L_PER_FT3 : v);
export const volUnit = (s: UnitSystem): string => (s === 'imperial' ? 'ft³' : 'L');
/** A volume in litres as text with its unit: 3 significant places, cubic feet to 0.01 below 10. */
export function fmtVolume(l: number, s: UnitSystem): string {
  const v = volFromL(l, s);
  const a = Math.abs(v);
  const t = a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : s === 'imperial' ? v.toFixed(2) : v.toFixed(1);
  return `${t} ${volUnit(s)}`;
}

/** Metric units written in text and their imperial stand-ins: [unit, how many of the metric unit one of it is, digits]. */
const TEXT_UNITS: Readonly<Record<string, readonly [string, number]>> = {
  L: ['ft³', L_PER_FT3],
  mm: ['in', MM_PER_IN],
  cm: ['in', 2.54],
  m: ['ft', 0.3048],
  'cm²': ['in²', 6.4516],
  'm²': ['ft²', 0.09290304],
  m2: ['ft²', 0.09290304],
};
const N = String.raw`\d+(?:\.\d+)?`;
// a number, or a list or range of them sharing one unit ("40, 12, 30 L", "4 to 25 cm", "40 x 60 cm"), then the unit and a word end
const TEXT_RE = new RegExp(String.raw`(${N})((?:(?:, | to | and | x )${N})*) (L|mm|cm²|cm|m²|m2|m)(?=$|[\s,.;:)])`, 'g');
/** One metric number as its imperial stand-in: cubic feet as fmtVolume writes them, the rest to three significant digits. */
const textNum = (metric: number, imp: string, per: number): string => (imp === 'ft³' ? fmtVolume(metric, 'imperial').replace(/ ft³$/, '') : String(Number((metric / per).toPrecision(3))));

/**
 * Volumes, lengths and areas written in a readout, warning or summary ("57 L", "40, 12, 30 L", "a 10 cm port", "4 to 25 cm",
 * "2.4 m wide", "95 cm²") rewritten in ft³, in, ft, in² and ft² for the imperial system. "1 m" is left as written: it is the
 * distance levels are quoted at (dB SPL at 1 m). Air speeds (m/s) stay as they are.
 * ponytail: rewrites the finished text rather than threading the unit through every model function; a new text that writes a
 * unit any other way (as "litres", or with no space) stays metric.
 */
export function localizeText(text: string, s: UnitSystem): string {
  if (s !== 'imperial') return text;
  return text.replace(TEXT_RE, (all: string, first: string, rest: string, unit: string) => {
    if (unit === 'm' && first === '1' && rest === '') return all;
    const [imp, per] = TEXT_UNITS[unit]!;
    // the separators between the numbers are kept as written
    const parts = (first + rest).split(/(, | to | and | x )/);
    return `${parts.map((p, i) => (i % 2 ? p : textNum(Number(p), imp, per))).join('')} ${imp}`;
  });
}

/** Imperial stand-ins for the metric units number fields use: [unit, how many of the metric unit one of it is]. */
const IMPERIAL_OF: Readonly<Record<string, readonly [string, number]>> = {
  L: ['ft³', L_PER_FT3],
  cm: ['in', 2.54],
  mm: ['in', MM_PER_IN],
  'cm²': ['in²', 6.4516],
  m: ['ft', 0.3048],
  g: ['oz', KG_PER_OZ * 1000],
  kg: ['lb', KG_PER_LB],
};
/** The unit a field shows in this system, and `factor`: the stored value = the shown value x factor. Other units are left as they are. */
export function displayUnit(unit: string, s: UnitSystem): { unit: string; factor: number } {
  const imp = s === 'imperial' ? IMPERIAL_OF[unit] : undefined;
  return imp ? { unit: imp[0], factor: imp[1] } : { unit, factor: 1 };
}

const UNITS_KEY ='soundsystemdesigner.units';
/** The stored preference, else the length unit of the last project (inches meant imperial), else metric. */
export function loadUnitSystem(projectUnits?: Units): UnitSystem {
  try {
    const v = localStorage.getItem(UNITS_KEY);
    if (v === 'metric' || v === 'imperial') return v;
  } catch {
    // storage unavailable: fall through
  }
  return projectUnits === 'in' ? 'imperial' : 'metric';
}
export function saveUnitSystem(s: UnitSystem): void {
  try {
    localStorage.setItem(UNITS_KEY, s);
  } catch {
    // not remembered in a private window; the toggle still works for this session
  }
}

/** The wall and sheet defaults of each system: 18 mm and 1220 x 2440 mm, or 3/4 in and 4 x 8 ft. */
export const DEFAULT_SHOP_MM: Shop = { thicknessMm: 18, sheetLmm: 2440, sheetWmm: 1220, kerfMm: 3 };
export const DEFAULT_SHOP_IN: Shop = { thicknessMm: 19.05, sheetLmm: 2438.4, sheetWmm: 1219.2, kerfMm: 3.175 };

/**
 * Switching units swaps each value that is still the old system's default for the new system's default, so a fresh project
 * shows 3/4 in and 48 x 96 in rather than 47.992; a value the user changed is left alone.
 */
export function swapShopDefaults(shop: Shop, to: Units): Shop {
  const [from, next] = to === 'in' ? [DEFAULT_SHOP_MM, DEFAULT_SHOP_IN] : [DEFAULT_SHOP_IN, DEFAULT_SHOP_MM];
  const pick = (k: keyof Shop): number => (shop[k] === from[k] ? next[k] : shop[k]);
  return { thicknessMm: pick('thicknessMm'), sheetLmm: pick('sheetLmm'), sheetWmm: pick('sheetWmm'), kerfMm: pick('kerfMm') };
}

/** Wall stock offered as buttons in each system (thickness only; no material database). */
export const MATERIALS_IN: readonly { label: string; thicknessMm: number }[] = [
  { label: '1/16 in flat stock', thicknessMm: 1.5875 },
  { label: '1/8 in flat stock', thicknessMm: 3.175 },
  { label: '1/4 in flat stock', thicknessMm: 6.35 },
  { label: '1/2 in ply', thicknessMm: 12.7 },
  { label: '5/8 in MDF', thicknessMm: 15.875 },
  { label: '3/4 in ply', thicknessMm: 19.05 },
  { label: '1 in MDF', thicknessMm: 25.4 },
];

// Small helpers shared across the app; here because this module has no runtime imports from the app (no cycles).
/** A readout number: whole above 100, else `digits` decimals. */
export const fmt = (v: number, digits = 1): string => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(digits));
/** A stored or typed value clamped into its range, or the fallback when it is not a finite number. */
export const num = (v: unknown, r: Range, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? P.clamp(v, r.min, r.max) : fallback);
export const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
