// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Brief to design: the schema a local language model fills, a strict validator that rejects anything outside it, the
// prompt, and the comparison metrics. The model never computes acoustics: it only names parts and sizes, and the same
// calculators as the rest of the app judge the result. Pure functions; no network here.
import * as P from '@soundsystemdesigner/physics';
import { BOX_SHAPES, BRACES, type BuildOpts, DEFAULT_BUILD, TAPER_RANGE } from './build';
import { computeBuild } from './buildlist';
import { type XoShape, sanitizeShape } from './crossover';
import type { DriverSnapshot } from './drivers/entry';
import { BOX_KINDS, BOX_RANGES, BP6_RANGES, BP8_LAYOUTS, BRIEF_KINDS, CUSTOM_CLASS, DEFAULT_DESIGN, type Design, EXTRA_RANGES, FLARES, HORN_RANGES, LAYOUT_RANGES, PR_RANGES, type Range, STUFFINGS, TL_RANGES, bandpassStart, compute, driverOf, sanitize, tlSettingsFor, tqwtSettingsFor } from './model';
import { AMP_LOADS, BAND_RANGES, COUNT_RANGE, DEFAULT_PROJECT, DISTANCE_RANGE, LOWEST_RANGE, MAX_BANDS, type Project, XOVER_RANGE, computeSystem, levelTrims, sanitizeProject } from './system';

export type BriefMode = 'system' | 'box' | 'speaker' | 'car' | 'crossover';

export const FLAVOURS = [
  { id: 'compact', label: 'Compact', hint: 'Favour the smallest cabinets and the fewest drivers that still meet the brief.' },
  { id: 'loud', label: 'Loud', hint: 'Favour maximum output and headroom: bigger drivers, more of them, a larger amplifier.' },
  { id: 'deep', label: 'Extended', hint: 'Favour the lowest bass extension the brief allows, accepting larger cabinets.' },
] as const;
export type Flavour = (typeof FLAVOURS)[number];

export interface Validated<T> {
  ok: boolean;
  value: T | null;
  errors: string[];
}

/** The PA classes. No "custom": the model may not invent a driver's numbers (1.22 makes the validator agree with the schema); a real driver comes from the database. */
const CLASS_NAMES: readonly string[] = P.DRIVER_CLASSES.map((d) => d.name);
export const fmtNum = (n: number): string => (Math.abs(n) >= 100 ? n.toFixed(0) : String(Number(n.toPrecision(4))));
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A number inside its range, else an error naming the field, the value and the limit. */
export function num(v: unknown, r: Range, path: string, errors: string[]): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    errors.push(`${path}: expected a number${r.unit ? ` in ${r.unit}` : ''}, got ${JSON.stringify(v) ?? 'nothing'}`);
    return null;
  }
  if (v < r.min) errors.push(`${path}: ${fmtNum(v)} is below the minimum ${fmtNum(r.min)}${r.unit ? ` ${r.unit}` : ''}`);
  else if (v > r.max) errors.push(`${path}: ${fmtNum(v)} is above the maximum ${fmtNum(r.max)}${r.unit ? ` ${r.unit}` : ''}`);
  else return v;
  return null;
}

export function text(v: unknown, path: string, max: number, errors: string[]): string {
  if (typeof v !== 'string' || v.trim() === '') {
    errors.push(`${path}: expected a short text`);
    return '';
  }
  if (v.length > max) errors.push(`${path}: ${v.length} characters is above the maximum ${max}`);
  return v.slice(0, max);
}

export interface DesignMeta {
  label: string;
  note: string;
}

/**
 * Strict check of one box design. Every required field must be present and inside its range; extra fields are ignored.
 * `meta` also requires a label and a note (the top level of a one-box answer, or of a system).
 */
export interface DesignOpts {
  /** Driver class names allowed; their index is the app-wide class index. Default: the eight PA classes. */
  classes?: readonly string[];
  /** Box types allowed. Default: all. */
  types?: readonly string[];
  /** Database drivers the model may name as well (1.22), already filtered to suit this design. */
  library?: readonly LibDriver[];
}

/** A database driver the model may name (1.22): the name it uses, its kind (to filter it per page) and the copy a design keeps. */
export interface LibDriver {
  name: string;
  kind: string;
  snap: DriverSnapshot;
}
/** At most this many database drivers are offered (favourites first), to keep the prompt short. */
export const MAX_LIBRARY = 40;

/** The library drivers of the given kinds whose names are not a class name (a class name always means the class). */
export const libraryFor = (lib: readonly LibDriver[] | undefined, kinds?: readonly string[]): LibDriver[] =>
  (lib ?? []).filter((l) => (!kinds || kinds.includes(l.kind)) && !P.ALL_DRIVER_CLASSES.some((d) => d.name === l.name)).slice(0, MAX_LIBRARY);

const ok = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const bool = (v: unknown, path: string, errors: string[]): boolean | null => {
  if (typeof v === 'boolean') return v;
  errors.push(`${path}: expected true or false`);
  return null;
};
const int = (v: unknown, r: Range, path: string, errors: string[]): number | null => {
  const n = num(v, r, path, errors);
  if (n !== null && !Number.isInteger(n)) {
    errors.push(`${path}: ${n} is not a whole number`);
    return null;
  }
  return n;
};
const choice = <T extends string>(v: unknown, list: readonly T[], path: string, errors: string[]): T | null => {
  if (ok(list, v)) return v;
  errors.push(`${path}: expected one of ${list.map((x) => `"${x}"`).join(', ')}`);
  return null;
};

/**
 * The optional settings of a design (1.22): only checked when the model gives them, and only used where they mean something
 * (a port shape on a ported box, a radiator on a passive box); left out, the app's defaults apply.
 */
