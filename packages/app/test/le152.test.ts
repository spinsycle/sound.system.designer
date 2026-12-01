import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as C from '../src/carfront';
import * as M from '../src/model';
import * as S from '../src/system';

const ported = (more: Partial<M.Design> = {}): M.Design => M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 3, type: 'ported', volumeL: 150, tuneHz: 35, portDiameterCm: 15, portAuto: false, ...more });
const at = (c: M.Computed, f: number): number => c.curves.responseDb[c.freqs.findIndex((x) => x >= f)]!;
const resp = (d: M.Design, f: number): number => P.dB(P.abs(M.rawEvaluator(d)(f).g));

describe('1.52 the two models: defaults and saved designs', () => {
  it('a new design has both on; one saved before 1.52 has neither; the switches are kept', () => {
    expect([M.DEFAULT_DESIGN.voiceCoilLe, M.DEFAULT_DESIGN.portModes]).toEqual([true, true]);
    expect(M.sanitize(null)).toMatchObject({ voiceCoilLe: true, portModes: true });
    const { voiceCoilLe: _a, portModes: _b, ...old } = M.DEFAULT_DESIGN;
    expect(M.sanitize(old)).toMatchObject({ voiceCoilLe: false, portModes: false });
    expect(M.sanitize({ ...old, voiceCoilLe: true })).toMatchObject({ voiceCoilLe: true, portModes: false });
    expect(M.sanitize({ ...old, portModes: true })).toMatchObject({ voiceCoilLe: false, portModes: true });
    expect(M.sanitize({ ...M.DEFAULT_DESIGN, voiceCoilLe: false })).toMatchObject({ voiceCoilLe: false, portModes: true });
  });
  it('with both off a box is the lumped, resistive-coil model of 1.51 exactly', () => {
    for (const type of ['sealed', 'ported'] as const) {
      const d = ported({ type, voiceCoilLe: false, portModes: false });
      const driver = M.driverOf(d);
      const box: P.BoxParams = { driver, type, volumeL: d.volumeL, tuneHz: d.tuneHz, frontVolumeL: d.frontVolumeL, hornThroatCm2: 600, hornMouthCm2: 4000, hornLengthM: 1, ...(d.qL > 0 ? { qL: d.qL } : {}) };
      for (const f of [20, 60, 400, 3000]) expect(M.rawEvaluator(d)(f).g).toEqual(P.boxResponse(box, f));
    }
  });
});

describe('1.52 voice-coil inductance', () => {
  const on = ported({ type: 'sealed', voiceCoilLe: true, portModes: false });
  const off = { ...on, voiceCoilLe: false };
  it('barely touches the deep bass, rolls the top off, and more for a bigger cone', () => {
    expect(Math.abs(resp(on, 10) - resp(off, 10))).toBeLessThan(0.3);
    expect(Math.abs(resp(on, 30) - resp(off, 30))).toBeLessThan(0.7);
    expect(resp(on, 3000) - resp(off, 3000)).toBeLessThan(-15);
    const small = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 1, type: 'sealed', volumeL: 5 });
    const smallOff = { ...small, voiceCoilLe: false };
    expect(resp(small, 3000) - resp(smallOff, 3000)).toBeGreaterThan(resp(on, 3000) - resp(off, 3000));
  });
  it('an estimated inductance is used when the driver has none', () => {
    const driver = M.driverOf(on);
    expect(driver.le).toBeUndefined();
    const z = M.rawEvaluator(on)(5000).z;
    const z0 = M.rawEvaluator(off)(5000).z;
    expect(z.im - z0.im).toBeCloseTo(2 * Math.PI * 5000 * P.estimateLeH(driver), 6);
  });
  it('the displacement and the impedance take it too: less excursion up high, a rising impedance', () => {
    const a = M.rawEvaluator(on)(2000);
    const b = M.rawEvaluator(off)(2000);
    expect(P.abs(a.x)).toBeLessThan(P.abs(b.x));
    expect(a.z.im).toBeGreaterThan(b.z.im);
  });
  it('is also in the plotted response, every box type that returns a displacement', () => {
    for (const type of ['sealed', 'ported', 'bandpass', 'passive', 'bandpass6', 'bandpass8', 'tline'] as const) {
      const d = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 3, type, portAuto: false, plotRange: 'high' });
      const a = M.compute(d);
      const b = M.compute({ ...d, voiceCoilLe: false });
      expect(at(a, 5000), type).toBeLessThan(at(b, 5000) - 3);
    }
  });
  it('a coaxial front keeps its tweeter-carried top (no inductance); a component woofer has it', () => {
    expect(C.wooferDesign({ ...C.DEFAULT_FRONT, type: 'coaxial' }).voiceCoilLe).toBe(false);
    expect(C.wooferDesign({ ...C.DEFAULT_FRONT, type: 'component' }).voiceCoilLe).toBe(true);
  });
});

