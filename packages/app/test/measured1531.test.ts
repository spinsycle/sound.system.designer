import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import { type Curve, hasMeasuredSnapshot } from '../src/curves';
import { DEFAULT_PROJECT, sanitizeProject } from '../src/system';
import { measuredPatternCorrection, speakerDirectivity } from '../src/directivity';
import { DB_FILE_VERSION, emptyDb, exportDb, upsertEntry } from '../src/drivers/library';
import { buildEntry, sanitizeSnapshot, snapshotOf } from '../src/drivers/entry';
import * as L from '../src/buildlist';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';
import { parseProjectFile, serializeProject, FILE_VERSION } from '../src/projectfile';
import { LIBRARY_VERSION, ITEM_VERSION, exportLibrary, makeItem, serializeItem } from '../src/saved';
import * as S from '../src/system';

const SPEC = P.ALL_DRIVER_CLASSES[2]!;
const input = { name: 'Test driver', fs: SPEC.fs, re: SPEC.re, qes: SPEC.qes, qms: SPEC.qms, vasM3: SPEC.vasM3, sd: SPEC.sd, xmax: SPEC.xmax, pe: SPEC.pe };
const freqs = P.logGrid(20, 20000, 160);
// a stored file with a phase: 500 log-spaced rows with the phase already unwrapped (as the app stores a parsed file), so a time of flight is continuous
const dense = P.logGrid(20, 20000, 500);
const curveOf = (name: string, db: (f: number) => number, phase?: (f: number) => number): Curve =>
  phase ? { name, freqHz: dense, mag: dense.map(db), phaseDeg: dense.map((f) => (phase(f) * 180) / Math.PI) } : { name, freqHz: freqs, mag: freqs.map(db), phaseDeg: null };
const designOf = (frd: Curve, extra: { calibrated?: boolean; onBaffle?: boolean; driver?: typeof input; zma?: Curve } = {}, more: Partial<M.Design> = {}): M.Design => {
  const r = buildEntry({ ...(extra.driver ?? input), frd, ...(extra.zma ? { zma: extra.zma } : {}), ...(extra.calibrated ? { frdCalibrated: true } : {}), ...(extra.onBaffle === false ? { frdOnBaffle: false } : {}) }, 'm1', '2026-12-01');
  if (!r.ok) throw new Error(r.errors.join());
  return M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: snapshotOf(r.entry)!, type: 'sealed', volumeL: 30, voiceCoilLe: false, portModes: false, ...more });
};
const plain = designOf(curveOf('p.frd', () => 80));
const simSpl = (d: M.Design, f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...d, useMeasured: false })(f).g) * P.referencePressure(M.driverOf(d), M.REF_VOLTS));
const spl = (d: M.Design, f: number): number => P.splDb(P.abs(M.rawEvaluator(d)(f).g) * P.referencePressure(M.driverOf(d), M.REF_VOLTS));

