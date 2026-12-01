import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
import type { Curve } from '../src/curves';
import { importFromDesign } from '../src/crossoverimport';
import { buildEntry, parseEntry, sanitizeSnapshot, snapshotOf } from '../src/drivers/entry';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';
import * as S from '../src/system';

const SPEC = P.ALL_DRIVER_CLASSES[2]!;
const input = { name: 'Test driver', fs: SPEC.fs, re: SPEC.re, qes: SPEC.qes, qms: SPEC.qms, vasM3: SPEC.vasM3, sd: SPEC.sd, xmax: SPEC.xmax, pe: SPEC.pe };
const freqs = P.logGrid(20, 20000, 120);
const curveOf = (name: string, db: (f: number) => number): Curve => ({ name, freqHz: freqs, mag: freqs.map(db), phaseDeg: null });

const inputOf = (d: P.DriverSpec): typeof input => ({ name: d.name, fs: d.fs, re: d.re, qes: d.qes, qms: d.qms, vasM3: d.vasM3, sd: d.sd, xmax: d.xmax, pe: d.pe });
const entryWith = (frd?: Curve, zma?: Curve, frdOnBaffle?: boolean, driver = input) => {
  const r = buildEntry({ ...driver, ...(frd ? { frd } : {}), ...(zma ? { zma } : {}), ...(frdOnBaffle === false ? { frdOnBaffle } : {}) }, 'm1', '2026-12-01');
  if (!r.ok) throw new Error(r.errors.join());
  return r.entry;
};
const designOf = (frd: Curve | undefined, more: Partial<M.Design> = {}, frdOnBaffle?: boolean, zma?: Curve, driver = input): M.Design => {
  const snap = snapshotOf(entryWith(frd, zma, frdOnBaffle, driver))!;
  return M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: snap, type: 'sealed', volumeL: 30, voiceCoilLe: false, portModes: false, ...more });
};
/** The simulated level of a design, dB SPL at 2.83 V and 1 m, with any measurement switched off. */
const simSpl = (d: M.Design, f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...d, useMeasured: false })(f).g) * P.referencePressure(M.driverOf(d), M.REF_VOLTS));
const spl = (d: M.Design, f: number): number => P.splDb(P.abs(M.rawEvaluator(d)(f).g) * P.referencePressure(M.driverOf(d), M.REF_VOLTS));

describe('1.53 measured curves on a driver', () => {
  const frd = curveOf('r.frd', (f) => 90 - 10 * Math.log10(1 + (80 / f) ** 4));
  const zma = { name: 'z.zma', freqHz: freqs, mag: freqs.map((f) => 6 + 4 / (1 + ((f - 60) / 15) ** 2)), phaseDeg: null };
  it('an entry keeps valid curves and their baffle flag, drops bad ones, and round-trips as stored JSON', () => {
    const e = entryWith(frd, zma, false);
    expect([e.frd?.name, e.zma?.name, e.frdOnBaffle]).toEqual(['r.frd', 'z.zma', false]);
    expect(entryWith(frd).frdOnBaffle).toBeUndefined();
    expect(entryWith(undefined, undefined, false).frdOnBaffle).toBeUndefined();
    const bad = buildEntry({ ...input, frd: { name: 'x', freqHz: [1, 2], mag: [1, 2], phaseDeg: null } }, 'b', '2026-12-01');
    expect(bad.ok && bad.entry.frd).toBeUndefined();
    const back = parseEntry(JSON.parse(JSON.stringify(e)), '2026-12-01');
    expect(back.ok && back.entry.frd).toEqual(e.frd);
    expect(back.ok && back.entry.zma).toEqual(e.zma);
    expect(back.ok && back.entry.frdOnBaffle).toBe(false);
  });
  it('the snapshot a design keeps carries them; one with a broken curve keeps the driver without it', () => {
    const snap = snapshotOf(entryWith(frd, zma, false))!;
    expect([snap.frd?.name, snap.zma?.name, snap.frdOnBaffle]).toEqual(['r.frd', 'z.zma', false]);
    const again = sanitizeSnapshot(JSON.parse(JSON.stringify(snap)))!;
    expect(again.frd).toEqual(snap.frd);
    const broken = sanitizeSnapshot({ ...JSON.parse(JSON.stringify(snap)), frd: { name: 'x', freqHz: [3, 2, 1, 0.5, 0.1], mag: [1, 2, 3, 4, 5] } })!;
    expect(broken.frd).toBeUndefined();
    expect(broken.zma).toEqual(snap.zma);
    expect(broken.fs).toBe(snap.fs);
  });
  it('measuredOf is null without a curve, when switched off, and for a horn or an isobaric pair; spliceHz is kept only when changed', () => {
    expect(M.measuredOf(designOf(undefined))).toBeNull();
    const d = designOf(frd);
    expect(M.measuredOf(d)).toMatchObject({ spliceHz: 300, onBaffle: true });
    expect(M.measuredOf({ ...d, useMeasured: false })).toBeNull();
    expect(M.measuredOf({ ...d, type: 'horn' })).toBeNull();
    expect(M.measuredOf({ ...d, iso: { ...d.iso, on: true } as M.Design['iso'] })).toBeNull();
    expect(M.measuredOf(designOf(frd, {}, false))?.onBaffle).toBe(false);
    expect('spliceHz' in M.sanitize({ ...d, spliceHz: 300 })).toBe(false);
    expect(M.sanitize({ ...d, spliceHz: 500 }).spliceHz).toBe(500);
    expect(M.sanitize({ ...d, spliceHz: 99999 }).spliceHz).toBe(M.SPLICE_RANGE.max);
    expect(M.sanitize({ ...d, useMeasured: false }).useMeasured).toBe(false);
    expect('useMeasured' in M.sanitize({ ...d, useMeasured: true })).toBe(false);
  });
});

