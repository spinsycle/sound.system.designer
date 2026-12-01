// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The whole system: up to four bands, each a box design behind a Linkwitz-Riley crossover leg, with trim, delay,
// polarity, solo and mute, summed as complex pressure in dB SPL. Pure functions; the page draws what computeSystem
// returns. Spec: "Crossover network and band mixer" and "Absolute level, driver groups and limits".
import * as P from '@soundsystemdesigner/physics';
import { type Units, fmt, num } from './units';
import { type BuildOpts, DEFAULT_BUILD, DEFAULT_SHOP, type Shop, sanitizeBuild, sanitizeShop } from './build';
import { DEFAULT_DESIGN, type Design, type HornDesign, type Range, REF_VOLTS, driverOf, measuredOf, portModeOf, portModeWarning, rawEvaluator, sanitize } from './model';
import { type BaffleGeo, type Loudspeaker, defaultSpeaker, sanitizeLoudspeaker } from './loudspeaker';
import { DEFAULT_PLACEMENT, PLACEMENT_DIST_RANGE, PLACEMENT_LABELS, type Placement, sanitizePlacement } from './placement';
export { DEFAULT_PLACEMENT, PLACEMENT_DIST_RANGE, PLACEMENT_LABELS, type Placement };
import { type CarSub, DEFAULT_CAR, sanitizeCar } from './carsub';
import { DEFAULT_INVOICE, type Invoice, sanitizeInvoice } from './pricing';
import { DEFAULT_SHAPE, DEFAULT_XO, type XoShape, type XoState, sanitizeShape, sanitizeXo, shapeBands, shapeNotes } from './crossover';

export const MAX_BANDS = 4;
export { REF_VOLTS };

/**
 * The power each driver of a band is driven with at full amplifier output, W into Re (the convention of the excursion plot): the
 * amplifier's rms voltage into its rated load, shared over the drivers of a series string. Used for the port's air speed.
 */
export const bandDriverPowerW = (b: Pick<Band, 'design' | 'ampPowerW' | 'ampLoadOhm' | 'series'>): number => (P.ampVolts(b.ampPowerW, b.ampLoadOhm) / b.series) ** 2 / driverOf(b.design).re;

export interface Band {
  /** One driver in its box. */
  design: Design;
  /** Identical drivers in the band, each in its own box. */
  count: number;
  /** Drivers in each series string; the strings are in parallel. Divides count. */
  series: number;
  /** Drivers that share one cabinet (each keeps its own design volume of air); divides count. 1: one driver per box. */
  perBox: number;
  /** The band's amplifier channel: rated power into a rated load, and the lowest load it accepts. */
  ampPowerW: number;
  ampLoadOhm: number;
  ampMinLoadOhm: number;
  /** Box shape and bracing for the cut list. */
  build: BuildOpts;
  trimDb: number;
  delayMs: number;
  invert: boolean;
  solo: boolean;
  mute: boolean;
  /** Where the band's boxes stand (1.54): free field, on the floor, against a wall or in a corner. */
  placement: Placement;
}


export interface Project {
  /** Active bands, 1 to 4; bands[0] is the lowest. All four are kept so a band's design survives a change of count. */
  nBands: number;
  /** Requested crossover points, Hz; the first nBands - 1 are used. */
  xover: number[];
  /** The alignment and order of every crossover point (Linkwitz-Riley 4 unless changed). */
  xoShape: XoShape;
  bands: Band[];
  /** Lowest frequency the system is asked to play: the bottom of the lowest band's passband. */
  lowestHz: number;
  /** Listening distance outdoors, m: the levels shown are at this distance. */
  distanceM: number;
  /** Wall material and sheet stock. */
  shop: Shop;
  /** Used in exported file names. */
  name: string;
  /** Lengths on the Build page and in exported files. */
  units: Units;
  /** Band whose box is open in the designer. */
  selected: number;
  view: 'system' | 'box' | 'build';
  /** What is being designed: a PA system of boxes, or one loudspeaker with several drivers in a cabinet. */
  kind: 'system' | 'speaker' | 'car' | 'crossover';
  /** The loudspeaker, kept while the kind is 'system' so it survives switching. */
  speaker: Loudspeaker;
  /** The car subwoofer install, likewise kept. */
  car: CarSub;
  /** The crossover workbench, likewise kept. */
  xo: XoState;
  /** The Estimate / Invoice for this job (1.21; file version 5). */
  invoice: Invoice;
}

