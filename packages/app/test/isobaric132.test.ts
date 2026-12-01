// 1.32: an isobaric switch on any direct-radiator box: the pair is one compound driver; the build counts two drivers per pair.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as L from '../src/buildlist';
import * as C from '../src/carsub';
import * as D from '../src/layout3d';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';
import { designMount } from '../src/mount';
import * as S from '../src/system';

const T = 0.018;
const d15 = (more: Partial<M.Design>): M.Design => M.sanitize({ ...M.DEFAULT_DESIGN, voiceCoilLe: false, portModes: false, driverClass: 2, portAuto: false, ...more });
const iso = (mount: M.IsoMount = 'clamshell', series = false): M.IsoDesign => ({ on: true, mount, series });
const pa = (design: M.Design): S.Project => S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design, count: 2, perBox: 1 }] });
const val = (c: M.Computed, label: string): string | undefined => c.readouts.find((r) => r.label.startsWith(label))?.value;

describe('the compound driver', () => {
  const one = M.driverOf(d15({ type: 'sealed' }));
  it('off is one driver; on halves Vas, doubles power, and wires the coils as chosen', () => {
    expect(M.driverOf(d15({ type: 'sealed', iso: { ...iso(), on: false } }))).toEqual(one);
    const par = M.driverOf(d15({ type: 'sealed', iso: iso('clamshell', false) }));
    const ser = M.driverOf(d15({ type: 'sealed', iso: iso('clamshell', true) }));
    expect(par.vasM3).toBeCloseTo(one.vasM3 / 2, 15);
    expect(par.pe).toBe(one.pe * 2);
    expect(par.re).toBeCloseTo(one.re / 2, 15);
    expect(ser.re).toBeCloseTo(one.re * 2, 15);
    expect([par.fs, par.qes, par.qms, par.sd, par.xmax]).toEqual([one.fs, one.qes, one.qms, one.sd, one.xmax]);
  });
  it('a horn, line or TQWT keeps one driver and says so', () => {
    for (const type of ['horn', 'tline', 'tqwt'] as const) {
      const d = d15({ type, iso: iso() });
      expect(M.isIso(d)).toBe(false);
      expect(M.driverOf(d)).toEqual(M.singleDriverOf(d));
    }
    expect(M.compute(d15({ type: 'tline', iso: iso() })).notes.some((n) => n.startsWith('Isobaric pairs are for'))).toBe(true);
  });
  it('old files and junk sanitize to off', () => {
    const { iso: _i, ...old } = M.DEFAULT_DESIGN;
    expect(M.sanitize(old).iso).toEqual(M.DEFAULT_ISO);
    expect(M.sanitizeIso({ on: 'yes', mount: 'x', series: 1 })).toEqual(M.DEFAULT_ISO);
    expect(M.sanitizeIso({ on: true, mount: 'tunnel', series: true })).toEqual({ on: true, mount: 'tunnel', series: true });
  });
});

describe('the response', () => {
  it('the pair in half the box plays as one driver in the whole box', () => {
    const single = d15({ type: 'sealed', volumeL: 120 });
    const pair = d15({ type: 'sealed', volumeL: 60, iso: iso() });
    for (const f of [20, 40, 80, 200]) expect(M.evaluateAt(pair, f).responseDb).toBeCloseTo(M.evaluateAt(single, f).responseDb, 9);
    const p2 = d15({ type: 'ported', volumeL: 75, tuneHz: 35, iso: iso() });
    const s2 = d15({ type: 'ported', volumeL: 150, tuneHz: 35 });
    for (const f of [25, 35, 60]) expect(M.evaluateAt(p2, f).responseDb).toBeCloseTo(M.evaluateAt(s2, f).responseDb, 9);
  });
  it('the readout names the pair, and the notes the polarity', () => {
    const c = M.compute(d15({ type: 'sealed', volumeL: 60, iso: iso('tunnel', true) }));
    const one = M.singleDriverOf(d15({}));
    expect(val(c, 'Isobaric pair')).toContain(`(coils in series)`);
    expect(val(c, 'Isobaric pair')).toContain(`${Math.round(one.pe * 2)} W`);
    expect(c.notes.some((n) => n.includes('same polarity'))).toBe(true);
    expect(M.compute(d15({ type: 'sealed', iso: iso('clamshell') })).notes.some((n) => n.includes('reverse polarity'))).toBe(true);
    expect(M.compute(d15({ type: 'sealed', iso: iso('magnets') })).notes.some((n) => n.includes('reverse polarity'))).toBe(true);
  });
  it('a series pair is 6 dB down on one driver at the same voltage, a parallel pair level', () => {
    const one = M.singleDriverOf(d15({}));
    const ref = P.splDb(P.referencePressure(one, 2.83));
    expect(P.splDb(P.referencePressure(M.driverOf(d15({ iso: iso('clamshell', true) })), 2.83))).toBeCloseTo(ref - 20 * Math.log10(2), 9);
    expect(P.splDb(P.referencePressure(M.driverOf(d15({ iso: iso('clamshell', false) })), 2.83))).toBeCloseTo(ref, 9);
  });
});

