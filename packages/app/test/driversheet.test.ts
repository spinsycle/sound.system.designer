// 1.19: every number on a driver datasheet has a field. The reference is a 5-1/2 in dual-coil woofer's sheet, typed the way the
// sheet prints it (inches, cubic feet, pounds), through the form, the CSV import and the library export, and on into a design.
import { describe, expect, it } from 'vitest';
import { buildEntry, parseEntry, snapshotOf, snapshotSpec } from '../src/drivers/entry';
import { FIELDS, blankForm, convertTyped, formFromEntry, inputFromForm, readField, unitOf } from '../src/drivers/fields';
import { DB_CSV_TEMPLATE, parseDriverCsvEntries } from '../src/drivers/csv';
import { exportDb, importDb } from '../src/drivers/library';
import { parseLength } from '../src/units';
import { coneOf, designMount, driverLabel, mountOf } from '../src/mount';
import * as M from '../src/model';

const IN = 0.0254;
/** The sheet, as typed into the form. */
const SHEET: Record<string, string> = {
  fs: '40', re: '6.6', le: '1.6', qms: '2.94', qes: '0.45', qts: '0.39', vasM3: '0.27 ft3', cms: '0.6', bl: '9.8', mms: '26.6', xmax: '14.7', sd: '95',
  nomDiaM: '5-1/2"', boltCircleM: '5.5 in', pe: '200', pmaxW: '400', coils: '2', coilOhm: '4', znomOhm: '8', freqLoHz: '30', freqHiHz: '4000',
  sensDb: '83.3', vcDiaM: '1.5"', outsideDiaM: '6"', cutoutWM: '5"', depthM: '4.125"', mountHoles: '4', weightKg: '8.1 lb', price: '119.98',
};
const form = { ...blankForm(), manufacturer: 'Acme', series: 'Hi-Ex', model: 'W150-4', partNumber: '295-102', ...SHEET };