export type BandField = 'trimDb' | 'delayMs' | 'ampPowerW' | 'ampMinLoadOhm';
export const BAND_RANGES: Record<BandField, Range> = {
  trimDb: { label: 'Trim', unit: 'dB', min: -40, max: 12, linear: true },
  delayMs: { label: 'Delay', unit: 'ms', min: 0, max: 20, linear: true },
  ampPowerW: { label: 'Amp power', unit: 'W', min: 1, max: 20000 },
  ampMinLoadOhm: { label: 'Amp minimum load', unit: 'Ω', min: 1, max: 16 },
};
export const COUNT_RANGE: Range = { label: 'Drivers', unit: '', min: 1, max: 16, linear: true };
/** Loads an amplifier's power is rated into. */
export const AMP_LOADS: readonly number[] = [2, 4, 8, 16];
const AMP_DEFAULTS = { ampPowerW: 500, ampLoadOhm: 4, ampMinLoadOhm: 2 };
export const XOVER_RANGE: Range = { label: 'Crossover', unit: 'Hz', min: 20, max: 16000 };
export const LOWEST_RANGE: Range = { label: 'Lowest frequency played', unit: 'Hz', min: 20, max: 200 };
export const DISTANCE_RANGE: Range = { label: 'Listening distance', unit: 'm', min: 1, max: 200 };

const NAMES: readonly (readonly string[])[] = [['Full range'], ['Low', 'High'], ['Sub', 'Mid', 'High'], ['Sub', 'Low-mid', 'Mid', 'High']];
export const bandName = (nBands: number, b: number): string => NAMES[nBands - 1]![b] ?? `Band ${b + 1}`;

const band = (design: Partial<Design>, more: Partial<Band> = {}): Band => ({
  design: sanitize({ ...DEFAULT_DESIGN, ...design }),
  count: 1,
  series: 1,
  perBox: 1,
  ...AMP_DEFAULTS,
  build: DEFAULT_BUILD,
  trimDb: 0,
  delayMs: 0,
  invert: false,
  solo: false,
  mute: false,
  placement: DEFAULT_PLACEMENT,
  ...more,
});

/** A horn given the way the plugin gives it (throat, mouth, length of an exponential flare): the cutoff follows. */
const horn = (throatCm2: number, mouthCm2: number, lengthM: number, more: Partial<HornDesign> = {}): HornDesign => ({
  ...DEFAULT_DESIGN.horn,
  flare: 'exponential',
  cutoffHz: (P.C * Math.log(mouthCm2 / throatCm2)) / (4 * Math.PI * lengthM),
  throatCm2,
  mouthCm2,
  throatChamberL: 0,
  ...more,
});

// The plugin's default band boxes, so a layout here starts where the same layout starts there.
const SUB_18 = { driverClass: 3, type: 'ported', volumeL: 150, tuneHz: 40 } as const;
const MID_12 = { driverClass: 1, type: 'sealed', volumeL: 60 } as const;
const MID_65 = { driverClass: 6, type: 'sealed', volumeL: 8 } as const;
const HF_HORN = { driverClass: 7, type: 'horn', volumeL: 0.2, plotRange: 'high', horn: horn(4, 150, 0.12) } as const;
/** A rear-loaded bass horn: the plugin's box volume becomes the chamber behind the cone. */
/** A scoop: always folded (1.20), its chamber across the top of the fold, so its width sets that chamber's shape. */
const scoop = (driverClass: number, chamberL: number, throat: number, mouth: number, length: number, widthCm = DEFAULT_DESIGN.horn.widthCm): Partial<Design> => ({
  driverClass,
  type: 'horn',
  horn: horn(throat, mouth, length, { loading: 'rear', throatChamberL: chamberL, widthCm }),
});
const bin = (driverClass: number, volumeL: number, throat: number, mouth: number, length: number, high = false): Partial<Design> => ({
  driverClass,
  type: 'horn',
  volumeL,
  plotRange: high ? 'high' : 'low',
  horn: horn(throat, mouth, length),
});

const DEFAULT_BANDS = (): Band[] => [band(SUB_18), band(MID_12), band(MID_65), band(HF_HORN)];
export const DEFAULT_PROJECT: Project = {
  nBands: 1,
  xover: [100, 800, 3500],
  xoShape: DEFAULT_SHAPE,
  bands: DEFAULT_BANDS(),
  lowestHz: 40,
  distanceM: 1,
  shop: DEFAULT_SHOP,
  name: 'sound-system',
  units: 'mm',
  selected: 0,
  view: 'system',
  kind: 'system',
  speaker: defaultSpeaker(),
  car: DEFAULT_CAR,
  xo: DEFAULT_XO,
  invoice: DEFAULT_INVOICE,
};