describe('the build', () => {
  const sealed = (mount: M.IsoMount) => L.computeBuild(pa(d15({ type: 'sealed', volumeL: 60, iso: iso(mount) }))).bands[0]!;
  const plain = L.computeBuild(pa(d15({ type: 'sealed', volumeL: 60 }))).bands[0]!;
  const gross = (bb: L.BandBuild): number => bb.cabinets[0]!.geometry.wI * bb.cabinets[0]!.geometry.hI * bb.cabinets[0]!.geometry.dI;

  it('two drivers are bought for each pair', () => {
    expect(sealed('clamshell').drivers[0]!.qty).toBe(2 * plain.drivers[0]!.qty);
  });
  it("clamshell and magnet to magnet take a second driver's air; the tunnel takes its whole outside", () => {
    const dr = M.singleDriverOf(d15({}));
    expect(gross(sealed('clamshell')) - gross(plain)).toBeCloseTo(P.driverDisplacementMount(dr.sd, false), 4);
    expect(gross(sealed('magnets')) - gross(plain)).toBeCloseTo(P.driverDisplacementMount(dr.sd, false), 4);
    const m = designMount(d15({ type: 'sealed' }));
    expect(gross(sealed('tunnel')) - gross(plain)).toBeCloseTo((m.outsideM + 2 * T) ** 2 * (m.depthM + L.ISO_TUNNEL_GAP + T), 4);
  });
  it('a tunnel is cut: four sides and a back board with the driver hole', () => {
    const parts = sealed('tunnel').parts!;
    const m = designMount(d15({ type: 'sealed' }));
    const len = m.depthM + L.ISO_TUNNEL_GAP;
    expect(parts.find((x) => x.part === 'Isobaric tunnel: top and bottom')).toMatchObject({ l: len, w: m.outsideM + 2 * T, qty: 2 });
    expect(parts.find((x) => x.part === 'Isobaric tunnel: sides')).toMatchObject({ l: len, w: m.outsideM, qty: 2 });
    expect(parts.find((x) => x.part === 'Isobaric tunnel: back board')).toMatchObject({ l: m.outsideM + 2 * T, w: m.outsideM + 2 * T, qty: 1 });
    expect(sealed('clamshell').parts ?? []).toEqual([]);
  });
  it('a car sub counts its pairs too', () => {
    const car = C.sanitizeCar({ ...C.DEFAULT_CAR, count: 2, design: { ...C.DEFAULT_CAR.design, type: 'sealed', iso: iso('tunnel') } });
    const cb = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car })).bands[0]!;
    expect(cb.drivers[0]!.qty).toBe(4);
    expect(cb.parts!.find((x) => x.part === 'Isobaric tunnel: back board')!.qty).toBe(2);
  });
});