describe('1.53.1 the calibrated tick', () => {
  it('is kept on an entry and its snapshot only with a response, and only when true', () => {
    const frd = curveOf('r.frd', () => 85);
    const on = buildEntry({ ...input, frd, frdCalibrated: true }, 'a', '2026-12-01');
    const off = buildEntry({ ...input, frd, frdCalibrated: false }, 'b', '2026-12-01');
    const none = buildEntry({ ...input, frdCalibrated: true }, 'c', '2026-12-01');
    expect(on.ok && on.entry.frdCalibrated).toBe(true);
    expect(off.ok && off.entry.frdCalibrated).toBeUndefined();
    expect(none.ok && none.entry.frdCalibrated).toBeUndefined();
    if (!on.ok) throw new Error('entry');
    const snap = snapshotOf(on.entry)!;
    expect(snap.frdCalibrated).toBe(true);
    expect(sanitizeSnapshot(JSON.parse(JSON.stringify(snap)))?.frdCalibrated).toBe(true);
    expect(sanitizeSnapshot({ ...JSON.parse(JSON.stringify(snap)), frd: undefined })?.frdCalibrated).toBeUndefined();
  });
  it('uncalibrated, the level stays the simulation’s whatever the file says; calibrated, above the splice it is the file’s', () => {
    const file = (off: number): Curve => curveOf('m.frd', (f) => simSpl(plain, f) + off + 2 * Math.sin(Math.log2(f / 700) * 2 * Math.PI));
    for (const off of [-12, 9]) {
      const d = designOf(file(off));
      const c = designOf(file(off), { calibrated: true });
      for (const f of [1000, 3000, 9000]) {
        expect(spl(c, f)).toBeCloseTo(simSpl(plain, f) + off + 2 * Math.sin(Math.log2(f / 700) * 2 * Math.PI), 0); // a 160-point file, interpolated
        expect(Math.abs(spl(d, f) - simSpl(plain, f))).toBeLessThan(4);
      }
      // the passband level of the design follows: calibrated is moved by the file's offset (about), uncalibrated is not
      const passband = (x: M.Design): string | undefined => { const r = M.compute(x); return [...r.readouts, ...r.extras].find((e) => e.label.startsWith('Level in the passband'))?.value; };
      expect(passband(c)).toBeDefined();
      expect(passband(c)).not.toEqual(passband(d));
      // below the splice the calibrated response is the simulation moved to meet the file
      const sp = M.spliceOf(c, M.rawEvaluator({ ...c, useMeasured: false }))!;
      for (const f of [30, 80, 150]) expect(spl(c, f)).toBeCloseTo(simSpl(plain, f) - sp.shiftDb, 1);
    }
  });
  it('a calibrated measurement of the simulation plus a constant moves the whole response by that constant', () => {
    const d = designOf(curveOf('k.frd', (f) => simSpl(plain, f) + 6), { calibrated: true });
    for (const f of [25, 120, 1500, 12000]) expect(spl(d, f)).toBeCloseTo(simSpl(plain, f) + 6, 1);
  });
  it('the note says which level was used', () => {
    const f = curveOf('k.frd', (x) => simSpl(plain, x) + 3);
    expect(M.compute(designOf(f)).notes.some((n) => n.includes("to meet the simulation's level"))).toBe(true);
    expect(M.compute(designOf(f, { calibrated: true })).notes.some((n) => n.includes('taken as calibrated'))).toBe(true);
  });
});

describe('1.53.1 the file’s phase', () => {
  const simPh = (d: M.Design, f: number): number => {
    const g = M.rawEvaluator({ ...d, useMeasured: false })(f).g;
    return Math.atan2(g.im, g.re);
  };
  /** A measurement of the design with the splice's own phase, a time of flight and an excess phase. */
  const withPhase = (tau: number, excess: (f: number) => number = () => 0, a = 0.3): { d: M.Design; base: M.Design } => {
    const mag = (f: number): number => simSpl(plain, f) + 2 * Math.sin(Math.log2(f / 700) * 2 * Math.PI);
    // the same magnitude on the same rows, with no phase column: only the phase differs between the two designs
    const base = designOf({ name: 'n.frd', freqHz: dense, mag: dense.map(mag), phaseDeg: null });
    const raw = M.rawEvaluator({ ...base, useMeasured: false });
    const sp0 = M.spliceOf(base, raw)!;
    const grid = P.logGrid(P.PHASE_GRID.lo, P.PHASE_GRID.hi, P.PHASE_GRID.n);
    const phS = P.unwrapRad(grid.map((f) => simPh(base, f) + sp0.phase(f)));
    const phase = (f: number): number => P.interpLog(grid, phS, f) - 2 * Math.PI * f * tau + a + excess(f);
    return { d: designOf(curveOf('n.frd', mag, phase)), base };
  };
  it('a time of flight is found and taken out: the spliced phase is the same as with no phase column', () => {
    const { d, base } = withPhase(0.0025);
    const sp = M.spliceOf(d, M.rawEvaluator({ ...d, useMeasured: false }))!;
    expect(sp.excess!.trusted).toBe(true);
    expect(sp.excess!.tauS).toBeCloseTo(0.0025, 4);
    const a = M.splicedCurve(d)!;
    const b = M.splicedCurve(base)!;
    expect(a.phaseDeg).not.toBeNull();
    a.phaseDeg!.forEach((v, i) => expect(Math.abs(v - b.phaseDeg![i]!)).toBeLessThan(2));
  });
  it('an excess phase in the file shows in the spliced phase above the splice and not below', () => {
    const bump = (f: number): number => 0.6 * Math.exp(-4 * Math.log2(f / 5000) ** 2);
    const { d, base } = withPhase(0.0015, bump);
    const a = M.splicedCurve(d)!;
    const b = M.splicedCurve(base)!;
    const k = (hz: number): number => a.freqHz.findIndex((f) => f >= hz);
    expect(Math.abs(a.phaseDeg![k(80)]! - b.phaseDeg![k(80)]!)).toBeLessThan(0.5);
    expect(Math.abs(a.phaseDeg![k(5000)]! - b.phaseDeg![k(5000)]!)).toBeGreaterThan(15);
  });
  it('the magnitude does not depend on the file’s phase', () => {
    const { d, base } = withPhase(0.002, (f) => 0.4 * P.spliceWeight(f, 3000));
    for (const f of [100, 500, 2000, 9000]) expect(spl(d, f)).toBeCloseTo(spl(base, f), 9);
  });
  it('a phase that is not a delay plus something smooth is not used, and the note says so; no column says so too', () => {
    const mag = (f: number): number => simSpl(plain, f) + 1;
    const noisy = designOf(curveOf('z.frd', mag, (f) => 3 * Math.sin(40 * Math.log(f))));
    expect(M.spliceOf(noisy, M.rawEvaluator({ ...noisy, useMeasured: false }))!.excess!.trusted).toBe(false);
    expect(M.compute(noisy).notes.some((n) => n.includes('Its phase is not used'))).toBe(true);
    expect(M.compute(designOf(curveOf('z.frd', mag))).notes.some((n) => n.includes('no phase column'))).toBe(true);
    const { d } = withPhase(0.002);
    expect(M.compute(d).notes.some((n) => n.includes('time of flight') && n.includes('taken out'))).toBe(true);
  });
});

