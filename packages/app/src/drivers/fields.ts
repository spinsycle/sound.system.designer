// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The driver form: which numbers it asks for, in datasheet units, and the two-way conversion between the text a person types and the
// SI numbers of a DriverInput. Numbers that were derived (not typed) are left out of a form built from an entry, so saving never turns
// a computed value into a typed one.
import { DRIVER_KINDS, type DriverEntry, type DriverInput, type DriverKind, autoName } from './entry';
import { KG_PER_LB, KG_PER_OZ, M2_PER_IN2, M3_PER_FT3, MM_PER_IN, type UnitSystem, parseLength } from '../units';

type NumKey =
  | 'fs' | 're' | 'qts' | 'qes' | 'qms' | 'vasM3' | 'sd' | 'xmax' | 'pe' | 'le' | 'mms' | 'cms' | 'bl' | 'rms' | 'sensDb' | 'znomOhm' | 'xmechM' | 'cutoutWM' | 'cutoutHM' | 'depthM'
  | 'pmaxW' | 'coils' | 'coilOhm' | 'nomDiaM' | 'outsideDiaM' | 'boltCircleM' | 'mountHoles' | 'flangeM' | 'vcDiaM' | 'weightKg' | 'freqLoHz' | 'freqHiHz' | 'price';

/** Headings the form groups its numbers under. */
export const GROUPS = { ts: 'Thiele-Small parameters', power: 'Power and impedance', mount: 'Mounting and size', other: 'Response, weight and price' } as const;
export type Group = keyof typeof GROUPS;
/**
 * How a typed value is read besides a plain number in the field's unit: a length also takes inches, fractions and a unit as a
 * datasheet writes them (5-1/2", 4.125 in, 127 mm, 12.7 cm); a volume also takes cubic feet (0.27 ft3); a weight also takes pounds.
 */
type Parse = 'length' | 'volume' | 'weight' | 'area';

export interface FieldDef {
  key: NumKey;
  label: string;
  unit: string;
  /** SI value = typed value x scale. */
  scale: number;
  /** In the first group (needed to make a driver at all, with two of the three Q values). */
  core: boolean;
  group: Group;
  parse?: Parse;
  /** The imperial unit a datasheet may give instead (1.34): SI value = typed value x scale. */
  imp?: { unit: string; scale: number };
}

const IN = { unit: 'in', scale: MM_PER_IN / 1000 };