function designExtras(raw: Record<string, unknown>, path: string, kind: string | undefined, errors: string[], patch: Partial<Design>): void {
  if (raw.portShape !== undefined) {
    const sh = choice(raw.portShape, ['round', 'rect', 'slot'] as const, `${path}.portShape`, errors);
    if (sh && (kind === 'ported' || kind === 'bandpass')) {
      patch.portShape = sh === 'round' ? 'round' : 'rect';
      patch.portOnWall = sh === 'slot';
    }
  }
  if (raw.portAuto !== undefined) {
    const b = bool(raw.portAuto, `${path}.portAuto`, errors);
    if (b !== null) patch.portAuto = b;
  }
  for (const k of ['qL', 'fillPct'] as const) {
    if (raw[k] === undefined) continue;
    const v = num(raw[k], EXTRA_RANGES[k], `${path}.${k}`, errors);
    if (v !== null) patch[k] = v;
  }
  if (raw.driverLayout !== undefined) {
    const l = raw.driverLayout;
    if (!isObj(l)) errors.push(`${path}.driverLayout: expected an object`);
    else {
      const out = { ...DEFAULT_DESIGN.layout };
      if (l.cols !== undefined) {
        const c = int(l.cols, LAYOUT_RANGES.cols, `${path}.driverLayout.cols`, errors);
        if (c !== null) out.cols = c;
      }
      if (l.mount !== undefined) {
        const m = choice(l.mount, ['in', 'out'] as const, `${path}.driverLayout.mount`, errors);
        if (m) out.mount = m;
      }
      if (l.pushPull !== undefined) {
        const b = bool(l.pushPull, `${path}.driverLayout.pushPull`, errors);
        if (b !== null) out.pushPull = b;
      }
      if (l.facing !== undefined) {
        const f = choice(l.facing, ['front', 'down'] as const, `${path}.driverLayout.facing`, errors);
        if (f) out.facing = f;
      }
      patch.layout = out;
    }
  }
  if (raw.pr !== undefined && kind === 'passive') {
    const r = raw.pr;
    if (!isObj(r)) errors.push(`${path}.pr: expected an object`);
    else {
      const out = { ...DEFAULT_DESIGN.pr };
      for (const k of ['sdpCm2', 'vapL', 'massG'] as const) {
        if (r[k] === undefined) continue;
        const v = num(r[k], PR_RANGES[k], `${path}.pr.${k}`, errors);
        if (v !== null) out[k] = v;
      }
      patch.pr = out;
    }
  }
}

/** A line's own settings over the app's sizing (1.22): kind, stuffing and length, each optional. */
function lineExtras(raw: Record<string, unknown>, path: string, errors: string[]): Partial<Design['tl']> {
  const out: Partial<Design['tl']> = {};
  if (raw.tl === undefined) return out;
  const t = raw.tl;
  if (!isObj(t)) {
    errors.push(`${path}.tl: expected an object`);
    return out;
  }
  if (t.kind !== undefined) {
    const k = choice(t.kind, ['taper', 'chamber', 'offset'] as const, `${path}.tl.kind`, errors);
    if (k) out.kind = k;
  }
  if (t.stuffing !== undefined) {
    const k = choice(t.stuffing, STUFFINGS.map((x) => x.id), `${path}.tl.stuffing`, errors);
    if (k) out.stuffing = k;
  }
  if (t.lengthCm !== undefined) {
    const v = num(t.lengthCm, TL_RANGES.lengthCm, `${path}.tl.lengthCm`, errors);
    if (v !== null) out.lengthCm = v;
  }
  return out;
}

/** A box's build options (1.22), each optional: bracing, shape and taper, double baffle. Null when not given. */
export function validateBuild(raw: unknown, path: string, errors: string[]): Partial<BuildOpts> | null {
  if (raw === undefined) return null;
  if (!isObj(raw)) {
    errors.push(`${path}: expected an object`);
    return null;
  }
  const out: Partial<BuildOpts> = {};
  if (raw.brace !== undefined) {
    const b = choice(raw.brace, BRACES.map((x) => x.id), `${path}.brace`, errors);
    if (b) out.brace = b;
  }
  if (raw.shape !== undefined) {
    const b = choice(raw.shape, BOX_SHAPES.map((x) => x.id), `${path}.shape`, errors);
    if (b) out.shape = b;
  }
  if (raw.taper !== undefined) {
    const v = num(raw.taper, TAPER_RANGE, `${path}.taper`, errors);
    if (v !== null) out.taper = v;
  }
  if (raw.doubleBaffle !== undefined) {
    const b = bool(raw.doubleBaffle, `${path}.doubleBaffle`, errors);
    if (b !== null) out.doubleBaffle = b;
  }
  if (raw.extraBraces !== undefined) {
    // the other brace kinds (1.33): kind, count and an optional size in mm (a shelf: the percent cut out)
    if (!Array.isArray(raw.extraBraces)) errors.push(`${path}.extraBraces: expected a list`);
    else {
      const items: P.BraceItem[] = [];
      raw.extraBraces.forEach((x, i) => {
        const at = `${path}.extraBraces[${i}]`;
        if (!isObj(x)) return void errors.push(`${at}: expected an object`);
        const kind = choice(x.kind, P.EXTRA_BRACES.map((b) => b.id), `${at}.kind`, errors);
        const count = int(x.count, { label: 'Count', unit: '', min: 1, max: P.EXTRA_BRACE_MAX, linear: true }, `${at}.count`, errors);
        if (kind === null || count === null) return;
        if (items.some((b) => b.kind === kind)) return void errors.push(`${at}.kind: ${kind} is listed twice; give it once with its whole count`);
        const r = P.BRACE_SIZES[kind];
        const k = kind === 'shelf' ? 100 : 1000;
        const size = x.size === undefined ? null : num(x.size, { label: 'Size', unit: kind === 'shelf' ? '%' : 'mm', min: r.min * k, max: r.max * k, linear: true }, `${at}.size`, errors);
        items.push({ kind, count, ...(size !== null ? { size: size / k } : {}) });
      });
      if (items.length) out.extraBraces = items;
    }
  }
  return out;
}