describe('1.53.1 off axis from the measurement', () => {
  it('the correction is 1 below the splice and 1 / P0 above it, limited to 12 dB', () => {
    expect(measuredPatternCorrection(0, P.cx(0.3, 0.2))).toEqual(P.cx(1));
    const m = measuredPatternCorrection(1, P.cx(0.8, 0.6));
    expect(m.re).toBeCloseTo(0.8, 12);
    expect(m.im).toBeCloseTo(-0.6, 12); // 1 / (0.8 + 0.6j)
    expect(measuredPatternCorrection(0.5, P.cx(1, 0))).toEqual(P.cx(1, 0));
    expect(P.abs(measuredPatternCorrection(1, P.cx(0.01, 0)))).toBeCloseTo(4, 12); // 1 / 0.01 = 100, limited to 4
    expect(P.abs(measuredPatternCorrection(1, P.cx(0.3, 0)))).toBeCloseTo(1 / 0.3, 12); // under the limit: untouched
    expect(P.abs(measuredPatternCorrection(1, P.cx(2, 0)))).toBeCloseTo(0.5, 12);
  });
  it('a speaker slot measured on its baffle: the Directivity tab’s on-axis curve is the main plot’s, and a measured-off-baffle one is unchanged', () => {
    const base = LS.applySpeakerTemplate(LS.defaultSpeaker(), 1);
    const woofer = base.slots[0]!.design;
    const ws = M.driverOf(woofer);
    const own = { name: ws.name, fs: ws.fs, re: ws.re, qes: ws.qes, qms: ws.qms, vasM3: ws.vasM3, sd: ws.sd, xmax: ws.xmax, pe: ws.pe };
    const sim = (f: number): number => P.splDb(P.abs(M.rawEvaluator({ ...woofer })(f).g) * P.referencePressure(ws, M.REF_VOLTS));
    const frd = curveOf('w.frd', (f) => sim(f) + 1.5 * Math.sin(Math.log2(f / 900) * 2 * Math.PI));
    const mk = (onBaffle: boolean): LS.Loudspeaker => {
      const d = designOf(frd, { driver: own, onBaffle }, { type: woofer.type, volumeL: woofer.volumeL, tuneHz: woofer.tuneHz, portAuto: false, voiceCoilLe: woofer.voiceCoilLe, portModes: woofer.portModes });
      return LS.sanitizeLoudspeaker({ ...base, slots: base.slots.map((s, i) => (i === 0 ? { ...s, design: { ...d, volumeL: s.design.volumeL } } : s)) });
    };
    for (const onBaffle of [true, false]) {
      const sp = mk(onBaffle);
      const project = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
      const geo = L.speakerBaffle(project)!;
      const main = LS.computeLoudspeaker(sp, geo);
      const idx = main.freqs.map((_, i) => i).filter((i) => i % 27 === 0);
      const dir = speakerDirectivity(sp, geo, idx.map((i) => main.freqs[i]!));
      idx.forEach((i, k) => expect(dir.on[k]!, `${onBaffle} ${main.freqs[i]}`).toBeCloseTo(main.levelDb[i]!, 6));
    }
  });
});