describe('a datasheet typed into the form', () => {
  const { input, errors } = inputFromForm(form);
  const r = buildEntry(input, 'w150', '2026-11-25');
  it('reads every field, with the units the sheet uses', () => {
    expect(errors).toEqual([]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const e = r.entry;
    expect(e.partNumber).toBe('295-102');
    expect(e.nomDiaM).toBeCloseTo(5.5 * IN, 9);
    expect(e.boltCircleM).toBeCloseTo(5.5 * IN, 9);
    expect(e.outsideDiaM).toBeCloseTo(6 * IN, 9);
    expect(e.cutoutWM).toBeCloseTo(5 * IN, 9);
    expect(e.depthM).toBeCloseTo(4.125 * IN, 9);
    expect(e.vcDiaM).toBeCloseTo(1.5 * IN, 9);
    expect(e.vasM3).toBeCloseTo(0.27 * 0.0283168466, 9);
    expect(e.weightKg).toBeCloseTo(8.1 * 0.45359237, 9);
    expect(e.mms).toBeCloseTo(0.0266, 9);
    expect(e.cms).toBeCloseTo(0.0006, 9);
    expect(e.le).toBeCloseTo(0.0016, 9);
    expect(e.sd).toBeCloseTo(0.0095, 9);
    expect([e.pe, e.pmaxW, e.coils, e.coilOhm, e.znomOhm, e.freqLoHz, e.freqHiHz, e.sensDb, e.mountHoles, e.price]).toEqual([200, 400, 2, 4, 8, 30, 4000, 83.3, 4, 119.98]);
    expect(e.derived).not.toContain('znomOhm'); // typed, not worked out
  });
  it('survives a round trip through the form, the library file and back', () => {
    if (!r.ok) throw new Error();
    const again = buildEntry(inputFromForm(formFromEntry(r.entry), r.entry).input, 'w150', '2026-11-25');
    if (!again.ok) throw new Error(again.errors.join());
    for (const f of FIELDS) {
      const a = again.entry[f.key];
      const b = r.entry[f.key];
      expect(a === undefined, f.key).toBe(b === undefined);
      if (a !== undefined) expect(Math.abs(a - b!) / Math.abs(b!), f.key).toBeLessThan(1e-5); // the form shows six digits
    }
    expect(again.entry.partNumber).toBe('295-102');
    const back = importDb({ user: [], genericFav: [] }, exportDb({ user: [r.entry], genericFav: [] }), '2026-11-25');
    expect(back.ok && back.db.user[0]).toEqual(r.entry);
    expect(parseEntry(JSON.parse(JSON.stringify(r.entry)), '2026-11-25')).toEqual({ ok: true, entry: r.entry });
  });
  it('works out Znom from two 4 ohm coils in series when not typed', () => {
    const e = buildEntry(inputFromForm({ ...form, znomOhm: '' }).input, 'x', '2026-11-25');
    expect(e.ok && [e.entry.znomOhm, e.entry.derived.includes('znomOhm')]).toEqual([8, true]);
  });
  it('refuses numbers that contradict each other or are not whole', () => {
    const bad = (over: Record<string, string>): string[] => {
      const b = buildEntry(inputFromForm({ ...form, ...over }).input, 'x', '2026-11-25');
      return b.ok ? [] : b.errors;
    };
    expect(bad({ pmaxW: '150' })).toEqual(['Power MAX must be at least the RMS power (Pe).']);
    expect(bad({ freqHiHz: '30' })).toEqual(['The response high end must be above its low end.']);
    expect(bad({ cutoutWM: '6"' })).toEqual(['The cut-out must be smaller than the outside diameter, or the frame falls through the hole.']);
    expect(bad({ coils: '1.5' })).toEqual(['Voice coils must be a whole number.']);
    expect(bad({ mountHoles: '4.2' })).toEqual(['Mounting holes must be a whole number.']);
    expect(bad({ coils: '5' })).toEqual(['Voice coils must be a number from 1 to 4.']);
  });
});

describe('reading typed values', () => {
  const f = (k: string) => FIELDS.find((x) => x.key === k)!;
  it('lengths take mm, cm, inches and fractions', () => {
    expect(readField(f('depthM'), '105')).toBeCloseTo(0.105, 12);
    expect(readField(f('depthM'), '10.5 cm')).toBeCloseTo(0.105, 12);
    expect(readField(f('depthM'), '4-1/8"')).toBeCloseTo(4.125 * IN, 12);
    expect(readField(f('depthM'), '4 1/8 in')).toBeCloseTo(4.125 * IN, 12);
    expect(readField(f('depthM'), 'deep')).toBeNull();
  });
  it('volumes take litres or cubic feet; weights kg or pounds; other fields plain numbers only', () => {
    expect(readField(f('vasM3'), '7.6')).toBeCloseTo(0.0076, 12);
    expect(readField(f('vasM3'), '7.6 L')).toBeCloseTo(0.0076, 12);
    expect(readField(f('vasM3'), '1 cu ft')).toBeCloseTo(0.028316846592, 12);
    expect(readField(f('weightKg'), '2 lbs')).toBeCloseTo(0.90718474, 12);
    expect(readField(f('weightKg'), '3.7 kg')).toBe(3.7);
    expect(readField(f('fs'), '40 Hz')).toBeNull();
    expect(readField(f('fs'), '40,5')).toBe(40.5);
  });
  it('parseLength reads a datasheet fraction', () => {
    expect(parseLength('5-1/2"', 'mm')).toBeCloseTo(139.7, 9);
    expect(parseLength('5 - 1/2 in', 'mm')).toBeCloseTo(139.7, 9);
    expect(parseLength('6”', 'mm')).toBeCloseTo(152.4, 9);
  });
});

describe('the CSV import', () => {
  it('reads the template, part number apart from the model', () => {
    const r = parseDriverCsvEntries(DB_CSV_TEMPLATE, '2026-11-25', () => 'id');
    expect(r.errors).toEqual([]);
    const e = r.entries[0]!;
    expect([e.pmaxW, e.coils, e.coilOhm, e.mountHoles, e.freqLoHz, e.freqHiHz, e.weightKg, e.price]).toEqual([800, 1, 8, 8, 35, 2000, 6.5, 120]);
    expect([e.nomDiaM, e.outsideDiaM, e.boltCircleM, e.flangeM, e.vcDiaM]).toEqual([0.305, 0.31, 0.295, 0.008, 0.065]);
  });
  it('a part number column alone names the row', () => {
    const r = parseDriverCsvEntries('part_number,fs,re,qts,qms\n295-102,40,6.6,0.39,2.94\n', '2026-11-25', () => 'id');
    expect(r.errors).toEqual([]);
    expect([r.entries[0]!.partNumber, r.entries[0]!.model]).toEqual(['295-102', 'Generic']);
  });
});

describe('mounting', () => {
  const ok = buildEntry(inputFromForm(form).input, 'w150', '2026-11-25');
  if (!ok.ok) throw new Error(ok.errors.join());
  const snap = snapshotOf(ok.entry)!;
  it('the snapshot carries the frame, cut-out, depth and price into a design', () => {
    expect([snap.cutoutWM, snap.outsideDiaM, snap.depthM, snap.price]).toEqual([ok.entry.cutoutWM, ok.entry.outsideDiaM, ok.entry.depthM, 119.98]);
    const d = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: snap });
    expect(d.libDriver).toEqual(snap);
    const m = designMount(d);
    expect(m.cutoutM).toBeCloseTo(5 * IN, 12);
    expect(m.outsideM).toBeCloseTo(6 * IN, 12);
    expect(m.depthM).toBeCloseTo(4.125 * IN, 12);
    expect(m.estimated).toBe(false);
    expect(driverLabel(d)).toBe(ok.entry.name);
  });
  it('a generic class gets an estimated real-size cut-out and the rest, deep', () => {
    const d = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2 });
    const sd = M.driverOf(d).sd;
    const m = designMount(d);
    expect(m.cutoutM).toBeCloseTo(coneOf(sd) * 1.12, 12);
    const cut = coneOf(sd) * 1.12;
    expect(m.outsideM).toBeCloseTo(cut + 2 * (0.01 + 0.03 * cut), 12); // a ring 1 cm plus 3 % of the hole all round
    expect(m.depthM).toBeCloseTo(coneOf(sd) * 0.5 + 0.03, 12);
    expect(m.estimated).toBe(true);
    expect(driverLabel(d)).toBe(`${M.driverOf(d).name} driver`);
  });
  it('a missing number is estimated and flagged, the others kept', () => {
    const m = mountOf(0.0095, { ...snap, depthM: undefined });
    expect(m.cutoutM).toBeCloseTo(5 * IN, 12);
    expect(m.outsideM).toBeCloseTo(6 * IN, 12);
    expect(m.estimated).toBe(true);
    expect(m.depthM).toBeCloseTo(coneOf(0.0095) * 0.5 + 0.03, 12);
    expect(mountOf(0.0095, undefined, 0.14).depthM).toBe(0.14); // a car sub class's own depth
    expect(m.motorM).toBeCloseTo(Math.min(6 * IN * 0.55, 5 * IN * 0.95), 12);
  });
  it('a snapshot with a number out of range is refused', () => {
    expect(M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: { ...snap, outsideDiaM: 3 } }).libDriver).toBeUndefined();
    expect(snapshotSpec(snap).sd).toBe(snap.sd);
  });
});