/** How the prompt describes the other brace kinds (1.33). */
export const EXTRA_BRACES_TEXT = `"extraBraces" (a list of other braces, mixed freely with "brace", rectangular boxes only: each {"kind": one of ${P.EXTRA_BRACES.map((b) => `"${b.id}"`).join(', ')}, "count": 1 to ${P.EXTRA_BRACE_MAX}, optional "size": ${P.EXTRA_BRACES.map((b) => (b.id === 'shelf' ? `shelf the percent cut out (${P.BRACE_SIZES.shelf.min * 100} to ${P.BRACE_SIZES.shelf.max * 100})` : `${b.id} its ${P.BRACE_SIZES[b.id].label} in mm (${P.BRACE_SIZES[b.id].min * 1000} to ${P.BRACE_SIZES[b.id].max * 1000})`)).join(', ')}})`;

/** The schema of the other brace kinds (1.33): a list of kind, count and an optional size. */
export const extraBracesSchema = (): Record<string, unknown> => ({
  type: 'array',
  items: { type: 'object', properties: { kind: { type: 'string', enum: P.EXTRA_BRACES.map((b) => b.id) }, count: { type: 'integer', minimum: 1, maximum: P.EXTRA_BRACE_MAX }, size: { type: 'number' } }, required: ['kind', 'count'] },
});

/** The crossover alignment and order (1.22), both optional: null when neither is given. Linkwitz-Riley takes even orders only. */
export function validateShape(raw: Record<string, unknown>, errors: string[]): XoShape | null {
  if (raw.alignment === undefined && raw.order === undefined) return null;
  const alignment = raw.alignment === undefined ? 'linkwitz-riley' : choice(raw.alignment, P.ALIGNMENTS, 'alignment', errors);
  const order = raw.order === undefined ? 4 : int(raw.order, { label: 'Order', unit: '', min: 1, max: P.MAX_ORDER, linear: true }, 'order', errors);
  if (alignment === null || order === null) return null;
  if (!P.isValidOrder(alignment, order)) {
    errors.push(`order: ${alignment} needs an even order (2, 4, 6 or 8), got ${order}`);
    return null;
  }
  return sanitizeShape({ alignment, order });
}

export function validateDesign(raw: unknown, path: string, meta: boolean, opts: DesignOpts = {}): Validated<Design & Partial<DesignMeta>> {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, value: null, errors: [`${path}: expected an object`] };
  const patch: Partial<Design> = {};
  const out: Partial<DesignMeta> = {};
  if (meta) {
    out.label = text(raw.label, `${path}.label`, 40, errors);
    out.note = text(raw.note, `${path}.note`, 240, errors);
  }

  const names = opts.classes ?? CLASS_NAMES;
  const lib = libraryFor(opts.library);
  const fromLib = lib.find((l) => l.name === raw.driver); // libraryFor drops class names, so a class name always means the class
  if (fromLib) {
    patch.driverClass = CUSTOM_CLASS;
    patch.libDriver = fromLib.snap;
  } else if (typeof raw.driver !== 'string' || !names.includes(raw.driver)) errors.push(`${path}.driver: expected one of ${[...names, ...lib.map((l) => l.name)].map((n) => `"${n}"`).join(', ')}`);
  else patch.driverClass = P.ALL_DRIVER_CLASSES.findIndex((d) => d.name === raw.driver);

  const kinds = BOX_KINDS.filter((k) => (opts.types ? opts.types.includes(k.id) : BRIEF_KINDS.includes(k.id)));
  const kind = kinds.find((k) => k.id === raw.type)?.id;
  if (!kind) errors.push(`${path}.type: expected one of ${kinds.map((k) => `"${k.id}"`).join(', ')}`);
  else patch.type = kind;

  const take = (key: keyof typeof BOX_RANGES, field: keyof Design): void => {
    const v = num(raw[key], BOX_RANGES[key], `${path}.${key}`, errors);
    if (v !== null) (patch as Record<string, unknown>)[field] = v;
  };
  if (kind === 'sealed' || kind === 'ported' || kind === 'passive' || kind === 'bandpass' || kind === 'horn') take('volumeL', 'volumeL');
  if (kind === 'passive') take('tuneHz', 'tuneHz');
  if (kind === 'ported' || kind === 'bandpass') {
    take('tuneHz', 'tuneHz');
    take('portDiameterCm', 'portDiameterCm');
  }
  if (kind === 'bandpass') take('frontVolumeL', 'frontVolumeL');

  // the 6th- and 8th-order band-pass: the model names the passband (and the 8th order's layout); the app sizes the chambers, tunings and ports
  let passband: { loHz: number; hiHz: number } | null = null;
  if (kind === 'bandpass6' || kind === 'bandpass8') {
    const lo = num(raw.passbandLoHz, BP6_RANGES.loHz, `${path}.passbandLoHz`, errors);
    const hi = num(raw.passbandHiHz, BP6_RANGES.hiHz, `${path}.passbandHiHz`, errors);
    if (lo !== null && hi !== null) {
      if (hi < lo * 1.2) errors.push(`${path}.passbandHiHz: ${fmtNum(hi)} must be at least 1.2 times passbandLoHz (${fmtNum(lo)})`);
      else passband = { loHz: lo, hiHz: hi };
    }
    if (kind === 'bandpass8') {
      const layout = BP8_LAYOUTS.find((l) => l.id === raw.layout)?.id;
      if (!layout) errors.push(`${path}.layout: expected one of ${BP8_LAYOUTS.map((l) => `"${l.id}"`).join(', ')}`);
      else patch.bp8 = { ...DEFAULT_DESIGN.bp8, layout };
    }
  }

  if (kind === 'horn') {
    const h = raw.horn;
    if (!isObj(h)) errors.push(`${path}.horn: required when type is "horn"`);
    else {
      const horn = { ...DEFAULT_DESIGN.horn };
      if (h.loading !== 'front' && h.loading !== 'rear') errors.push(`${path}.horn.loading: expected "front" or "rear"`);
      else horn.loading = h.loading;
      const flare = FLARES.find((f) => f.id === h.flare)?.id;
      if (!flare) errors.push(`${path}.horn.flare: expected one of ${FLARES.map((f) => `"${f.id}"`).join(', ')}`);
      else horn.flare = flare;
      const grab = (k: keyof typeof HORN_RANGES): void => {
        const v = num(h[k], HORN_RANGES[k], `${path}.horn.${k}`, errors);
        if (v !== null) (horn as Record<string, unknown>)[k] = v;
      };
      for (const k of ['throatCm2', 'mouthCm2', 'throatChamberL', 'widthCm'] as const) grab(k);
      if (flare === 'conical') grab('lengthM');
      else grab('cutoffHz');
      if (flare === 'hyperbolic') grab('t');
      // folding (1.22), optional: left out, the Build page still folds a long horn or a scoop with the recommended fold
      if (h.fold !== undefined) {
        const b = bool(h.fold, `${path}.horn.fold`, errors);
        if (b !== null) horn.fold = b;
      }
      if (h.legs !== undefined) {
        const v = int(h.legs, HORN_RANGES.legs, `${path}.horn.legs`, errors);
        if (v !== null) horn.legs = v;
      }
      if (h.depthCm !== undefined) grab('depthCm');
      if (h.foldStyle !== undefined) {
        const st = choice(h.foldStyle, ['stepped', 'tapered'] as const, `${path}.horn.foldStyle`, errors);
        if (st) horn.foldStyle = st;
      }
      if (typeof horn.throatCm2 === 'number' && typeof horn.mouthCm2 === 'number' && horn.mouthCm2 <= horn.throatCm2) errors.push(`${path}.horn.mouthCm2: the mouth must be larger than the throat (${fmtNum(horn.throatCm2)} cm²)`);
      patch.horn = horn;
      patch.plotRange = horn.cutoffHz >= 400 ? 'high' : 'low';
    }
  }

  designExtras(raw, path, kind, errors, patch);
  const line = kind === 'tline' || kind === 'tqwt' ? lineExtras(raw, path, errors) : {};

  if (errors.length > 0) return { ok: false, value: null, errors };
  let design = sanitize({ ...DEFAULT_DESIGN, ...patch });
  if (passband && (kind === 'bandpass6' || kind === 'bandpass8')) {
    const start = bandpassStart(design, kind, 1, passband);
    design = sanitize({ ...design, ...start, bp6: { ...(start.bp6 ?? design.bp6), loHz: passband.loHz, hiHz: passband.hiHz }, plotRange: 'low' });
  }
  // a transmission line or a TQWT is sized by the app from the driver (the book's tables, or the TQWT rule)
  if (kind === 'tline') design = sanitize({ ...design, tl: tlSettingsFor(driverOf(design), 'taper', 'extended', 'acousta'), plotRange: 'low' });
  if (kind === 'tqwt') design = sanitize({ ...design, tl: tqwtSettingsFor(driverOf(design)), plotRange: 'low' });
  if (Object.keys(line).length) design = sanitize({ ...design, tl: { ...design.tl, ...line } });
  return { ok: true, value: { ...design, ...out }, errors };
}