describe('1.53.1 file versions: only a file with measured curves is written at the newer version', () => {
  const frd = curveOf('r.frd', () => 85);
  const withCurves = (): S.Project => sanitizeProject({ ...DEFAULT_PROJECT, bands: DEFAULT_PROJECT.bands.map((b, k) => (k === 0 ? { ...b, design: designOf(frd) } : b)) });
  const ver = (text: string): number => (JSON.parse(text) as { version: number }).version;
  it('a project', () => {
    expect(ver(serializeProject(DEFAULT_PROJECT))).toBe(8);
    expect(ver(serializeProject(withCurves()))).toBe(FILE_VERSION);
    const z = buildEntry({ ...input, zma: curveOf('z.zma', () => 6) }, 'z', '2026-12-01');
    if (!z.ok) throw new Error('entry');
    const zmaOnly = sanitizeProject({ ...DEFAULT_PROJECT, bands: DEFAULT_PROJECT.bands.map((b, k) => (k === 1 ? { ...b, design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: snapshotOf(z.entry)! }) } : b)) });
    expect(hasMeasuredSnapshot(zmaOnly)).toBe(true);
    expect(ver(serializeProject(zmaOnly))).toBe(FILE_VERSION);
    const r = parseProjectFile(serializeProject(withCurves()));
    expect(r.ok && r.project?.bands[0]!.design.libDriver?.frd).toEqual(frd);
  });
  it('the crossover page’s own curves do not count (they date from 1.10)', () => {
    const xo = { ...DEFAULT_PROJECT.xo, drivers: DEFAULT_PROJECT.xo.drivers.map((d, i) => (i === 0 ? { ...d, frd: { name: 'x', freqHz: freqs, mag: freqs.map(() => 80), phaseDeg: null } } : d)) };
    expect(hasMeasuredSnapshot({ ...DEFAULT_PROJECT, xo })).toBe(false);
    expect(ver(serializeProject(sanitizeProject({ ...DEFAULT_PROJECT, xo })))).toBe(8);
  });
  it('a car front’s driver snapshot counts too', () => {
    const snap = designOf(frd).libDriver!;
    expect(hasMeasuredSnapshot({ car: { front: { wooferDriver: snap } } })).toBe(true);
    expect(hasMeasuredSnapshot({ car: { front: { wooferDriver: { ...snap, frd: undefined } } } })).toBe(false);
  });
  it('a saved item, a library of them and a driver library', () => {
    const plainItem = makeItem(DEFAULT_PROJECT, 'box', 'plain', '2026-12-01');
    const curveItem = makeItem(withCurves(), 'box', 'curves', '2026-12-01');
    expect(ver(serializeItem(plainItem))).toBe(1);
    expect(ver(serializeItem(curveItem))).toBe(ITEM_VERSION);
    expect(ver(exportLibrary([plainItem]))).toBe(1);
    expect(ver(exportLibrary([plainItem, curveItem]))).toBe(LIBRARY_VERSION);
    const e1 = buildEntry(input, 'p', '2026-12-01');
    const e2 = buildEntry({ ...input, frd }, 'q', '2026-12-01');
    if (!e1.ok || !e2.ok) throw new Error('entries');
    expect(ver(exportDb(upsertEntry(emptyDb(), e1.entry)))).toBe(1);
    expect(ver(exportDb(upsertEntry(upsertEntry(emptyDb(), e1.entry), e2.entry)))).toBe(DB_FILE_VERSION);
  });
  it('an older app (which reads up to the version before) refuses such a file: the version is above what it reads', () => {
    expect(FILE_VERSION).toBeGreaterThan(8);
    expect(ver(serializeProject(withCurves()))).toBeGreaterThan(8);
    expect(ver(serializeProject(DEFAULT_PROJECT))).toBeLessThanOrEqual(8);
  });
});