export const FIELDS: readonly FieldDef[] = [
  { key: 'fs', label: 'Resonant frequency fs', unit: 'Hz', scale: 1, core: true, group: 'ts' },
  { key: 're', label: 'DC resistance Re', unit: 'ohm', scale: 1, core: true, group: 'ts' },
  { key: 'qts', label: 'Total Q (Qts)', unit: '', scale: 1, core: true, group: 'ts' },
  { key: 'qes', label: 'Electrical Q (Qes)', unit: '', scale: 1, core: true, group: 'ts' },
  { key: 'qms', label: 'Mechanical Q (Qms)', unit: '', scale: 1, core: true, group: 'ts' },
  { key: 'vasM3', label: 'Compliance volume Vas', unit: 'L', scale: 1e-3, core: false, group: 'ts', parse: 'volume', imp: { unit: 'ft³', scale: M3_PER_FT3 } },
  { key: 'sd', label: 'Cone area Sd', unit: 'cm²', scale: 1e-4, core: false, group: 'ts', parse: 'area', imp: { unit: 'in²', scale: M2_PER_IN2 } },
  { key: 'xmax', label: 'Max linear excursion Xmax', unit: 'mm', scale: 1e-3, core: false, group: 'ts', parse: 'length', imp: IN },
  { key: 'le', label: 'Voice coil inductance Le', unit: 'mH', scale: 1e-3, core: false, group: 'ts' },
  { key: 'mms', label: 'Mms incl. airload', unit: 'g', scale: 1e-3, core: false, group: 'ts', imp: { unit: 'oz', scale: KG_PER_OZ } },
  { key: 'cms', label: 'Mechanical compliance Cms', unit: 'mm/N', scale: 1e-3, core: false, group: 'ts' },
  { key: 'bl', label: 'BL product', unit: 'T m', scale: 1, core: false, group: 'ts' },
  { key: 'rms', label: 'Mechanical resistance Rms', unit: 'N s/m', scale: 1, core: false, group: 'ts' },
  { key: 'xmechM', label: 'Xmech', unit: 'mm', scale: 1e-3, core: false, group: 'ts', parse: 'length', imp: IN },
  { key: 'pe', label: 'Power RMS (Pe)', unit: 'W', scale: 1, core: false, group: 'power' },
  { key: 'pmaxW', label: 'Power MAX', unit: 'W', scale: 1, core: false, group: 'power' },
  { key: 'znomOhm', label: 'Nominal impedance', unit: 'ohm', scale: 1, core: false, group: 'power' },
  { key: 'coils', label: 'Voice coils (2 = dual)', unit: '', scale: 1, core: false, group: 'power' },
  { key: 'coilOhm', label: 'Ohms per coil', unit: 'ohm', scale: 1, core: false, group: 'power' },
  { key: 'sensDb', label: 'Sensitivity', unit: 'dB 2.83 V / 1 m', scale: 1, core: false, group: 'power' },
  { key: 'vcDiaM', label: 'Voice coil diameter', unit: 'mm', scale: 1e-3, core: false, group: 'power', parse: 'length', imp: IN },
  { key: 'nomDiaM', label: 'Nominal diameter', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'outsideDiaM', label: 'Overall outside diameter', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'cutoutWM', label: 'Baffle cut-out diameter (or width)', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'cutoutHM', label: 'Cut-out height (oval only)', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'depthM', label: 'Mounting depth', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'boltCircleM', label: 'Bolt circle diameter', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'mountHoles', label: 'Mounting holes', unit: '', scale: 1, core: false, group: 'mount' },
  { key: 'flangeM', label: 'Flange thickness', unit: 'mm', scale: 1e-3, core: false, group: 'mount', parse: 'length', imp: IN },
  { key: 'freqLoHz', label: 'Frequency response from', unit: 'Hz', scale: 1, core: false, group: 'other' },
  { key: 'freqHiHz', label: 'Frequency response to', unit: 'Hz', scale: 1, core: false, group: 'other' },
  { key: 'weightKg', label: 'Weight', unit: 'kg', scale: 1, core: false, group: 'other', parse: 'weight', imp: { unit: 'lb', scale: KG_PER_LB } },
  { key: 'price', label: 'Price (each)', unit: '', scale: 1, core: false, group: 'other' },
];

const NUM = String.raw`(\d*\.?\d+)`;
/**
 * One typed value as an SI number, or null when it is not a number. Commas count as decimal points. Lengths, volumes and
 * weights may carry a unit (see Parse); anything else must be a plain number in the field's unit.
 */
export function readField(f: FieldDef, raw: string, sys: UnitSystem = 'metric'): number | null {
  const t = raw.trim().replace(',', '.');
  if (f.parse === 'length') {
    const mm = parseLength(t, sys === 'imperial' && f.imp ? 'in' : 'mm');
    if (mm !== null) return mm / 1000;
    const cm = new RegExp(`^${NUM}\\s*cm$`, 'i').exec(t);
    return cm ? Number(cm[1]) / 100 : null;
  }
  if (f.parse === 'volume') {
    const ft = new RegExp(`^${NUM}\\s*(ft3|ft³|cu\\s*ft|cuft)$`, 'i').exec(t);
    if (ft) return Number(ft[1]) * M3_PER_FT3;
    const l = new RegExp(`^${NUM}\\s*l$`, 'i').exec(t);
    if (l) return Number(l[1]) / 1000;
  }
  if (f.parse === 'weight') {
    const lb = new RegExp(`^${NUM}\\s*(lb|lbs)$`, 'i').exec(t);
    if (lb) return Number(lb[1]) * KG_PER_LB;
    const kg = new RegExp(`^${NUM}\\s*kg$`, 'i').exec(t);
    if (kg) return Number(kg[1]);
  }
  if (f.parse === 'area') {
    const sqin = new RegExp(`^${NUM}\\s*(in2|in²|sq\\s*in)$`, 'i').exec(t);
    if (sqin) return Number(sqin[1]) * M2_PER_IN2;
    const cm2 = new RegExp(`^${NUM}\\s*(cm2|cm²)$`, 'i').exec(t);
    if (cm2) return Number(cm2[1]) * 1e-4;
  }
  const n = Number(t);
  return t !== '' && Number.isFinite(n) ? n * scaleOf(f, sys) : null;
}