export interface SystemAnswer {
  project: Project;
  label: string;
  note: string;
}

/** Strict check of a whole system; on success the project is levelled the same way a starting point is. */
export function validateSystem(raw: unknown, library?: readonly LibDriver[]): Validated<SystemAnswer> {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, value: null, errors: ['expected an object'] };
  const label = text(raw.label, 'label', 40, errors);
  const note = text(raw.note, 'note', 240, errors);
  const n = num(raw.nBands, { label: 'Bands', unit: '', min: 1, max: MAX_BANDS, linear: true }, 'nBands', errors);
  if (n !== null && !Number.isInteger(n)) errors.push(`nBands: ${n} is not a whole number`);
  const lowestHz = num(raw.lowestHz, LOWEST_RANGE, 'lowestHz', errors);
  const distanceM = num(raw.distanceM, DISTANCE_RANGE, 'distanceM', errors);

  const xs: number[] = [];
  if (!Array.isArray(raw.xoverHz)) errors.push('xoverHz: expected a list of crossover frequencies in Hz (empty for one band)');
  else {
    raw.xoverHz.forEach((x, i) => {
      const v = num(x, XOVER_RANGE, `xoverHz[${i}]`, errors);
      if (v !== null) xs.push(v);
    });
    if (n !== null && Number.isInteger(n) && raw.xoverHz.length !== n - 1) errors.push(`xoverHz: ${n} bands need ${n - 1} crossover frequencies, got ${raw.xoverHz.length}`);
    for (let i = 1; i < xs.length; i++) if (xs[i]! < xs[i - 1]! * 1.2) errors.push(`xoverHz: crossover points must rise and be at least 1.2 times apart (${fmtNum(xs[i - 1]!)} then ${fmtNum(xs[i]!)})`);
  }

  const bands: Record<string, unknown>[] = [];
  if (!Array.isArray(raw.bands)) errors.push('bands: expected a list with one entry per band');
  else {
    if (n !== null && Number.isInteger(n) && raw.bands.length !== n) errors.push(`bands: ${n} bands need ${n} entries, got ${raw.bands.length}`);
    raw.bands.slice(0, MAX_BANDS).forEach((b, i) => {
      const at = `bands[${i}]`;
      if (!isObj(b)) {
        errors.push(`${at}: expected an object`);
        return;
      }
      const d = validateDesign(b.design, `${at}.design`, false, { library });
      const build = validateBuild(b.build, `${at}.build`, errors);
      errors.push(...d.errors);
      const count = num(b.count, COUNT_RANGE, `${at}.count`, errors);
      if (count !== null && !Number.isInteger(count)) errors.push(`${at}.count: ${count} is not a whole number`);
      const series = num(b.series, { label: 'Series', unit: '', min: 1, max: COUNT_RANGE.max, linear: true }, `${at}.series`, errors);
      if (count !== null && series !== null && Number.isInteger(count) && (!Number.isInteger(series) || count % series !== 0)) errors.push(`${at}.series: ${fmtNum(series)} must divide the driver count ${count}`);
      const power = num(b.ampPowerW, BAND_RANGES.ampPowerW, `${at}.ampPowerW`, errors);
      if (typeof b.ampLoadOhm !== 'number' || !AMP_LOADS.includes(b.ampLoadOhm)) errors.push(`${at}.ampLoadOhm: expected one of ${AMP_LOADS.join(', ')}`);
      const minLoad = num(b.ampMinLoadOhm, BAND_RANGES.ampMinLoadOhm, `${at}.ampMinLoadOhm`, errors);
      if (d.ok && count !== null && series !== null && power !== null && minLoad !== null) bands.push({ design: d.value, count, series, ampPowerW: power, ampLoadOhm: b.ampLoadOhm, ampMinLoadOhm: minLoad, build: { ...DEFAULT_BUILD, ...build } });
    });
  }

  const shape = validateShape(raw, errors);
  if (errors.length > 0 || n === null || lowestHz === null || distanceM === null) return { ok: false, value: null, errors };
  const base = sanitizeProject({
    ...DEFAULT_PROJECT,
    ...(shape ? { xoShape: shape } : {}),
    nBands: n,
    xover: DEFAULT_PROJECT.xover.map((x, k) => xs[k] ?? x),
    bands: [...bands, ...DEFAULT_PROJECT.bands.slice(bands.length)],
    lowestHz,
    distanceM,
    selected: 0,
    view: 'system',
  });
  const trims = levelTrims(base);
  const project = sanitizeProject({ ...base, bands: base.bands.map((b, k) => ({ ...b, trimDb: trims[k] ?? 0 })) });
  return { ok: true, value: { project, label, note }, errors };
}