const cn = (name: string): number => P.ALL_DRIVER_CLASSES.findIndex((d) => d.name === name);

interface Template {
  label: string;
  description: string;
  /** Lowest frequency played; the project's current value is kept when absent. */
  lowestHz?: number;
  xover: number[];
  bands: Band[];
}

/**
 * Generic starting points: no brand, driver model or named system. The layouts and the Jamaican-style stacks use
 * the same drivers, box sizes, horn geometry and crossover points as the Sound System plugin's factory presets.
 * Bass bins the plugin describes as scoops are rear-loaded here. Trims are set by levelTrims when a template loads.
 */
export const TEMPLATES: readonly Template[] = [
  { label: 'Full range: 12 in sealed', description: 'One 12 in sealed box, no crossover.', xover: [], bands: [band({ ...MID_12, volumeL: 40 })] },
  { label: '2-way: tops and sub', description: '18 in ported sub under 12 in sealed tops, crossed at 100 Hz.', xover: [100], bands: [band(SUB_18), band(MID_12)] },
  { label: '3-way PA', description: '18 in ported sub, 12 in sealed mids, compression-driver horn; 100 Hz and 1.5 kHz.', xover: [100, 1500], bands: [band(SUB_18), band(MID_12), band(HF_HORN)] },
  { label: '4-way PA', description: '18 in ported sub, 12 in low-mids, 6.5 in mids, compression-driver horn; 100 Hz, 800 Hz and 3.5 kHz.', xover: [100, 800, 3500], bands: DEFAULT_BANDS() },
  {
    label: 'Jamaican-style: roots dub stack',
    description: 'Four-way: a deep folded 21 in bass bin, 15 in mid bin, 8 in mid horn and a compression-driver horn; 90 Hz, 400 Hz and 2.5 kHz.',
    xover: [90, 400, 2500],
    // with the drivers' voice-coil inductance (1.52) the mid and the mid horn are inverted for the bands to add at every crossover
    bands: [band(bin(4, 80, 450, 6000, 1.9)), band(bin(2, 48, 300, 2500, 0.6), { invert: true }), band(bin(5, 6.5, 80, 800, 0.12, true), { invert: true }), band(HF_HORN)],
  },
  {
    label: 'Jamaican-style: dancehall stack',
    description: 'Four-way: an 18 in scoop, 12 in mid bin, 6.5 in mid horn and a compression-driver horn; 100 Hz, 900 Hz and 3 kHz (above the mid horn flare cutoff of about 740 Hz).',
    xover: [100, 900, 3000],
    // the mid horn and the top are inverted (1.52): with the voice-coil inductance the bands add at every crossover that way
    bands: [band(scoop(3, 50, 600, 4000, 1.0, 54)), band(bin(1, 20, 250, 2000, 0.5)), band(bin(6, 4, 60, 900, 0.1, true), { invert: true }), band(HF_HORN, { invert: true })],
  },
  {
    label: 'Jamaican-style: small set',
    description: 'Three-way: a 15 in scoop, a 12 in mid bin and a compression-driver horn; 100 Hz and 2.4 kHz.',
    xover: [100, 2400],
    bands: [band(scoop(2, 48, 400, 3000, 0.9)), band(bin(1, 20, 250, 2000, 0.6)), band({ ...HF_HORN, horn: horn(4, 150, 0.25) })],
  },
  {
    label: "Jamaican-style: selector's rig",
    description: 'Two-way: an 18 in scoop and one 8 in horn-loaded top, crossed at 250 Hz.',
    xover: [250],
    bands: [band(scoop(3, 50, 600, 4000, 1.0, 54)), band(bin(5, 6.5, 80, 800, 0.2, true))],
  },
  // desktop-size stacks: small drivers and small horns. A small horn flares out at a high frequency, so the mid and top horns here
  // are crossed above their cutoffs and the scoop only plays the upper bass; the ported 6.5 in sub carries the low end.
  {
    label: 'Jamaican-style: mini desktop stack',
    description: 'Three-way, desktop size: a 6.5 in ported sub, a 4 in mid horn and a 0.75 in compression-driver horn; 500 Hz and 2.8 kHz. Plays from about 60 Hz.',
    xover: [500, 2800],
    lowestHz: 60,
    bands: [
      band({ driverClass: cn('6.5 in sub'), type: 'ported', volumeL: 24, tuneHz: 55 }), // 24 L (was 10, and 6 before): room for a port at a clean air speed, and a short enough tube that its own resonance sits above the 500 Hz crossover (1.52)
      band(bin(cn('4 in mid'), 0.9, 15, 250, 0.2, true)),
      band(bin(cn('0.75 in compression'), 0.1, 2, 42, 0.06, true), { invert: true }),
    ],
  },
  {
    label: 'Jamaican-style: mini scoop set',
    description: 'Three-way, desktop size: a 6.5 in rear-loaded scoop, a 4 in mid horn and a 0.75 in compression-driver horn; 450 Hz and 2.8 kHz. Plays from about 110 Hz: a scoop this small cannot go lower.',
    xover: [450, 2800],
    lowestHz: 110,
    bands: [
      band(scoop(cn('6.5 in sub'), 3.3, 40, 500, 0.4, 18)),
      band(bin(cn('4 in mid'), 0.9, 15, 250, 0.2, true)),
      band(bin(cn('0.75 in compression'), 0.1, 2, 42, 0.06, true), { invert: true }),
    ],
  },
  {
    label: 'Jamaican-style: micro stack',
    description: 'Two-way, smaller than a shoebox: a 5 in sealed mid-bass and a 0.75 in compression-driver horn, crossed at 2.8 kHz. Plays from about 200 Hz.',
    xover: [2800],
    lowestHz: 200,
    bands: [band({ driverClass: cn('5 in mid'), type: 'sealed', volumeL: 1.5 }), band(bin(cn('0.75 in compression'), 0.1, 2, 42, 0.06, true))],
  },
];

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