describe('1.53 the splice in a design', () => {
  const base = designOf(undefined);
  const simCurve = (offset: number, ripple = 0): Curve => curveOf('m.frd', (f) => simSpl(base, f) + offset + ripple * Math.sin(Math.log2(f / 700) * 2 * Math.PI));
  it('a measurement of the simulation with any level offset changes nothing, so an uncalibrated file cannot move the level', () => {
    for (const off of [0, 7, -35, 60]) {
      const d = designOf(simCurve(off));
      for (const f of [25, 80, 300, 2000, 9000]) expect(spl(d, f)).toBeCloseTo(simSpl(d, f), 3); // the file is a 120-point curve, interpolated in between
    }
  });
  it('above the splice the response takes the measurement shape; below it is the simulation', () => {
    const d = designOf(simCurve(0, 3));
    const lo = [30, 60, 120, 200].map((f) => spl(d, f) - simSpl(d, f));
    expect(Math.max(...lo.map(Math.abs))).toBeLessThan(0.01);
    const above = [800, 1500, 4000, 9000].map((f) => spl(d, f) - simSpl(d, f));
    expect(Math.max(...above.map(Math.abs))).toBeGreaterThan(1);
    // the shape: the measured ripple minus the mean offset where they join
    const sp = M.spliceOf({ ...d }, M.rawEvaluator({ ...d, useMeasured: false }))!;
    for (const f of [800, 4000]) expect(spl(d, f)).toBeCloseTo(simSpl(d, f) + sp.correctionDb(f), 6);
  });
  it('a shelf above the splice shows in the response and the readings; switching it off is the simulation again', () => {
    const shelf = curveOf('s.frd', (f) => simSpl(base, f) + 6 * P.spliceWeight(f, 1500));
    const d = designOf(shelf, { plotRange: 'high' });
    const on = M.compute(d);
    const off = M.compute({ ...d, useMeasured: false });
    const at = (c: M.Computed, f: number): number => c.curves.responseDb[c.freqs.findIndex((x) => x >= f)]!;
    expect(at(on, 6000) - at(off, 6000)).toBeGreaterThan(4);
    expect(Math.abs(at(on, 60) - at(off, 60))).toBeLessThan(0.05);
    expect(on.markers.some((m) => m.label === 'splice' && m.f === 300)).toBe(true);
    expect(on.notes.some((n) => n.includes('your measurement') && n.includes('shel') === false && n.includes('300 Hz'))).toBe(true);
    expect(off.markers.some((m) => m.label === 'splice')).toBe(false);
    expect(off.notes.some((n) => n.includes('your measurement'))).toBe(false);
    expect(M.compute({ ...d, spliceHz: 1000 }).markers.some((m) => m.label === 'splice' && m.f === 1000)).toBe(true);
  });
  it('the displacement and the impedance stay the simulation', () => {
    const d = designOf(simCurve(0, 4));
    const a = M.rawEvaluator(d)(3000);
    const b = M.rawEvaluator({ ...d, useMeasured: false })(3000);
    expect(a.x).toEqual(b.x);
    expect(a.z).toEqual(b.z);
  });
  it('works with the voice-coil inductance on, and for a ported box', () => {
    for (const more of [{ voiceCoilLe: true }, { type: 'ported' as const, portAuto: false, tuneHz: 40, volumeL: 60 }]) {
      const b2 = designOf(undefined, more);
      const sim2 = (f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...b2 })(f).g) * P.referencePressure(M.driverOf(b2), M.REF_VOLTS));
      const d = designOf(curveOf('x.frd', (f) => sim2(f) - 5), more);
      for (const f of [30, 500, 6000]) expect(spl(d, f)).toBeCloseTo(sim2(f), 2);
    }
  });
  it('a splice that the file does not reach is held at the file edge rather than failing', () => {
    const narrow: Curve = { name: 'n.frd', freqHz: P.logGrid(2000, 15000, 40), mag: P.logGrid(2000, 15000, 40).map((f) => simSpl(base, f) + 3), phaseDeg: null };
    const d = designOf(narrow);
    for (const f of [20, 300, 5000, 20000]) expect(Number.isFinite(spl(d, f))).toBe(true);
  });
  it('splicedCurve is the response as a stored curve with a phase, or null', () => {
    expect(M.splicedCurve(designOf(undefined))).toBeNull();
    const d = designOf(simCurve(0, 3));
    const c = M.splicedCurve(d)!;
    expect(c.freqHz.length).toBe(200);
    expect(c.phaseDeg!.length).toBe(200);
    expect(c.name).toContain('spliced');
    const k = c.freqHz.findIndex((f) => f >= 1000);
    expect(c.mag[k]).toBeCloseTo(spl(d, c.freqHz[k]!), 9);
  });
});