describe('form unit buttons (1.34)', () => {
  const f = (k: string) => FIELDS.find((x) => x.key === k)!;
  it('plain numbers are read in the field unit of the chosen system', () => {
    expect(readField(f('sd'), '20', 'imperial')).toBeCloseTo(20 * 6.4516e-4, 12);
    expect(readField(f('vasM3'), '2', 'imperial')).toBeCloseTo(2 * 0.028316846592, 12);
    expect(readField(f('mms'), '3', 'imperial')).toBeCloseTo(3 * 0.028349523125, 12);
    expect(readField(f('xmax'), '0.5', 'imperial')).toBeCloseTo(0.5 * IN, 12);
    expect(readField(f('weightKg'), '10', 'imperial')).toBeCloseTo(4.5359237, 9);
    expect(readField(f('fs'), '40', 'imperial')).toBe(40);
    expect(readField(f('sd'), '20 in2', 'metric')).toBeCloseTo(20 * 6.4516e-4, 12);
    expect(readField(f('sd'), '129 cm²', 'imperial')).toBeCloseTo(0.0129, 12);
    expect(unitOf(f('sd'), 'imperial')).toBe('in²');
    expect(unitOf(f('re'), 'imperial')).toBe('ohm');
  });
  it('imperial typing gives the same driver as the metric equivalents', () => {
    const metric = inputFromForm({ ...blankForm(), fs: '30', re: '3.4', qts: '0.4', qes: '0.45', vasM3: '56.63', sd: '129.03', xmax: '12.7', mms: '113.4' }).input;
    const imp = inputFromForm({ ...blankForm(), fs: '30', re: '3.4', qts: '0.4', qes: '0.45', vasM3: '2', sd: '20', xmax: '0.5', mms: '4' }, undefined, { fs: 'metric' }, 'imperial').input;
    for (const k of ['vasM3', 'sd', 'xmax', 'mms'] as const) expect(imp[k]!).toBeCloseTo(metric[k]!, 4);
    // one field switched back to metric inside an imperial form
    expect(inputFromForm({ ...blankForm(), fs: '30', re: '3.4', qts: '0.4', qes: '0.45', sd: '129.03' }, undefined, { sd: 'metric' }, 'imperial').input.sd).toBeCloseTo(0.012903, 9);
  });
  it('switching a field converts what is typed and leaves non-numbers alone', () => {
    expect(convertTyped(f('vasM3'), '56.6337', 'metric', 'imperial')).toBe('2');
    expect(convertTyped(f('sd'), '20', 'imperial', 'metric')).toBe('129.032');
    expect(convertTyped(f('sd'), '', 'imperial', 'metric')).toBe('');
    expect(convertTyped(f('sd'), 'abc', 'imperial', 'metric')).toBe('abc');
    expect(formFromEntry(snapshotFree(), 'imperial').xmax).toBe('0.5');
  });
});

function snapshotFree() {
  const r = buildEntry({ fs: 30, re: 3.4, qts: 0.4, qes: 0.45, xmax: 0.0127 } as never, 'x', '2026-11-26');
  if (!r.ok) throw new Error(r.errors.join());
  return r.entry;
}