// ---- schema and prompt ---------------------------------------------------------------------------------------

export const range = (r: Range): { type: 'number'; minimum: number; maximum: number } => ({ type: 'number', minimum: r.min, maximum: r.max });

/** JSON Schema for one design, from the same ranges the validator uses; passed to Ollama so it constrains the syntax. */
export function designSchema(meta: boolean, opts: DesignOpts = {}): Record<string, unknown> {
  const lib = libraryFor(opts.library).map((l) => l.name);
  const properties: Record<string, unknown> = {
    driver: { type: 'string', enum: [...(opts.classes ?? CLASS_NAMES), ...lib] },
    type: { type: 'string', enum: BOX_KINDS.map((k) => k.id).filter((k) => (opts.types ? opts.types.includes(k) : BRIEF_KINDS.includes(k))) },
    volumeL: range(BOX_RANGES.volumeL),
    tuneHz: range(BOX_RANGES.tuneHz),
    frontVolumeL: range(BOX_RANGES.frontVolumeL),
    portDiameterCm: range(BOX_RANGES.portDiameterCm),
    horn: {
      type: 'object',
      properties: {
        loading: { type: 'string', enum: ['front', 'rear'] },
        flare: { type: 'string', enum: FLARES.map((f) => f.id) },
        cutoffHz: range(HORN_RANGES.cutoffHz),
        t: range(HORN_RANGES.t),
        throatCm2: range(HORN_RANGES.throatCm2),
        mouthCm2: range(HORN_RANGES.mouthCm2),
        lengthM: range(HORN_RANGES.lengthM),
        throatChamberL: range(HORN_RANGES.throatChamberL),
        widthCm: range(HORN_RANGES.widthCm),
        fold: { type: 'boolean' },
        legs: { type: 'integer', minimum: HORN_RANGES.legs.min, maximum: HORN_RANGES.legs.max },
        depthCm: range(HORN_RANGES.depthCm),
        foldStyle: { type: 'string', enum: ['stepped', 'tapered'] },
      },
      required: ['loading', 'flare', 'cutoffHz', 't', 'lengthM', 'throatCm2', 'mouthCm2', 'throatChamberL', 'widthCm'],
    },
  };
  // the optional settings (1.22): never required, so a brief that does not ask for them is answered as before
  Object.assign(properties, {
    portShape: { type: 'string', enum: ['round', 'rect', 'slot'] },
    portAuto: { type: 'boolean' },
    qL: range(EXTRA_RANGES.qL),
    fillPct: range(EXTRA_RANGES.fillPct),
    driverLayout: { type: 'object', properties: { cols: { type: 'integer', minimum: 0, maximum: LAYOUT_RANGES.cols.max }, mount: { type: 'string', enum: ['in', 'out'] }, pushPull: { type: 'boolean' }, facing: { type: 'string', enum: ['front', 'down'] } } },
    pr: { type: 'object', properties: { sdpCm2: range(PR_RANGES.sdpCm2), vapL: range(PR_RANGES.vapL), massG: range(PR_RANGES.massG) } },
    tl: { type: 'object', properties: { kind: { type: 'string', enum: ['taper', 'chamber', 'offset'] }, stuffing: { type: 'string', enum: STUFFINGS.map((x) => x.id) }, lengthCm: range(TL_RANGES.lengthCm) } },
  });
  // the port fields are always asked for: the model forgot them on ported and band-pass boxes when they were optional (first tuneHz, then frontVolumeL); they are ignored for the other types
  const required = ['driver', 'type', 'volumeL', 'tuneHz', 'portDiameterCm', 'frontVolumeL'];
  if (meta) {
    properties.label = { type: 'string', maxLength: 40 };
    properties.note = { type: 'string', maxLength: 240 };
    required.push('label', 'note');
  }
  if (opts.classes) {
    // a restricted list has no horn
    delete properties.horn;
  }
  if (opts.types && !opts.types.includes('bandpass')) {
    delete properties.frontVolumeL;
    required.splice(required.indexOf('frontVolumeL'), 1);
  }
  // the passband (and layout) of a 6th- or 8th-order band-pass: always asked for when one is allowed, ignored for the other types
  const allowed = (id: string): boolean => (opts.types ? opts.types.includes(id) : BRIEF_KINDS.includes(id as never));
  if (allowed('bandpass6') || allowed('bandpass8')) {
    properties.passbandLoHz = range(BP6_RANGES.loHz);
    properties.passbandHiHz = range(BP6_RANGES.hiHz);
    required.push('passbandLoHz', 'passbandHiHz');
  }
  if (allowed('bandpass8')) {
    properties.layout = { type: 'string', enum: BP8_LAYOUTS.map((l) => l.id) };
    required.push('layout');
  }
  return { type: 'object', properties, required };
}