/** The unit a field is typed in for a system: its imperial unit when it has one, else its datasheet unit. */
export const unitOf = (f: FieldDef, sys: UnitSystem): string => (sys === 'imperial' && f.imp ? f.imp.unit : f.unit);
const scaleOf = (f: FieldDef, sys: UnitSystem): number => (sys === 'imperial' && f.imp ? f.imp.scale : f.scale);
/** Each field's unit system in a form: the form's, unless that one field was switched. */
export type FieldUnits = Partial<Record<NumKey, UnitSystem>>;

export type FormState = Record<NumKey, string> & { name: string; manufacturer: string; series: string; model: string; partNumber: string; kind: DriverKind | ''; notes: string };

export const blankForm = (): FormState => ({
  ...(Object.fromEntries(FIELDS.map((f) => [f.key, ''])) as Record<NumKey, string>),
  name: '',
  manufacturer: '',
  series: '',
  model: '',
  partNumber: '',
  kind: '',
  notes: '',
});

/** A number as short text: six significant digits, no trailing zeros. */
export const fmt = (x: number): string => String(Number(x.toPrecision(6)));
/** Same number in datasheet units for a field. */
export const shown = (f: FieldDef, si: number, sys: UnitSystem = 'metric'): string => fmt(si / scaleOf(f, sys));
/** What is typed in a field, rewritten for another unit system; unchanged when it is empty or not a number. */
export function convertTyped(f: FieldDef, raw: string, from: UnitSystem, to: UnitSystem): string {
  const si = raw.trim() === '' ? null : readField(f, raw, from);
  return si === null ? raw : shown(f, si, to);
}

const GENERIC = 'Generic';
export function formFromEntry(e: DriverEntry, sys: UnitSystem = 'metric'): FormState {
  const f = blankForm();
  for (const d of FIELDS) {
    const v = e[d.key];
    if (v !== undefined && !e.derived.includes(d.key)) f[d.key] = shown(d, v, sys);
  }
  f.name = e.name === autoName(e) ? '' : e.name; // an automatic name keeps following manufacturer, series and model
  f.manufacturer = e.manufacturer === GENERIC ? '' : e.manufacturer;
  f.series = e.series === GENERIC ? '' : e.series;
  f.model = e.model === GENERIC ? '' : e.model;
  f.partNumber = e.partNumber;
  f.kind = e.kind;
  f.notes = e.notes;
  return f;
}

/** What the form says, as a DriverInput; `errors` lists the fields that are not numbers. `base` keeps identity (source, id, record). */
export function inputFromForm(f: FormState, base?: DriverEntry, units: FieldUnits = {}, sys: UnitSystem = 'metric'): { input: DriverInput; errors: string[] } {
  const errors: string[] = [];
  const input: Record<string, unknown> = {};
  for (const d of FIELDS) {
    if (f[d.key].trim() === '') continue;
    const n = readField(d, f[d.key], units[d.key] ?? sys);
    if (n === null) errors.push(`${d.label} is not a number${d.parse === 'length' ? ' or a length (mm, or inches written 5-1/2")' : ''}.`);
    else input[d.key] = Number(n.toPrecision(12));
  }
  input.name = f.name;
  input.manufacturer = f.manufacturer;
  input.series = f.series;
  input.model = f.model;
  input.partNumber = f.partNumber;
  input.notes = f.notes;
  if (DRIVER_KINDS.includes(f.kind as DriverKind)) input.kind = f.kind;
  if (base) {
    input.favourite = base.favourite;
    input.source = base.source === 'generic' ? 'hand' : base.source;
    input.addedAt = base.addedAt;
    if (base.record) input.record = base.record;
  }
  return { input: input as DriverInput, errors };
}