export const MAX_DRIVERS = 16;
/** A valid driver group: 1 to 16 drivers, and a series count that divides them (else all in parallel). */
export function group(count: unknown, series: unknown): { count: number; series: number } {
  const n = typeof count === 'number' && Number.isInteger(count) ? P.clamp(count, 1, MAX_DRIVERS) : 1;
  const s = typeof series === 'number' && Number.isInteger(series) && series >= 1 && n % series === 0 ? series : 1;
  return { count: n, series: s };
}

/** Drivers per cabinet: a whole number that divides the count (else one per box). */
export const perBoxOf = (count: number, v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= count && count % v === 0 ? v : 1);

/** Any stored value to a valid Project: unknown fields dropped, numbers clamped, always four bands. */
export function sanitizeProject(input: unknown): Project {
  const i = obj(input);
  const d = DEFAULT_PROJECT;
  const inBands = Array.isArray(i.bands) ? i.bands : [];
  const xs = Array.isArray(i.xover) ? i.xover : [];
  const nBands = typeof i.nBands === 'number' && Number.isInteger(i.nBands) ? P.clamp(i.nBands, 1, MAX_BANDS) : d.nBands;
  return {
    nBands,
    xover: d.xover.map((x, k) => num(xs[k], XOVER_RANGE, x)),
    xoShape: sanitizeShape(i.xoShape),
    bands: d.bands.map((def, k) => {
      const b = obj(inBands[k]);
      return {
        design: b.design === undefined ? def.design : sanitize(b.design),
        ...group(b.count, b.series),
        perBox: perBoxOf(group(b.count, b.series).count, b.perBox),
        ampPowerW: num(b.ampPowerW, BAND_RANGES.ampPowerW, AMP_DEFAULTS.ampPowerW),
        ampLoadOhm: AMP_LOADS.includes(b.ampLoadOhm as number) ? (b.ampLoadOhm as number) : AMP_DEFAULTS.ampLoadOhm,
        ampMinLoadOhm: num(b.ampMinLoadOhm, BAND_RANGES.ampMinLoadOhm, AMP_DEFAULTS.ampMinLoadOhm),
        build: sanitizeBuild(b.build),
        trimDb: num(b.trimDb, BAND_RANGES.trimDb, 0),
        delayMs: num(b.delayMs, BAND_RANGES.delayMs, 0),
        invert: b.invert === true,
        solo: b.solo === true,
        mute: b.mute === true,
        placement: sanitizePlacement(b.placement),
      };
    }),
    lowestHz: num(i.lowestHz, LOWEST_RANGE, d.lowestHz),
    distanceM: num(i.distanceM, DISTANCE_RANGE, d.distanceM),
    shop: sanitizeShop(i.shop),
    name: typeof i.name === 'string' ? i.name.slice(0, 60) : d.name,
    units: i.units === 'in' ? 'in' : 'mm',
    selected: typeof i.selected === 'number' && Number.isInteger(i.selected) ? P.clamp(i.selected, 0, nBands - 1) : 0,
    view: i.view === 'box' || i.view === 'build' ? i.view : 'system',
    kind: i.kind === 'speaker' || i.kind === 'car' || i.kind === 'crossover' ? i.kind : 'system',
    speaker: sanitizeLoudspeaker(i.speaker),
    car: sanitizeCar(i.car),
    xo: sanitizeXo(i.xo),
    invoice: sanitizeInvoice(i.invoice),
  };
}