describe('1.52 port as a tube', () => {
  it('in the bass it is the lumped box, with and without the leak and the fill', () => {
    for (const more of [{ qL: 0 }, { qL: 7 }, { qL: 3 }, { fillOn: true, fillPct: 60, qL: 7 }] as Partial<M.Design>[]) {
      const tube = ported({ voiceCoilLe: false, portModes: true, ...more });
      const lump = { ...tube, portModes: false };
      for (const f of [20, 30, 45, 70]) expect(Math.abs(resp(tube, f) - resp(lump, f)), `${JSON.stringify(more)} ${f}`).toBeLessThan(0.3);
    }
  });
  it("a long port departs from the lumped response near the tube's resonance", () => {
    const tube = ported({ voiceCoilLe: false, portModes: true, volumeL: 150, tuneHz: 25, portDiameterCm: 15 });
    const lump = { ...tube, portModes: false };
    const f1 = M.portModeOf(tube)!;
    expect(f1).toBeGreaterThan(200);
    expect(f1).toBeLessThan(400);
    const worst = Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(resp(tube, f1 * (0.85 + i * 0.01)) - resp(lump, f1 * (0.85 + i * 0.01)))));
    expect(worst).toBeGreaterThan(0.5);
  });
  it('a port that does not fit stays the lumped box', () => {
    expect(M.portModeOf(ported({ volumeL: 20, tuneHz: 20, portDiameterCm: 4 }))).not.toBeNull();
    const bad = ported({ voiceCoilLe: false, portModes: true, volumeL: 500, tuneHz: 80, portDiameterCm: 20 });
    expect(M.portModeOf(bad)).toBeNull();
    expect(resp(bad, 100)).toBeCloseTo(resp({ ...bad, portModes: false }, 100), 12);
  });
  it('the default PA box is not warned (its tube sits above a subwoofer range)', () => {
    expect(M.compute(M.sanitize(null)).warnings.some((w) => w.includes("port's own resonance"))).toBe(false);
  });
  it('the tube resonance is read out and plotted for a ported box; the warning follows the box page limit', () => {
    const long = ported({ volumeL: 150, tuneHz: 18, portDiameterCm: 15 });
    expect(M.portModeOf(long)!).toBeLessThan(M.LONE_BOX_TOP_HZ);
    const c = M.compute(long);
    expect(c.extras.some((e) => e.label.startsWith('Port resonance'))).toBe(true);
    expect(c.markers.some((m) => m.label === 'pipe')).toBe(true);
    expect(c.warnings.some((w) => w.includes("port's own resonance") && w.includes('rings'))).toBe(true);
    const short = ported({ volumeL: 80, tuneHz: 45, portDiameterCm: 6 });
    expect(M.portModeOf(short)!).toBeGreaterThan(M.LONE_BOX_TOP_HZ);
    expect(M.compute(short).warnings.some((w) => w.includes("port's own resonance"))).toBe(false);
  });
  it('the warning is on whether or not the response models the tube', () => {
    const off = ported({ volumeL: 150, tuneHz: 18, portDiameterCm: 15, portModes: false });
    expect(M.compute(off).warnings.some((w) => w.includes("port's own resonance"))).toBe(true);
  });
  it('in a system the warning names the band whose range holds the resonance', () => {
    const p = S.applyTemplate(S.DEFAULT_PROJECT, 1);
    const sub = ported({ volumeL: 150, tuneHz: 25, portDiameterCm: 15 });
    const q = S.sanitizeProject({ ...p, xover: [800], bands: p.bands.map((b, k) => (k === 0 ? { ...b, design: sub } : b)) });
    expect(S.computeSystem(q).warnings.some((w) => w.startsWith('Low:') && w.includes("port's own resonance") && w.includes('inside this band'))).toBe(true);
    const r = S.sanitizeProject({ ...q, xover: [100] });
    expect(S.computeSystem(r).warnings.some((w) => w.includes("port's own resonance"))).toBe(false);
  });
});

describe('1.52 starting points', () => {
  it('every one is made with both models on and builds with no crossover cancellation or ringing port', () => {
    for (const [t, tpl] of S.TEMPLATES.entries()) {
      const p = S.applyTemplate(S.DEFAULT_PROJECT, t);
      for (const b of p.bands.slice(0, p.nBands)) expect([b.design.voiceCoilLe, b.design.portModes], tpl.label).toEqual([true, true]);
    }
    // no starting point cancels at a crossover or has a port tube ringing inside its band
    for (const [t, tpl] of S.TEMPLATES.entries()) {
      const w = S.computeSystem(S.applyTemplate(S.DEFAULT_PROJECT, t)).warnings.filter((x) => x.includes('cancel') || x.includes("port's own resonance"));
      expect(w, tpl.label).toEqual([]);
    }
  });
});