describe('1.53 the baffle in a speaker and in a PA band', () => {
  const spProject = (sp: LS.Loudspeaker): S.Project => S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
  const withSlotDriver = (sp: LS.Loudspeaker, k: number, d: M.Design): LS.Loudspeaker => LS.sanitizeLoudspeaker({ ...sp, slots: sp.slots.map((s, i) => (i === k ? { ...s, design: { ...d, volumeL: s.design.volumeL } } : s)) });
  it('a slot measured on the baffle takes none of the model’s diffraction above the splice; one that was not does', () => {
    const base = LS.applySpeakerTemplate(LS.defaultSpeaker(), 1);
    const woofer = base.slots[0]!.design;
    const sim = (f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...woofer, voiceCoilLe: false })(f).g) * P.referencePressure(M.driverOf(woofer), M.REF_VOLTS));
    const frd = curveOf('w.frd', (f) => sim(f) + 2);
    const mk = (onBaffle: boolean): LS.Loudspeaker => withSlotDriver(base, 0, designOf(frd, { type: woofer.type, volumeL: woofer.volumeL, tuneHz: woofer.tuneHz, portAuto: false, voiceCoilLe: false, portModes: false }, onBaffle ? undefined : false, undefined, inputOf(M.driverOf(woofer))));
    const level = (sp: LS.Loudspeaker, geoOf: LS.Loudspeaker, f: number): number => {
      const geo = L.speakerBaffle(spProject(geoOf));
      const v = LS.computeLoudspeaker(sp, geo);
      return v.slots[0]!.levelDb[v.freqs.findIndex((x) => x >= f)]!;
    };
    const on = mk(true);
    const off = mk(false);
    const wall = LS.withBaffleModel(on, 'off');
    let worstOn = 0;
    let worstOff = 0;
    for (const f of [1500, 2500, 4000, 7000]) {
      worstOn = Math.max(worstOn, Math.abs(level(on, on, f) - level(wall, on, f)));
      worstOff = Math.max(worstOff, Math.abs(level(off, off, f) - level(LS.withBaffleModel(off, 'off'), off, f)));
    }
    expect(worstOn).toBeLessThan(0.01);
    expect(worstOff).toBeGreaterThan(0.5);
  });
  it('the same for a PA band that is free-standing', () => {
    const p0 = S.applyTemplate(S.DEFAULT_PROJECT, 1);
    const top = p0.nBands - 1;
    const b = p0.bands[top]!.design;
    const sim = (f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...b, voiceCoilLe: false })(f).g) * P.referencePressure(M.driverOf(b), M.REF_VOLTS));
    const frd = curveOf('t.frd', sim);
    const mk = (onBaffle: boolean): S.Project =>
      S.sanitizeProject({
        ...p0,
        bands: p0.bands.map((x, k) => (k === top ? { ...x, design: designOf(frd, { type: b.type, volumeL: b.volumeL, tuneHz: b.tuneHz, portAuto: false }, onBaffle ? undefined : false, undefined, inputOf(M.driverOf(b))), build: { ...x.build, baffle: 'diffraction' as const } } : x)),
      });
    const flat = (p: S.Project): number[] => {
      const geos = L.bandBaffles(p);
      const v = S.computeSystem(p, geos);
      return [1500, 3000, 6000].map((f) => v.bands[top]!.levelDb[v.freqs.findIndex((x) => x >= f)]!);
    };
    const bare = (p: S.Project): number[] => {
      const q = S.sanitizeProject({ ...p, bands: p.bands.map((x, k) => (k === top ? { ...x, build: { ...x.build, baffle: undefined } } : x)) });
      const v = S.computeSystem(q);
      return [1500, 3000, 6000].map((f) => v.bands[top]!.levelDb[v.freqs.findIndex((x) => x >= f)]!);
    };
    const on = mk(true);
    const off = mk(false);
    flat(on).forEach((x, i) => expect(x).toBeCloseTo(bare(on)[i]!, 6));
    expect(Math.max(...flat(off).map((x, i) => Math.abs(x - bare(off)[i]!)))).toBeGreaterThan(0.3);
  });
  it('directivity says the on-axis response is measured and off axis simulated', async () => {
    const { speakerDirectivity } = await import('../src/directivity');
    const base = LS.applySpeakerTemplate(LS.defaultSpeaker(), 1);
    const woofer = base.slots[0]!.design;
    const frd = curveOf('w.frd', (f) => P.splDb(P.abs(M.rawEvaluator(woofer)(f).g) * P.referencePressure(M.driverOf(woofer), M.REF_VOLTS)));
    const sp = withSlotDriver(base, 0, designOf(frd, { type: woofer.type, volumeL: woofer.volumeL, voiceCoilLe: false, portModes: false }, undefined, undefined, inputOf(M.driverOf(woofer))));
    const geo = L.speakerBaffle(spProject(sp))!;
    const d = speakerDirectivity(sp, geo, P.logGrid(100, 10000, 12));
    expect(d.notes.some((n) => n.includes('your measurement above its splice'))).toBe(true);
    expect(speakerDirectivity(base, L.speakerBaffle(spProject(base))!, P.logGrid(100, 10000, 12)).notes.some((n) => n.includes('your measurement'))).toBe(false);
  });
});