/** The optional build options of a box (1.22). */
export const buildSchema = (): Record<string, unknown> => ({
  type: 'object',
  properties: { brace: { type: 'string', enum: BRACES.map((x) => x.id) }, extraBraces: extraBracesSchema(), shape: { type: 'string', enum: BOX_SHAPES.map((x) => x.id) }, taper: range(TAPER_RANGE), doubleBaffle: { type: 'boolean' } },
});
/** The optional crossover alignment and order (1.22). */
export const shapeProperties = (): Record<string, unknown> => ({ alignment: { type: 'string', enum: [...P.ALIGNMENTS] }, order: { type: 'integer', minimum: 1, maximum: P.MAX_ORDER } });

export function systemSchema(library?: readonly LibDriver[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      label: { type: 'string', maxLength: 40 },
      note: { type: 'string', maxLength: 240 },
      nBands: { type: 'integer', minimum: 1, maximum: MAX_BANDS },
      xoverHz: { type: 'array', items: range(XOVER_RANGE), maxItems: MAX_BANDS - 1 },
      lowestHz: range(LOWEST_RANGE),
      distanceM: range(DISTANCE_RANGE),
      ...shapeProperties(),
      bands: {
        type: 'array',
        maxItems: MAX_BANDS,
        items: {
          type: 'object',
          properties: {
            design: designSchema(false, { library }),
            build: buildSchema(),
            count: { type: 'integer', minimum: COUNT_RANGE.min, maximum: COUNT_RANGE.max },
            series: { type: 'integer', minimum: 1, maximum: COUNT_RANGE.max },
            ampPowerW: range(BAND_RANGES.ampPowerW),
            ampLoadOhm: { type: 'integer', enum: [...AMP_LOADS] },
            ampMinLoadOhm: range(BAND_RANGES.ampMinLoadOhm),
          },
          required: ['design', 'count', 'series', 'ampPowerW', 'ampLoadOhm', 'ampMinLoadOhm'],
        },
      },
    },
    required: ['label', 'note', 'nBands', 'xoverHz', 'lowestHz', 'distanceM', 'bands'],
  };
}

/** The database drivers offered (1.22), as rows like the class table; nothing when there are none. */
export const libraryTable = (lib: readonly LibDriver[]): string =>
  lib.length === 0
    ? ''
    : `\n\nThe user's own drivers from their database (real products; use the name exactly, as "driver", only when the brief asks for one of them or for "my" drivers):\n${lib.map(({ name, snap: d }) => `- "${name}": Fs ${fmtNum(d.fs)} Hz, Qts ${(1 / (1 / d.qes + 1 / d.qms)).toFixed(2)}, Vas ${fmtNum(d.vasM3 * 1000)} L, Sd ${fmtNum(d.sd * 1e4)} cm2, Xmax ${(d.xmax * 1000).toFixed(1)} mm, ${fmtNum(d.pe)} W`).join('\n')}`;

/** The optional design settings (1.22): only when the brief asks for them. */
/** Words in a brief and the setting each one means (1.22): the model left optional settings out until it was told this plainly. */
export const WORDS_TO_SETTINGS = `When the brief uses these words you MUST include the setting: "slot port" -> "portShape": "slot"; "rectangular port" -> "portShape": "rect"; "stuffed", "filled" or "fibre fill" (sealed box) -> "fillPct" (100 for fully); a radiator mass in grams -> "pr": {"massG": that}; "stuffed with <material>" (tline or tqwt) -> "tl": {"stuffing": that}; "folded" or "legs" (horn) -> "horn": {"fold": true, "legs": that number}; "fires down", "down-firing" or "at the floor" -> "driverLayout": {"facing": "down"}; "push-pull" -> "driverLayout": {"pushPull": true}; "magnet outside" -> "driverLayout": {"mount": "out"}; "bracing" or "braced" -> "build": {"brace": "window"}; a named brace kind -> "build": {"extraBraces": [{"kind": that, "count": how many}]} ("shelf brace" -> "shelf", "dowels" or "rods" -> "dowel", "ribs" -> "rib", "corner braces" or "gussets" -> "corner", "blocks" -> "block", "magnet support" or "magnet brace" -> "magnet"), with "size" when the brief gives one; "double baffle" or "flush drivers" -> "build": {"doubleBaffle": true}; "tapered tower" -> "build": {"shape": "tower"}; "trapezoid" -> "build": {"shape": "trapezoid"}; a named crossover such as "3rd-order Butterworth" -> "alignment" and "order".`;

export const OPTIONAL_DESIGN = `Optional design settings: leave each one OUT unless the brief asks for it (the program then uses good defaults). "portShape" ("round", "rect" for a rectangular port, "slot" for a slot port along a wall of the box; ported and band-pass boxes), "portAuto" (true: the program sizes the port for a clean air speed, the default; false: keep your portDiameterCm exactly), "qL" (box losses, 0 to 50, default 7), "fillPct" (fibre fill of a sealed box, 0 to 100 percent), "driverLayout" (an object with any of "cols": drivers in columns across the baffle, "mount": "in" or "out" for the magnet, "pushPull": true for push-pull pairs, "facing": "front" or "down" to fire at the floor), "pr" (passive-radiator boxes: any of "sdpCm2" radiator area, "vapL" its compliance and "massG" its mass; 0 copies the driver), "tl" (tline and tqwt: any of "kind" ("taper", "chamber" or "offset"), "stuffing" (${STUFFINGS.map((x) => `"${x.id}"`).join(', ')}) and "lengthCm"), and in a horn object "fold" (true to fold it into its box), "legs" (2 to 8), "depthCm" and "foldStyle" ("stepped", or "tapered" for a scoop).`;
/** The optional build options of a PA band (1.22). */
export const optionalBuild = (): string => `Optional "build" object of a band (leave it out unless the brief asks): "brace" (${BRACES.map((x) => `"${x.id}"`).join(', ')}), ${EXTRA_BRACES_TEXT}, "shape" ("box", "trapezoid" for a wide front and narrow back, "tower" for a wide bottom and narrow top), "taper" (${unit(TAPER_RANGE)}: narrow end over wide end) and "doubleBaffle" (true: a second front baffle so the drivers sit flush).`;
/** The optional crossover alignment and order (1.22). */
export const OPTIONAL_SHAPE = `Optional crossover "alignment" (${P.ALIGNMENTS.map((a) => `"${a}"`).join(', ')}) and "order" (1 to ${P.MAX_ORDER}; Linkwitz-Riley takes 2, 4, 6 or 8): leave both out for the usual Linkwitz-Riley 4th order.`;