const N_POINTS = 320;
export const SYSTEM_FREQS: readonly number[] = Array.from({ length: N_POINTS }, (_, k) => 20 * 1000 ** (k / (N_POINTS - 1)));
/** Top of the highest band's passband for averaging, Hz. */
const TOP_HZ = 12000;

export interface BandView {
  name: string;
  /** What the band is, in a line: driver and box. */
  summary: string;
  audible: boolean;
  /** Level through its crossover leg, with trim, at the listening distance. */
  levelDb: number[];
  /** The band's passband, Hz. */
  loHz: number;
  hiHz: number;
  /** Average level of the box itself (no crossover leg) over its passband, at 0 dB trim. */
  nativeDb: number;
  limits: BandLimits;
}

export type LimitCause = 'amp' | 'heat' | 'excursion';

/** How far the band can be driven. Voltages are amplifier RMS volts for a sine; small-signal extrapolation. */
export interface BandLimits {
  /** The amplifier's full voltage. */
  ampV: number;
  /** Where each driver takes its rated power. */
  heatV: number;
  /** Where the cone reaches Xmax at the worst frequency the band's signal can meet. */
  excursionV: number;
  limitV: number;
  cause: LimitCause;
  /** Lowest load the group presents over the band's passband, ohm. */
  minLoadOhm: number;
  /** The band's own passband level at its limit, dB SPL at the listening distance. */
  maxDb: number;
  /** How far the reference input can be raised before this band reaches its limit, dB. */
  headroomDb: number;
}

export interface SystemLimits {
  /** How far the whole system can be raised above the reference input, dB: the smallest band headroom. */
  headroomDb: number;
  /** Index of the audible band that gives up first, or -1 when none is audible. */
  limitingBand: number;
  /** Average level of the sum from the lowest frequency played to the top, at the reference input. */
  referenceDb: number;
}

export interface SystemView {
  freqs: readonly number[];
  /** The summed system, dB SPL. */
  levelDb: number[];
  bands: BandView[];
  /** The crossover points in use (ordered, at least 1.2x apart). */
  xover: number[];
  limits: SystemLimits;
  warnings: string[];
  notes: string[];
}