describe('the 3D view draws the second driver', () => {
  const lay = (design: M.Design) => {
    const p = pa(design);
    const v = L.computeBuild(p);
    return D.layout3d(v, p, D.views3d(v).find((x) => x.band === 0 && x.cab === 0));
  };
  const base = lay(d15({ type: 'sealed', volumeL: 60 }));
  it('one twin per driver, placed as mounted', () => {
    const m = designMount(d15({ type: 'sealed' }));
    const d0 = base.drivers[0]!;
    const along = (dr: D.Driver3): number => (dr.flange[2] - d0.flange[2]) / d0.dir[2];
    for (const [mount, s, sameWay] of [['clamshell', 0, false], ['magnets', 2 * m.depthM, false], ['tunnel', T + m.depthM + L.ISO_TUNNEL_GAP, true]] as const) {
      const l = lay(d15({ type: 'sealed', volumeL: 60, iso: iso(mount) }));
      expect(l.drivers).toHaveLength(2 * base.drivers.length);
      const twin = l.drivers[base.drivers.length]!;
      expect(along(twin)).toBeCloseTo(s, 12);
      expect(twin.dir[2]).toBeCloseTo(sameWay ? d0.dir[2] : -d0.dir[2], 12);
    }
  });
  it('the tunnel is drawn round the pair; a box too shallow for it warns, a deep one fits', () => {
    const shallow = lay(d15({ type: 'sealed', volumeL: 60, iso: iso('tunnel') }));
    expect(shallow.boxes.filter((b) => b.kind === 'divider')).toHaveLength(5 + base.boxes.filter((b) => b.kind === 'divider').length);
    expect(D.clearances(shallow).map((c) => [c.driver, c.what])).toEqual([[1, 'wall']]);
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: d15({ type: 'sealed', volumeL: 200, iso: iso('tunnel') }), count: 2, perBox: 1, build: { rw: 1, rh: 1, rd: 1.6 } }] });
    const v = L.computeBuild(p);
    expect(v.bands[0]!.cabinets[0]!.geometry.dI).toBeGreaterThan(0.45);
    expect(D.clearances(D.layout3d(v, p, D.views3d(v).find((x) => x.band === 0 && x.cab === 0)))).toEqual([]);
  });
});

describe('a home speaker draws its pairs (1.33.1)', () => {
  const speaker = (mount: M.IsoMount, arrangement = 'wtw') => {
    const sp0 = LS.sanitizeLoudspeaker({ arrangement });
    const sp = LS.sanitizeLoudspeaker({ ...sp0, baffleWidthCm: 40, baffleHeightCm: 110, slots: sp0.slots.map((x, k) => (k === 0 ? { ...x, design: { ...x.design, type: 'sealed', iso: iso(mount) } } : x)) });
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
    return D.layout3d(L.computeBuild(p), p);
  };
  const plain = (() => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: LS.sanitizeLoudspeaker({ arrangement: 'wtw', baffleWidthCm: 40, baffleHeightCm: 110 }) });
    return D.layout3d(L.computeBuild(p), p);
  })();
  it('each woofer of the slot gets its twin, the tweeter none', () => {
    const l = speaker('clamshell');
    const n = plain.drivers.length;
    expect(l.drivers).toHaveLength(n + 2);
    // the twins sit on the woofers' flanges facing back the other way; the tweeter (the middle of WTW) has no twin
    const woofers = plain.drivers.filter((_, i) => i !== 1);
    l.drivers.slice(n).forEach((tw, k) => {
      expect(tw.flange).toEqual(woofers[k]!.flange);
      expect(tw.dir[2]).toBeCloseTo(-woofers[k]!.dir[2], 12);
    });
  });
  it('a tunnel pair is drawn in its tunnel, magnet to magnet behind the motor', () => {
    expect(speaker('tunnel').drivers).toHaveLength(plain.drivers.length + 2);
    expect(speaker('tunnel').boxes.filter((b) => b.kind === 'divider').length - plain.boxes.filter((b) => b.kind === 'divider').length).toBe(10);
    const m = speaker('magnets');
    const tw = m.drivers[plain.drivers.length]!;
    const w0 = plain.drivers[0]!;
    expect((tw.flange[2] - w0.flange[2]) / w0.dir[2]).toBeCloseTo(2 * w0.mount!.depthM, 12);
  });
  it('the other slot keeps one driver: a 2-way with Isobaric only on the tweeter slot draws one twin', () => {
    const sp0 = LS.sanitizeLoudspeaker({ arrangement: 'two-way' });
    const sp = LS.sanitizeLoudspeaker({ ...sp0, slots: sp0.slots.map((x, k) => (k === 1 ? { ...x, design: { ...x.design, iso: iso('clamshell') } } : x)) });
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
    const l = D.layout3d(L.computeBuild(p), p);
    const base = D.layout3d(L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp0 })), S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp0 }));
    expect(l.drivers).toHaveLength(base.drivers.length + 1);
    // two-way layout is [1, 0]: the tweeter slot is the top driver, so its twin shares the first driver's flange
    expect(l.drivers[base.drivers.length]!.flange).toEqual(base.drivers[0]!.flange);
  });
});