describe('1.53 the Crossover page gets the measured data', () => {
  it('a speaker slot with a measurement hands over its spliced response and its impedance; one without hands neither', () => {
    const base = LS.applySpeakerTemplate(LS.defaultSpeaker(), 1);
    const woofer = base.slots[0]!.design;
    const frd = curveOf('w.frd', (f) => P.splDb(P.abs(M.rawEvaluator(woofer)(f).g) * P.referencePressure(M.driverOf(woofer), M.REF_VOLTS)) + 1);
    const zma = { name: 'w.zma', freqHz: freqs, mag: freqs.map(() => 5.5), phaseDeg: null };
    const d = designOf(frd, { type: woofer.type, volumeL: woofer.volumeL }, undefined, zma, inputOf(M.driverOf(woofer)));
    const sp = LS.sanitizeLoudspeaker({ ...base, slots: base.slots.map((s, i) => (i === 0 ? { ...s, design: d } : s)) });
    const imp = importFromDesign(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp }), 'speaker');
    if (!imp.ok) throw new Error(imp.reason);
    expect(imp.drivers[0]!.frd?.freqHz.length).toBe(200);
    expect(imp.drivers[0]!.frd?.phaseDeg?.length).toBe(200);
    expect(imp.drivers[0]!.zma?.name).toBe('w.zma');
    expect(imp.drivers[1]!.frd).toBeNull();
    expect(imp.drivers[1]!.zma).toBeNull();
    const off = LS.sanitizeLoudspeaker({ ...sp, slots: sp.slots.map((s, i) => (i === 0 ? { ...s, design: { ...s.design, useMeasured: false } } : s)) });
    const imp2 = importFromDesign(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: off }), 'speaker');
    if (!imp2.ok) throw new Error(imp2.reason);
    expect(imp2.drivers[0]!.frd).toBeNull();
    expect(imp2.drivers[0]!.zma).toBeNull();
  });
});

describe('1.53 saved projects', () => {
  it('a design with a measurement keeps it through the project file; the build options are untouched', async () => {
    const { parseProjectFile, serializeProject } = await import('../src/projectfile');
    const frd = curveOf('r.frd', (f) => 88 + Math.sin(f / 700));
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: S.DEFAULT_PROJECT.bands.map((b, k) => (k === 0 ? { ...b, design: designOf(frd, { spliceHz: 450 }) } : b)) });
    const r = parseProjectFile(serializeProject(p));
    if (!r.ok || !r.project) throw new Error(r.error);
    expect(r.project.bands[0]!.design.libDriver?.frd).toEqual(frd);
    expect(r.project.bands[0]!.design.spliceHz).toBe(450);
    expect(B.sanitizeBuild({ ...B.DEFAULT_BUILD })).toEqual(B.sanitizeBuild(B.sanitizeBuild({ ...B.DEFAULT_BUILD })));
  });
});