export function summary(d: Design): string {
  const driver = driverOf(d).name;
  if (d.type === 'horn') return `${driver}, ${d.horn.loading === 'rear' ? 'scoop' : 'horn'}, ${fmt(d.horn.cutoffHz, 0)} Hz ${d.horn.flare}`;
  const box = { sealed: 'sealed', ported: `ported at ${fmt(d.tuneHz, 0)} Hz`, bandpass: `band-pass at ${fmt(d.tuneHz, 0)} Hz`, passive: `passive radiator at ${fmt(d.tuneHz, 0)} Hz`, tline: `transmission line, ${fmt(d.tl.lengthCm, 0)} cm`, tqwt: `TQWT, ${fmt(d.tl.lengthCm, 0)} cm`, bandpass6: `6th-order band-pass at ${fmt(d.bp6.rearTuneHz, 0)} and ${fmt(d.tuneHz, 0)} Hz`, bandpass8: d.bp8.layout === 'sealed' ? `rear-sealed two-stage band-pass at ${fmt(d.bp8.innerTuneHz, 0)} and ${fmt(d.tuneHz, 0)} Hz` : `8th-order band-pass${d.bp8.layout === 'chain' ? ' (rear into front)' : ''} at ${fmt(d.bp6.rearTuneHz, 0)}, ${fmt(d.bp8.innerTuneHz, 0)} and ${fmt(d.tuneHz, 0)} Hz` }[d.type];
  return `${driver}, ${fmt(d.volumeL, d.volumeL < 10 ? 1 : 0)} L ${box}`;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * The system as functions of frequency, set up once (box geometry, crossover points): each band's pressure at 1 V
 * reference input, and their complex sum. computeSystem maps these over the plot frequencies; the tests call them at
 * the shared vectors' frequencies.
 */
export function systemEvaluator(p: Project, geos?: readonly (BaffleGeo | null)[]) {
  const n = p.nBands;
  const xover = P.effectiveCrossovers(p.xover, n);
  const active = p.bands.slice(0, n);
  const anySolo = active.some((b) => b.solo);
  // level at the listening distance outdoors: the distance law and air absorption, free field
  const room: P.RoomParams = { distanceM: p.distanceM, held: false, boundary: 0, boundaryDistM: 1, indoor: false, rt60: 1, volumeM3: 1000 };
  const bands = active.map((b, k) => {
    const raw = rawEvaluator(b.design, p.shop.thicknessMm / 1000);
    // the group as one coherent source: every driver at its share of the reference voltage
    const pRef = P.referencePressure(driverOf(b.design), REF_VOLTS * P.wiring(b.count, b.series).voltsFactor) * b.count;
    const gain = 10 ** (b.trimDb / 20) * (b.invert ? -1 : 1);
    /** The boxes alone at 0 dB trim, 1 m: no crossover leg. */
    const box = (f: number): P.Cx => P.scale(raw(f).g, pRef);
    /** The band as it plays: crossover leg, trim, polarity, distance. Everything but its delay. */
    // placement (1.54): the boundary shelf, complex, so a floor-loaded sub and a free-standing top still add as pressures
    const pl = b.placement;
    const heard = (f: number): P.Cx => P.scale(P.mul(P.mul(shapeBands(p.xoShape, f, xover)[k]!, box(f)), P.boundaryShelf(f, pl.boundary, pl.distM)), gain * P.abs(P.roomDirectResponse(room, f)));
    /** The band's crossover leg. */
    const leg = (f: number): P.Cx => shapeBands(p.xoShape, f, xover)[k]!;
    // its baffle in the sum (1.51): half space unless the band asks; diffraction from each driver's place, or the width-only step
    const geo = b.build.baffle ? geos?.[k] ?? null : null;
    const srcs = b.build.baffle === 'diffraction' && geo ? geo.spots.map((s) => P.edgeSources(geo.outline, s.x, s.y)).filter((x): x is P.EdgeSource[] => x !== null) : [];
    const widthM = geo ? Math.max(...geo.outline.map((q) => q[0])) - Math.min(...geo.outline.map((q) => q[0])) : 0;
    // a response measured on the driver's baffle (1.53) already holds that baffle's diffraction: above the splice the model adds none
    const meas = measuredOf(b.design);
    const baffle = (f: number): P.Cx => {
      const own = srcs.length ? P.scale(srcs.reduce((a, e) => P.add(a, P.diffraction(f, e)), P.cx(0)), 1 / srcs.length) : geo ? P.baffleStepShelf(f, widthM) : P.cx(1);
      const w = meas?.onBaffle && geo ? P.spliceWeight(f, meas.spliceHz) : 0;
      return w === 0 ? own : P.add(P.scale(own, 1 - w), P.cx(w));
    };
    const played = (f: number): P.Cx => P.mul(heard(f), baffle(f));
    /** The band at 1 m with its crossover leg, trim and polarity, before distance, placement and delay (the Room page source). */
    const source = (f: number): P.Cx => P.scale(P.mul(leg(f), box(f)), gain);
    return { b, raw, leg, box, source, played, baffleUsed: geo ? (srcs.length ? 'diffraction' : 'step') : b.build.baffle ? 'none' : 'off', audible: !b.mute && (!anySolo || b.solo), loHz: k === 0 ? p.lowestHz : xover[k - 1]!, hiHz: k === n - 1 ? TOP_HZ : xover[k]! };
  });
  const total = (f: number): P.Cx => P.systemPressure(f, bands.filter((x) => x.audible).map((x) => ({ pressure: x.played(f), delayS: x.b.delayMs / 1000 })));
  return { n, xover, bands, total, anySolo };
}

export function computeSystem(p: Project, geos?: readonly (BaffleGeo | null)[]): SystemView {
  const sys = systemEvaluator(p, geos);
  const { n, xover, anySolo } = sys;
  const freqs = SYSTEM_FREQS;
  const perBand = sys.bands.map((x) => {
    const inBand = freqs.filter((f) => f >= x.loHz && f <= x.hiHz).map((f) => P.splDb(P.abs(x.box(f))));
    return { ...x, curve: freqs.map((f) => x.played(f)), nativeDb: inBand.length ? mean(inBand) : Number.NaN };
  });
  const floor = (pa: number): number => P.splDb(Math.max(pa, 1e-12));
  const levelDb = freqs.map((f) => floor(P.abs(sys.total(f))));
  const bands: BandView[] = perBand.map((x, k) => ({
    name: bandName(n, k),
    summary: summary(x.b.design),
    audible: x.audible,
    levelDb: x.curve.map((v) => floor(P.abs(v))),
    loHz: x.loHz,
    hiHz: x.hiHz,
    nativeDb: x.nativeDb,
    limits: bandLimits(x, p.lowestHz, x.nativeDb),
  }));

  const warnings: string[] = [];
  const notes: string[] = [];
  perBand.forEach((x, k) => {
    if (x.baffleUsed === 'diffraction') notes.push(`${bands[k]!.name}: free-standing, with the edge diffraction of its baffle from where its drivers sit (6 dB down below the baffle's size, ripple above it).`);
    else if (x.baffleUsed === 'step') notes.push(`${bands[k]!.name}: free-standing, with the simple baffle step from its box's width.`);
    else if (x.baffleUsed === 'none') notes.push(`${bands[k]!.name}: its baffle setting needs a flat front baffle with the drivers on it (not a horn, a line, a wedge or a baffle facing down), so it is taken on the ground, in half space.`);
  });
  bands.forEach((v, k) => {
    const b = perBand[k]!.b;
    const driver = driverOf(b.design);
    const l = v.limits;
    const f1 = portModeOf(b.design);
    if (f1 !== null && f1 < v.hiHz) warnings.push(`${v.name}: ${portModeWarning(`the port's own resonance is at ${fmt(f1, 0)} Hz, inside this band (it plays up to ${fmt(v.hiHz, 0)} Hz).`)}`);
    if (l.minLoadOhm < b.ampMinLoadOhm) warnings.push(`${v.name}: the load falls to ${fmt(l.minLoadOhm)} Ω, under the amp's ${fmt(b.ampMinLoadOhm)} Ω minimum. Wire the drivers differently or put fewer on the channel.`);
    if (l.ampV > l.heatV) warnings.push(`${v.name}: at full power the amp puts ${fmt((l.ampV / b.series) ** 2 / driver.re, 0)} W into each driver, rated ${fmt(driver.pe, 0)} W.`);
    if (l.ampV > l.excursionV)
      warnings.push(`${v.name}: at full power the cone passes Xmax (${fmt(driver.xmax * 1000)} mm). It gets there at ${fmt(l.excursionV)} V, ${fmt(l.excursionV ** 2 / b.ampLoadOhm, 0)} W on the amp's rating. Raise the lowest frequency played or the crossover under this band.`);
  });
  const heard = bands.map((v, k) => ({ v, k })).filter((x) => x.v.audible);
  const limiting = heard.reduce((best, x) => (best === null || x.v.limits.headroomDb < best.v.limits.headroomDb ? x : best), null as (typeof heard)[number] | null);
  const span = levelDb.filter((_, i) => freqs[i]! >= p.lowestHz && freqs[i]! <= TOP_HZ);
  const limits: SystemLimits = { headroomDb: limiting ? limiting.v.limits.headroomDb : Number.NaN, limitingBand: limiting ? limiting.k : -1, referenceDb: span.length ? mean(span) : Number.NaN };
  const at = (values: number[], f: number): number => values[freqs.findIndex((x) => x >= f)]!;
  xover.forEach((fx, k) => {
    const lower = perBand[k]!;
    const upper = perBand[k + 1]!;
    if (!lower.audible || !upper.audible) return;
    // two bands in step add to +6 dB over either leg at the crossover; far less means they are fighting
    const legsDb = Math.max(at(bands[k]!.levelDb, fx), at(bands[k + 1]!.levelDb, fx));
    const short = legsDb + 6 - at(levelDb, fx);
    if (short > 6) warnings.push(`${bands[k]!.name} and ${bands[k + 1]!.name} cancel at the ${fmt(fx, 0)} Hz crossover: the sum is ${fmt(short)} dB under what two bands in step would give. Try inverting ${bands[k + 1]!.name}, or delay.`);
    if (Math.abs(fx - p.xover[k]!) > 1e-9) notes.push(`Crossover ${k + 1} is used at ${fmt(fx, 0)} Hz, not ${fmt(p.xover[k]!, 0)} Hz: points must rise by at least 1.2x.`);
  });
  notes.push(...shapeNotes(p.xoShape, bands.map((v) => v.name)));
  if (anySolo) notes.push('A band is soloed: the sum shows the soloed bands only.');
  notes.push(`Levels are for ${REF_VOLTS} V into a band at 0 dB trim, in half space, at ${fmt(p.distanceM)} m outdoors. Horn bands are radiated power, not on-axis level.`);

  notes.push('Limits are for a steady sine and ignore power compression and any limiter: real programme has peaks above its average, so treat them as ceilings, not operating points. Each driver is taken to be in its own box.');

  return { freqs, levelDb, bands, xover, limits, warnings, notes };
}

/** Limits of one band of a system. nativeDb is its own passband level at the reference input, 1 m. */
function bandLimits(x: ReturnType<typeof systemEvaluator>['bands'][number], lowestHz: number, nativeDb: number): BandLimits {
  const b = x.b;
  const driver = driverOf(b.design);
  const w = P.wiring(b.count, b.series);
  // the cone meets whatever the band's signal holds from the lowest frequency played upwards, shaped by its crossover leg
  const worstX = Math.max(...[lowestHz, ...SYSTEM_FREQS.filter((f) => f > lowestHz)].map((f) => P.abs(x.raw(f).x) * P.abs(x.leg(f))));
  const ampV = P.ampVolts(b.ampPowerW, b.ampLoadOhm);
  const heatV = P.thermalLimitVolts(driver.pe, driver.re, b.series);
  const excursionV = P.excursionLimitVolts(driver.xmax, worstX, b.series);
  const limitV = Math.min(ampV, heatV, excursionV);
  const inBand = [x.loHz, ...SYSTEM_FREQS.filter((f) => f > x.loHz && f < x.hiHz), x.hiHz];
  return {
    ampV,
    heatV,
    excursionV,
    limitV,
    cause: limitV === ampV ? 'amp' : limitV === heatV ? 'heat' : 'excursion',
    minLoadOhm: Math.min(...inBand.map((f) => P.abs(x.raw(f).z))) * w.loadFactor,
    maxDb: nativeDb + 20 * Math.log10(limitV / REF_VOLTS),
    headroomDb: 20 * Math.log10(limitV / (REF_VOLTS * 10 ** (b.trimDb / 20))),
  };
}

/**
 * Trims that bring every active band's own passband level down to the quietest band's (which stays at 0 dB),
 * rounded to 0.1 dB. Muted and soloed bands are levelled too.
 */
export function levelTrims(p: Project): number[] {
  const native = computeSystem(p).bands.map((b) => b.nativeDb);
  // a band with no passband (the lowest frequency set above its crossover) has no level to match: leave it alone
  const target = Math.min(...native.filter(Number.isFinite));
  return native.map((v) => (Number.isFinite(v) ? Math.round((target - v) * 10) / 10 + 0 : 0));
}

/** A template as a project: its bands and crossovers, the rest of the current project kept, trims levelled. */
export function applyTemplate(p: Project, index: number): Project {
  const t = TEMPLATES[index]!;
  const bands = DEFAULT_BANDS().map((def, k) => t.bands[k] ?? def);
  const next: Project = { ...p, nBands: t.bands.length, xover: DEFAULT_PROJECT.xover.map((x, k) => t.xover[k] ?? x), bands, selected: 0, view: 'system', lowestHz: t.lowestHz ?? p.lowestHz };
  const trims = levelTrims(next);
  return sanitizeProject({ ...next, bands: bands.map((b, k) => ({ ...b, trimDb: trims[k] ?? 0, ampPowerW: ampJustWithin(driverOf(b.design), b) })) });
}

/** Rating, into the band's amp load, of an amp that just reaches the drivers' thermal limit (rounded down). */
const ampJustWithin = (d: { pe: number; re: number }, b: Band): number => Math.max(1, Math.floor((d.pe * d.re * b.series * b.series) / b.ampLoadOhm));