const classTable = (): string =>
  P.DRIVER_CLASSES.map((d) => `- "${d.name}": Fs ${d.fs} Hz, Qts ${P.deriveDriver(d).qts.toFixed(2)}, Vas ${(d.vasM3 * 1000).toFixed(0)} L, Sd ${(d.sd * 1e4).toFixed(0)} cm2, Xmax ${(d.xmax * 1000).toFixed(1)} mm, ${d.pe} W, ${d.re} ohm`).join('\n');

export const unit = (r: Range): string => `${fmtNum(r.min)} to ${fmtNum(r.max)}${r.unit ? ` ${r.unit}` : ''}`;

/** Mouth areas that suit a horn cutoff (circumference of the mouth equal to the wavelength): a sizing table for the model. */
const HORN_TABLE = '50 Hz: 37000 cm2, 100 Hz: 9400 cm2, 200 Hz: 2300 cm2, 500 Hz: 375 cm2, 1000 Hz: 94 cm2, 2000 Hz: 23 cm2';

/** The instructions the model gets. It chooses parts and sizes only; it is told the app will do the acoustics. */
export function systemPrompt(mode: 'system' | 'box', library?: readonly LibDriver[]): string {
  const design = `A box design object has: "driver" (one of the class names below), "type" ("sealed", "ported", "passive", "bandpass", "bandpass6", "bandpass8", "tline", "tqwt" or "horn"), "volumeL" (${unit(BOX_RANGES.volumeL)}; for a band-pass box the sealed rear chamber; for a front-loaded horn the sealed chamber behind the cone; for a passive-radiator box the whole box), "tuneHz" (${unit(BOX_RANGES.tuneHz)}), "portDiameterCm" (${unit(BOX_RANGES.portDiameterCm)}) and "frontVolumeL" (${unit(BOX_RANGES.frontVolumeL)}): ALWAYS include all three; they are the port tuning, the port width and the front chamber of a ported or band-pass box, and are ignored for sealed boxes and horns (there give tuneHz 40, portDiameterCm 10 and frontVolumeL 10), and "passbandLoHz" (${unit(BP6_RANGES.loHz)}), "passbandHiHz" (${unit(BP6_RANGES.hiHz)}, at least 1.2 times the low edge) and "layout" ("vented", "chain" or "sealed"): ALWAYS include all three; they say where a "bandpass6" or "bandpass8" box plays and which rear-chamber layout a "bandpass8" box has (the program sizes its chambers, tunings and ports for that passband), and are ignored for every other type (there give 40, 80 and "vented"). A "passive" box is a sealed box with a passive radiator in place of a port: its volumeL is the box air and its tuneHz the box tuning (give 1.3 to 2 times Fs). A "tline" (transmission line) or "tqwt" (tapered quarter-wave tube) is sized by the program from the driver alone: its volumeL, tuneHz, portDiameterCm and the rest are ignored (give 100, 40 and 10). And for horns a "horn" object that ALWAYS has all of: "loading" ("front", or "rear" for a scoop), "flare" ("exponential", "hyperbolic", "tractrix" or "conical"), "cutoffHz" (${unit(HORN_RANGES.cutoffHz)}), "t" (0 to 1, use 0.6), "lengthM" (${unit(HORN_RANGES.lengthM)}, only used by conical), "throatCm2" (${unit(HORN_RANGES.throatCm2)}), "mouthCm2" (${unit(HORN_RANGES.mouthCm2)}, larger than the throat), "throatChamberL" (${unit(HORN_RANGES.throatChamberL)}) and "widthCm" (${unit(HORN_RANGES.widthCm)}).`;
  const common = `You design loudspeaker enclosures for a design program. You choose parts and sizes only: the program does all the acoustics, so never calculate or claim measured results. Reply with one JSON object and nothing else. Use only the numbers, units and options listed here, and keep every number inside its range. "label" is a name of at most 40 characters; "note" is one or two sentences saying why you chose this.`;
  const classes = `Driver classes (generic, invented values; use these names exactly):\n${classTable()}${libraryTable(libraryFor(library))}`;
  const sizing = `Sizing rules: a sealed box wants about 0.5 to 1.5 times the driver's Vas. A ported box wants about 1 to 2 times Vas, tuned at or a little below Fs, with a port wide enough to stay short: 8 to 10 cm for under 60 L, 12 to 15 cm for 60 to 200 L, 15 to 25 cm above that; never a box over 300 L unless the brief asks for a bin. A band-pass box ALWAYS has volumeL, frontVolumeL, tuneHz and portDiameterCm: its sealed rear volume is about 0.5 to 1 times Vas, its front volume of about 1 to 2 times Vas, and a tuning of 40 to 80 Hz for a subwoofer. A passive-radiator box wants about 1 to 2 times Vas, the radiator copying the driver's cone, tuned 1.3 to 2 times Fs (a bigger box tunes lower); it suits drivers with a low Qts (under about 0.45) in a smaller box than a ported one would need. A 6th- or 8th-order band-pass ("bandpass6", "bandpass8") is a loud box for a narrow band: give the passband it must cover, for example 35 to 70 Hz for a car or club sub, 40 to 90 Hz for a punchier one, and use "bandpass8" only when the brief asks for the steepest sides (layout "vented" unless the brief says the rear chamber is sealed or vents into the front chamber). A "tline" or "tqwt" is a very large tapered line (1.5 to 4 m long, 100 to 500 L): only for a driver in a tall hi-fi or full-range tower, and only when the brief asks for a line or a tower. The "1 in HF" class is only for horns above about 800 Hz; "8 in" and "6.5 in" suit mids; "12 in" and "15 in" suit tops or mid-bass; "18 in" and "21 in" suit bass. Horn mouth area for a cutoff (use the nearest row): ${HORN_TABLE}; the throat is 3 to 10 percent of the mouth, never more than the driver's Sd, and always smaller than the mouth. Set a horn's cutoff at or just below the bottom of its band. A scoop or bass bin is a "horn" with loading "rear": its "throatChamberL" is the chamber behind the cone (20 to 80 L for an 18 in) and "volumeL" is 1.`;
  const exampleBox = '{"label":"Example","note":"Format example only, not a recommendation.","driver":"12 in","type":"ported","volumeL":70,"tuneHz":42,"portDiameterCm":10,"frontVolumeL":10,"passbandLoHz":40,"passbandHiHz":80,"layout":"vented"}';
  if (mode === 'box') return `${common}\n\nDesign ONE box. The object is a box design with "label" and "note" added.\n${design}\n${OPTIONAL_DESIGN}\n${WORDS_TO_SETTINGS}\n\n${classes}\n\n${sizing}\n\nFormat example (a different brief needs different numbers): ${exampleBox}`;
  const exampleSystem = '{"label":"Example","note":"Format example only, not a recommendation.","nBands":2,"xoverHz":[100],"lowestHz":45,"distanceM":8,"bands":[{"design":{"driver":"18 in","type":"ported","volumeL":160,"tuneHz":40,"portDiameterCm":12,"frontVolumeL":10,"passbandLoHz":40,"passbandHiHz":80,"layout":"vented"},"count":1,"series":1,"ampPowerW":900,"ampLoadOhm":4,"ampMinLoadOhm":2},{"design":{"driver":"12 in","type":"sealed","volumeL":50,"tuneHz":40,"portDiameterCm":10,"frontVolumeL":10,"passbandLoHz":40,"passbandHiHz":80,"layout":"vented"},"count":2,"series":1,"ampPowerW":400,"ampLoadOhm":4,"ampMinLoadOhm":2}]}';
  return `${common}\n\nDesign a whole system of 1 to ${MAX_BANDS} bands, lowest band first. The object has "label", "note", "nBands" (whole number, as many as the brief needs), "xoverHz" (a list of nBands - 1 rising crossover frequencies, each ${unit(XOVER_RANGE)}, at least 1.2 times apart, in rising order such as [100, 1200, 3500]; an empty list for one band), "lowestHz" (${unit(LOWEST_RANGE)}: the lowest frequency the system must play, near the bottom of the lowest band's drivers), "distanceM" (${unit(DISTANCE_RANGE)}: listening distance) and "bands": a list with one object per band, each with "design" (a box design), "count" (${unit(COUNT_RANGE)}: identical drivers, each in its own box), "series" (drivers per series string; must divide count; 1 means all in parallel), "ampPowerW" (${unit(BAND_RANGES.ampPowerW)}), "ampLoadOhm" (one of ${AMP_LOADS.join(', ')}: the load that power is rated into) and "ampMinLoadOhm" (${unit(BAND_RANGES.ampMinLoadOhm)}: the lowest load the amplifier accepts), and optionally "build" (see below).\n${design}\n${OPTIONAL_DESIGN}\n${optionalBuild()}\n${OPTIONAL_SHAPE}\n${WORDS_TO_SETTINGS} In a system, "build" goes in EACH band's object (when the brief says every box, give every band the same "build", for example "build": {"brace": "window", "doubleBaffle": true}), and "alignment" and "order" go once at the top level, next to "xoverHz".\n\n${classes}\n\n${sizing}\n\nSystem rules: pick an amplifier near the drivers' rated power per channel (never far above it); typical crossovers are 80 to 120 Hz below the mids, 500 to 1500 Hz for mids to highs and 2 to 4 kHz into a compression-driver horn; each band's drivers must be able to play across its crossover points.\n\nFormat example (a different brief needs different numbers): ${exampleSystem}`;
}

