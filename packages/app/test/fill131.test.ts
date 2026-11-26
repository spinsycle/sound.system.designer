// 1.31: poly fill on every page, sealed and ported, with a switch; the readouts follow it.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as C from '../src/carsub';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';

const d15 = (more: Partial<M.Design>): M.Design => M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, portAuto: false, ...more });
const val = (c: M.Computed, label: string): string | undefined => [...c.readouts, ...c.extras].find((r) => r.label.startsWith(label))?.value;
const num = (s: string | undefined): number => Number.parseFloat(s!);

describe('the fill rule for a vented box, worked by hand', () => {
  it('half fill: air x1.1, Fb / sqrt(1.1), 1/QL + 0.1', () => {
    const v = P.ventedFilled(0.1, 40, 7, 0.5);
    expect(v.vb).toBeCloseTo(0.11, 12);
    expect(v.fb).toBeCloseTo(40 / Math.sqrt(1.1), 12);
    expect(1 / v.ql!).toBeCloseTo(1 / 7 + 0.1, 12);
  });
  it('a lossless box gets QL = 1 / loss; no fill changes nothing', () => {
    expect(P.ventedFilled(0.1, 40, undefined, 1).ql).toBeCloseTo(5, 12);
    expect(P.ventedFilled(0.1, 40, undefined, 0)).toEqual({ vb: 0.1, fb: 40, ql: undefined });
  });
});

describe('the switch', () => {
  it('off is the same as no fill, whatever the percentage', () => {
    for (const type of ['sealed', 'ported'] as const) {
      const base = d15({ type, volumeL: 80, tuneHz: 36, fillPct: 0 });
      const off = d15({ type, volumeL: 80, tuneHz: 36, fillPct: 80, fillOn: false });
      expect(M.compute(off).curves).toEqual(M.compute(base).curves);
      expect(M.fillOf(off)).toBe(0);
    }
  });
  it('a file from before 1.31 keeps its fill on; an empty one stays off', () => {
    const { fillOn: _f, ...old } = M.DEFAULT_DESIGN;
    expect(M.sanitize({ ...old, fillPct: 60 }).fillOn).toBe(true);
    expect(M.sanitize({ ...old, fillPct: 0 }).fillOn).toBe(false);
    expect(M.sanitize({ ...old, fillPct: 60, fillOn: false }).fillOn).toBe(false);
    expect(M.DEFAULT_DESIGN.fillOn).toBe(false);
  });
  it('only sealed and ported boxes take it; another box says so', () => {
    const pr = d15({ type: 'passive', volumeL: 80, tuneHz: 30, fillPct: 50, fillOn: true });
    expect(M.fillOf(pr)).toBe(0);
    expect(M.compute(pr).notes.some((n) => n.startsWith('Poly fill is modelled in sealed and ported boxes only'))).toBe(true);
    expect(M.compute(d15({ type: 'sealed', fillPct: 50, fillOn: true })).notes.some((n) => n.startsWith('Poly fill is modelled'))).toBe(false);
  });
});

describe('the readouts follow the slider', () => {
  it('sealed: fc and Qtc are the filled ones', () => {
    const d = d15({ type: 'sealed', volumeL: 60, fillPct: 100, fillOn: true });
    const c = M.compute(d);
    const dr = M.driverOf(d);
    const s = P.sealedFilled(dr.fs, P.deriveDriver(dr).qts, dr.vasM3, 0.06, 1);
    expect(num(val(c, 'Qtc'))).toBeCloseTo(s.qtc, 3);
    expect(val(c, 'Qtc')).not.toBe(val(M.compute({ ...d, fillOn: false }), 'Qtc'));
    expect(num(val(c, 'Box resonance fc'))).toBeCloseTo(s.fc, 0);
  });
  it('ported: the tuning with the fill and its F3', () => {
    const d = d15({ type: 'ported', volumeL: 100, tuneHz: 40, qL: 7, fillPct: 50, fillOn: true });
    const c = M.compute(d);
    expect(num(val(c, 'Tuning with the fill'))).toBeCloseTo(40 / Math.sqrt(1.1), 0);
    expect(val(c, 'Tuning with the fill')).toContain(`QL ${(1 / (1 / 7 + 0.1)).toFixed(1)}`);
    expect(val(M.compute({ ...d, fillOn: false }), 'Tuning with the fill')).toBeUndefined();
    expect(val(c, 'F3')).not.toBe(val(M.compute({ ...d, fillOn: false }), 'F3'));
    const dr = M.driverOf(d);
    const f3 = P.ventedF3(dr.fs, P.deriveDriver(dr).qts, dr.vasM3 / 0.11, 40 / Math.sqrt(1.1), 1 / (1 / 7 + 0.1));
    const empty = P.ventedF3(dr.fs, P.deriveDriver(dr).qts, dr.vasM3 / 0.1, 40, 1 / (1 / 7 + 0.1));
    expect(Math.abs(f3 - empty)).toBeGreaterThan(1);
    expect(num(val(c, 'F3'))).toBeCloseTo(f3, 0);
  });
  it('ported: the response is the filled box\'s, and more fill moves it further', () => {
    const d = d15({ type: 'ported', volumeL: 100, tuneHz: 40, qL: 7, fillOn: true });
    const at = (pct: number): number => M.evaluateAt({ ...d, fillPct: pct }, 38).responseDb;
    const eq = d15({ type: 'ported', volumeL: 110, tuneHz: 40 / Math.sqrt(1.1), qL: 1 / (1 / 7 + 0.1) });
    expect(at(50)).toBeCloseTo(M.evaluateAt(eq, 38).responseDb, 9);
    expect(Math.abs(at(100) - at(0))).toBeGreaterThan(Math.abs(at(50) - at(0)));
  });
});

describe('every page takes it', () => {
  it('a home speaker slot and a car sub are simulated with their fill', () => {
    const sp = LS.sanitizeLoudspeaker(null);
    const filled = { ...sp, slots: sp.slots.map((s, i) => (i === 0 ? { ...s, design: { ...s.design, type: 'sealed' as const, fillPct: 100, fillOn: true } } : s)) };
    const empty = { ...filled, slots: filled.slots.map((s, i) => (i === 0 ? { ...s, design: { ...s.design, fillOn: false } } : s)) };
    expect(LS.sanitizeLoudspeaker(filled).slots[0]!.design.fillOn).toBe(true);
    const car = C.sanitizeCar({ ...C.DEFAULT_CAR, design: { ...C.DEFAULT_CAR.design, type: 'sealed', fillPct: 100, fillOn: true } });
    expect(car.design.fillOn).toBe(true);
    expect(M.rawEvaluator(car.design)(30).g).not.toEqual(M.rawEvaluator({ ...car.design, fillOn: false })(30).g);
    expect(M.rawEvaluator(filled.slots[0]!.design)(60).g).not.toEqual(M.rawEvaluator(empty.slots[0]!.design)(60).g);
  });
});