export function userPrompt(brief: string, flavour: Flavour): string {
  return `Brief: ${brief.trim()}\n\nVariant: ${flavour.label}. ${flavour.hint}`;
}

/** The message sent back when an answer was rejected. */
export function retryPrompt(errors: readonly string[]): string {
  return `That answer was rejected by the validator:\n${errors.slice(0, 12).map((e) => `- ${e}`).join('\n')}\nReturn the corrected JSON object only, with every number inside its range.`;
}

// ---- comparison ----------------------------------------------------------------------------------------------

export interface Metrics {
  /** Average level of the system from the lowest frequency played, dB SPL at the listening distance. */
  levelDb: number;
  /** How far the system can be raised before a band stops, dB. */
  headroomDb: number;
  lowestHz: number;
  bands: number;
  sheets: number;
  /** Warnings from the system model and the build, counted. */
  warnings: number;
}

export function metricsOf(p: Project): Metrics {
  const s = computeSystem(p);
  const b = computeBuild(p);
  return { levelDb: s.limits.referenceDb, headroomDb: s.limits.headroomDb, lowestHz: p.lowestHz, bands: p.nBands, sheets: b.sheets, warnings: s.warnings.length + b.warnings.length };
}

export interface BoxMetrics {
  /** First two readouts of the box (e.g. fc and F3). */
  readouts: string[];
  volumeL: number;
  sheets: number;
  warnings: number;
}

export function boxMetricsOf(d: Design): BoxMetrics {
  const c = compute(d);
  const p = sanitizeProject({ ...DEFAULT_PROJECT, nBands: 1, bands: [{ design: d }] });
  const b = computeBuild(p);
  return { readouts: c.readouts.slice(0, 3).map((r) => `${r.label} ${r.value}`), volumeL: d.volumeL, sheets: b.sheets, warnings: c.warnings.length + b.warnings.length };
}
