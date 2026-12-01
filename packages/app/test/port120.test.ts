// 1.20: port air speed and the port sized for it, slot ports against a wall, the port fit loop and the double baffle.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
import * as D from '../src/layout3d';
import * as M from '../src/model';
import * as S from '../src/system';
import * as Lo from '../src/loudspeaker';
import type { DriverSnapshot } from '../src/drivers/entry';

const T = 0.018;
const design = (more: Partial<M.Design>): M.Design => M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, type: 'ported', volumeL: 100, tuneHz: 40, ...more });
const band = (d: M.Design, more: Partial<S.Band> = {}): S.Band => ({ ...S.DEFAULT_PROJECT.bands[0]!, design: d, ...more });
const project = (bands: S.Band[], more: Partial<S.Project> = {}): S.Project => S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: bands.length, bands: [...bands, ...S.DEFAULT_PROJECT.bands.slice(bands.length)], ...more });

describe('port air speed on the box page', () => {
  it('the speed is the library figure at the box area', () => {
    const d = design({ portAuto: false, portDiameterCm: 10 });
    const ps = M.portSpeedOf(d, 200)!;
    const drv = M.driverOf(d);
    expect(ps.speedMs).toBeCloseTo(P.portSpeed(drv, P.deriveDriver(drv), drv.vasM3 / 0.1, 40, 200, Math.PI * 0.05 ** 2).speedMs, 12);
    expect(M.portSpeedOf({ ...d, type: 'sealed' }, 200)).toBeNull();
    // the per-driver chamber sets the alpha: half the air, a different speed
    expect(M.portSpeedOf(d, 200, 50)!.speedMs).not.toBeCloseTo(ps.speedMs, 3);
  });
  it('sized for a speed, the port is just big enough: never faster than asked, and within a millimetre', () => {
    for (const speed of [17, 23, 30]) {
      const d = M.portForSpeed(design({}), 300, speed);
      const ps = M.portSpeedOf(d, 300)!;
      expect(ps.speedMs).toBeLessThanOrEqual(speed + 1e-9);
      expect(M.portSpeedOf({ ...d, portDiameterCm: d.portDiameterCm - 0.1 }, 300)!.speedMs).toBeGreaterThan(speed);
    }
    const r = M.portForSpeed(design({ portShape: 'rect', portWidthCm: 30, portHeightCm: 5 }), 300, 17);
    expect(r.portWidthCm / r.portHeightCm).toBeCloseTo(6, 1); // a slot keeps its proportions
    expect(M.portSpeedOf(r, 300)!.speedMs).toBeLessThanOrEqual(17 + 1e-9);
  });
  it('the readout, the note between 17 and 30 m/s and the warning above 30', () => {
    const at = (cm: number) => M.compute(design({ portAuto: false, portDiameterCm: cm }), T, 400);
    const slow = at(30);
    expect(slow.extras.find((r) => r.label === 'Port air speed at 400 W')).toBeDefined();
    expect(slow.warnings.some((w) => w.includes('port noise'))).toBe(false);
    const sp = (cm: number) => M.portSpeedOf(design({ portAuto: false, portDiameterCm: cm }), 400)!.speedMs;
    let mid = 30;
    while (sp(mid) < 20) mid -= 0.5;
    expect(at(mid).notes.some((n) => n.includes('some chuffing'))).toBe(true);
    let fast = mid;
    while (sp(fast) <= 30) fast -= 0.5;
    expect(at(fast).warnings.some((w) => w.includes('port noise'))).toBe(true);
  });
  it('sized for air speed, the box page gets the 17 m/s port, and the Cookbook vent rule becomes a note', () => {
    const c = M.compute(design({ portAuto: true }), T, 900);
    const v = c.extras.find((r) => r.label === 'Port air speed at 900 W')!.value;
    expect(parseFloat(v)).toBeLessThanOrEqual(17);
    expect(parseFloat(v)).toBeGreaterThan(16);
    expect(c.warnings.some((w) => w.includes("Cookbook's minimum"))).toBe(false);
    expect(c.notes.some((n) => n.includes("Cookbook's rule of thumb"))).toBe(true);
  });
  it('a band drives each driver with its amplifier: rms volts on the rated load, shared over a series string, as power into Re', () => {
    const b = band(design({}), { ampPowerW: 1000, ampLoadOhm: 4, series: 2 });
    expect(S.bandDriverPowerW(b)).toBeCloseTo((Math.sqrt(4000) / 2) ** 2 / M.driverOf(b.design).re, 9);
  });
  it('stored designs keep their port; new ones size it; a slot is only for a rectangular port', () => {
    expect(M.sanitize({ type: 'ported' }).portAuto).toBe(false);
    expect(M.DEFAULT_DESIGN.portAuto).toBe(true);
    expect(M.sanitize({ portShape: 'round', portOnWall: true }).portOnWall).toBe(false);
    expect(M.sanitize({ portShape: 'rect', portOnWall: true }).portOnWall).toBe(true);
  });
});

describe('slot ports', () => {
  const slot = design({ portAuto: false, portShape: 'rect', portWidthCm: 30, portHeightCm: 6, portOnWall: true });
  const v = L.computeBuild(project([band(slot)]));
  const b = v.bands[0]!;
  it('displaces its outer box less the side the wall stands in for', () => {
    expect(L.slotPortDisplacement(0.3, 0.06, 0.2, T)).toBeCloseTo((0.3 + 2 * T) * (0.06 + T) * 0.2, 15);
    const g = b.cabinets[0]!.geometry;
    const disp = P.driverDisplacementMount(M.driverOf(slot).sd, false) + L.slotPortDisplacement(0.3, 0.06, b.port!.lengthM, T);
    expect(g.wI * g.hI * g.dI - disp).toBeCloseTo(0.1, 9);
  });
  it('is cut as a cover over two ends', () => {
    const rows = v.cutList.filter((r) => r.part.startsWith('Slot port'));
    expect(rows.map((r) => [r.part, r.w, r.qty])).toEqual([
      ['Slot port (on the bottom wall): cover', Math.round((0.3 + 2 * T) * 1000), 1],
      ['Slot port (on the bottom wall): ends', 60, 2],
    ]);
    expect(v.cutList.some((r) => r.part.startsWith('Rectangular port'))).toBe(false);
  });
  it('lies on the bottom wall, or against a side when it stands up', () => {
    const g = b.cabinets[0]!.geometry;
    const h = L.holePositions(b.cabinets[0]!).find((x) => x.kind === 'port')!;
    expect(h.cy + h.h / 2).toBeCloseTo(g.hO - (g.hO - g.hI) / 2, 12);
    const up = L.computeBuild(project([band({ ...slot, portOrient: 'vertical' })])).bands[0]!;
    const hv = L.holePositions(up.cabinets[0]!).find((x) => x.kind === 'port')!;
    expect(hv.cx - hv.w / 2).toBeCloseTo((up.cabinets[0]!.geometry.wO - up.cabinets[0]!.geometry.wI) / 2, 12);
    expect(L.computeBuild(project([band({ ...slot, portOrient: 'vertical' })])).cutList.some((r) => r.part.includes('against a side wall'))).toBe(true);
  });
});

describe('the port fit loop', () => {
  it('a port that fits at 17 m/s stays at 17 m/s, and the band notes it', () => {
    const v = L.computeBuild(project([band(design({}), { ampPowerW: 20, ampLoadOhm: 8 })]));
    const n = v.notes.find((x) => x.startsWith('Full range: port'))!;
    expect(parseFloat(n.split('air speed in the port ')[1]!)).toBeLessThanOrEqual(17);
    expect(L.portsFit(v.bands[0]!, T)).toBe(true);
  });
  it('a port too long at 17 m/s is narrowed, never past 30 m/s, until it fits', () => {
    const b0 = band(design({}), { ampPowerW: 200, ampLoadOhm: 8 });
    const v = L.computeBuild(project([b0]));
    const speed = parseFloat(v.notes.find((x) => x.startsWith('Full range: port'))!.split('air speed in the port ')[1]!);
    const at17 = M.portForSpeed(b0.design, S.bandDriverPowerW(b0), 17);
    expect(at17.portDiameterCm).toBeGreaterThan(v.bands[0]!.port!.diameterM * 100);
    expect(speed).toBeGreaterThan(17);
    expect(speed).toBeLessThanOrEqual(30);
    expect(L.portsFit(v.bands[0]!, T)).toBe(true);
  });
  it('when even 30 m/s does not fit, the box grows deeper with the air held, and says so', () => {
    const b0 = band(design({ driverClass: 5, volumeL: 40, tuneHz: 30 }), { ampPowerW: 20, ampLoadOhm: 8, build: { ...B.DEFAULT_BUILD, rd: 0.4 } }); // the 8 in class
    const v = L.computeBuild(project([b0]));
    const note = v.notes.find((x) => x.includes('deeper than its proportions'));
    expect(note).toBeDefined();
    const g = v.bands[0]!.cabinets[0]!.geometry;
    expect(g.dI / g.wI).toBeGreaterThan(0.4 / 1.6 + 1e-6);
    expect(g.netM3).toBeCloseTo(0.04, 9);
    expect(L.portsFit(v.bands[0]!, T)).toBe(true);
  });
  it('a port typed by hand is left alone, and warned about when it does not fit', () => {
    const v = L.computeBuild(project([band(design({ portAuto: false, portDiameterCm: 30, volumeL: 40, tuneHz: 25 }))]));
    expect(v.bands[0]!.port!.diameterM).toBeCloseTo(0.3, 12);
    expect(v.warnings.some((w) => w.includes('port tube is longer than the box is deep') && w.includes('Turn on Size the port'))).toBe(true);
  });
  it('the fit allows one port width of room behind the tube', () => {
    const bb = L.computeBuild(project([band(design({ portAuto: false }))])).bands[0]!;
    const g = bb.cabinets[0]!.geometry;
    const x = bb.port!;
    expect(L.portsFit({ ...bb, ports: [{ ...x, lengthM: g.dI - x.diameterM + T }] }, T)).toBe(true);
    expect(L.portsFit({ ...bb, ports: [{ ...x, lengthM: g.dI - x.diameterM + T + 0.001 }] }, T)).toBe(false);
    expect(L.portsFit({ ...bb, ports: [] }, T)).toBe(true);
  });
  it('a home speaker and a car sub note their port speed', () => {
    const sp = Lo.applySpeakerTemplate(S.DEFAULT_PROJECT.speaker, Lo.SPEAKER_TEMPLATES.findIndex((t) => t.label.includes('ported')));
    expect(L.computeBuild({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp }).notes.some((n) => n.includes('air speed in the port') && n.includes("the driver's rated power"))).toBe(true);
    const car = { ...S.DEFAULT_PROJECT.car, design: { ...S.DEFAULT_PROJECT.car.design, type: 'ported' as const, tuneHz: 35 } };
    expect(L.computeBuild({ ...S.DEFAULT_PROJECT, kind: 'car', car }).notes.some((n) => n.startsWith('Subwoofer: port') && n.includes('shared over the subs'))).toBe(true);
  });
});

describe('double baffle', () => {
  const W: DriverSnapshot = { id: 'w', name: 'Test 12', fs: 30, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400, cutoutWM: 0.282, outsideDiaM: 0.31, depthM: 0.14, flangeM: 0.01 };
  const lib = (more: Partial<M.Design> = {}): M.Design => design({ driverClass: M.CUSTOM_CLASS, libDriver: W, type: 'sealed', volumeL: 60, ...more });
  const withDb = (d: M.Design, outerMm = 0): S.Project => project([band(d, { build: { ...B.DEFAULT_BUILD, doubleBaffle: true, outerMm } })]);
  it('the outer baffle is the front baffle again, its driver hole the frame plus 2 mm, where the inner hole is', () => {
    const v = L.computeBuild(withDb(lib()));
    const c = v.bands[0]!.cabinets[0]!;
    expect(c.outerM).toBeCloseTo(T, 12);
    const front = v.cutList.find((r) => r.part === 'Front baffle')!;
    const outer = v.cutList.find((r) => r.part === 'Outer baffle')!;
    expect([outer.l, outer.w, outer.qty]).toEqual([front.l, front.w, front.qty]);
    const inner = L.holePositions(c).find((h) => h.kind === 'driver')!;
    const o = L.outerHoles(c).find((h) => h.kind === 'driver')!;
    expect(o.diameterM).toBeCloseTo(0.31 + L.OUTER_HOLE_CLEARANCE_M, 12);
    expect([o.cx, o.cy]).toEqual([inner.cx, inner.cy]);
    expect(L.outerCabinet(c).title).toContain('outer baffle');
    expect(L.holePositions(L.outerCabinet(c)).find((h) => h.kind === 'driver')!.r).toBeCloseTo((0.31 + 0.002) / 2, 12);
  });
  it('the bill of materials glues and screws it; the box is no smaller inside', () => {
    const v = L.computeBuild(withDb(lib()));
    const g = v.bands[0]!.cabinets[0]!.geometry;
    expect(v.bom.find((b) => b.item === 'Wood glue for the outer baffle')!.qty).toBe(Math.ceil(g.wO * g.hO / L.OUTER_GLUE_M2_PER_BOTTLE - 1e-9));
    expect(v.bom.find((b) => b.item === 'Wood screws for the outer baffle')!.qty).toBe(Math.ceil((g.wO * g.hO) / (L.SCREW_SPACING * L.SCREW_SPACING) - 1e-9));
    const single = L.computeBuild(project([band(lib())])).bands[0]!.cabinets[0]!.geometry;
    expect(g.dI).toBeCloseTo(single.dI, 12);
  });
  it('a thinner outer baffle is its own board (1.48): listed, nested on a 9 mm sheet of its own and bought as a sheet', () => {
    const v = L.computeBuild(withDb(lib(), 9));
    const row = v.cutList.find((r) => r.part === 'Outer baffle')!;
    expect(row.note).toContain('9 mm board');
    expect(row.tMm).toBe(9);
    const piece = v.pieces.find((p) => p.label.includes('Outer baffle'))!;
    expect(v.sheetT[piece.placement.sheet]).toBeCloseTo(0.009, 12);
    expect(v.sheetT[0]).toBeGreaterThan(0.009);
    const sheet = v.bom.find((b) => b.key === 'sheet' && b.sheet?.thicknessMm === 9)!;
    expect(sheet.qty).toBe(1);
    expect(v.bom.some((b) => b.key === 'sheetArea')).toBe(false);
  });
  it('the ring sits below the face when the stock is thicker than the flange, and stands proud when it is thinner', () => {
    expect(L.computeBuild(withDb(lib())).notes.some((n) => n.includes('sits 8 mm below the face'))).toBe(true);
    expect(L.computeBuild(withDb(lib(), 6)).warnings.some((w) => w.includes('stands 4 mm proud'))).toBe(true);
    const flush = L.computeBuild(withDb(lib(), 10));
    expect(flush.notes.some((n) => n.includes('below the face'))).toBe(false);
    expect(flush.warnings.some((w) => w.includes('proud'))).toBe(false);
  });
  it('a port through both baffles: the outer layer is outside the box, so less of the tube is taken out of the air', () => {
    const d = lib({ type: 'ported', tuneHz: 35, portAuto: false, portDiameterCm: 10 });
    const v = L.computeBuild(withDb(d));
    const b = v.bands[0]!;
    const g = b.cabinets[0]!.geometry;
    const disp = P.driverDisplacementMount(W.sd, false) + P.portDisplacement(0.1, b.port!.lengthM - T);
    expect(g.wI * g.hI * g.dI - disp).toBeCloseTo(0.06, 9);
  });
  it('a horn in its box takes a double baffle: the outer one has the mouth where the inner one has it', () => {
    const p = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === '3-way PA'));
    const horn = { ...p, bands: p.bands.map((b, k) => (k === 2 ? { ...b, build: { ...b.build, doubleBaffle: true } } : b)) };
    const v = L.computeBuild(horn);
    expect(v.warnings.some((w) => w.includes('keeps a single baffle'))).toBe(false);
    const c = v.bands[2]!.cabinets[0]!;
    expect(c.hornBox).toBeDefined();
    expect(c.outerM).toBeCloseTo(T, 12);
    const inner = L.holePositions(c);
    const outer = L.outerHoles(c);
    expect(outer.map((h) => [h.kind, h.cx, h.cy, h.wM, h.hM])).toEqual(inner.map((h) => [h.kind, h.cx, h.cy, h.w, h.h]));
  });
  it('a folded scoop takes a double baffle: its driver on the front sits flush in the outer baffle', () => {
    const p = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === 'Jamaican-style: dancehall stack'));
    const v = L.computeBuild({ ...p, bands: p.bands.map((b, k) => (k === 0 ? { ...b, build: { ...b.build, doubleBaffle: true } } : b)) });
    const c = v.bands[0]!.cabinets[0]!;
    expect(c.fold).toBeDefined();
    expect(c.outerM).toBeCloseTo(T, 12);
    const drv = L.outerHoles(c).find((h) => h.kind === 'driver')!;
    const inner = L.holePositions(c).find((h) => h.kind === 'driver')!;
    expect(drv.diameterM).toBeCloseTo(inner.mount!.outsideM + L.OUTER_HOLE_CLEARANCE_M, 12);
  });
  it('the 3D view puts the outer plate in front of the baffle, its holes the frame size', () => {
    const p = withDb(lib());
    const v = L.computeBuild(p);
    const lay = D.layout3d(v, p);
    const c = v.bands[0]!.cabinets[0]!;
    const g = c.geometry;
    const plates = lay.boxes.filter((b) => b.kind === 'panel' && b.size[0] === g.wO && b.size[1] === g.hO);
    const outer = plates.find((b) => b.holes?.some((h) => Math.abs(h.radius - (0.31 + 0.002) / 2) < 1e-12))!;
    const front = plates.find((b) => b.holes?.some((h) => Math.abs(h.radius - 0.282 / 2) < 1e-12))!;
    expect(outer.center[2] - front.center[2]).toBeCloseTo(T, 12);
    expect(D.clearances(lay)).toEqual([]);
  });
  it('stored build settings keep the double baffle and its thickness, clamped', () => {
    expect(B.sanitizeBuild({ doubleBaffle: true, outerMm: 99 })).toMatchObject({ doubleBaffle: true, outerMm: 50 });
    expect(B.sanitizeBuild({ doubleBaffle: 'yes', outerMm: -1 })).toMatchObject({ doubleBaffle: false, outerMm: 0 });
    expect(B.outerOf({ doubleBaffle: true, outerMm: 0 }, 18)).toBe(0.018);
    expect(B.outerOf({ doubleBaffle: false, outerMm: 9 }, 18)).toBe(0);
    expect(Lo.sanitizeLoudspeaker({ ...Lo.defaultSpeaker('two-way'), doubleBaffle: true, outerMm: 6 })).toMatchObject({ doubleBaffle: true, outerMm: 6 });
  });
});

describe('closing the 1.20 mutation pass', () => {
  it('above 30 m/s the box page says so in its own words', () => {
    const sp = (cm: number) => M.portSpeedOf(design({ portAuto: false, portDiameterCm: cm }), 400)!.speedMs;
    let fast = 30;
    while (sp(fast) <= 30) fast -= 0.5;
    expect(M.compute(design({ portAuto: false, portDiameterCm: fast }), T, 400).warnings.some((w) => w.includes('above 30 m/s'))).toBe(true);
  });
  it('a slot on the wall leaves the driver stack centred as without it', () => {
    const slot = design({ portAuto: false, portShape: 'rect', portWidthCm: 30, portHeightCm: 6, portOnWall: true });
    const c = L.computeBuild(project([band(slot)])).bands[0]!.cabinets[0]!;
    const drv = L.holePositions(c).find((h) => h.kind === 'driver')!;
    expect(drv.cy).toBeCloseTo(c.geometry.hO / 2, 12);
  });
  it('a speaker with a double baffle takes less port out of its air: its cabinet is shallower', () => {
    const sp = Lo.applySpeakerTemplate(S.DEFAULT_PROJECT.speaker, Lo.SPEAKER_TEMPLATES.findIndex((t) => t.label.includes('ported')));
    const fixed = { ...sp, slots: sp.slots.map((s) => ({ ...s, design: { ...s.design, portAuto: false } })) };
    const dI = (db: boolean): number => L.computeBuild({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: { ...fixed, doubleBaffle: db } }).bands[0]!.cabinets[0]!.geometry.dI;
    expect(dI(true)).toBeLessThan(dI(false) - 1e-6);
  });
  it('the outer baffle counts toward the room a port has, so it may run a little slower', () => {
    const speed = (db: boolean): number => {
      const v = L.computeBuild(project([band(design({}), { ampPowerW: 200, ampLoadOhm: 8, build: { ...B.DEFAULT_BUILD, doubleBaffle: db } })]));
      return parseFloat(v.notes.find((x) => x.startsWith('Full range: port'))!.split('air speed in the port ')[1]!);
    };
    expect(speed(true)).toBeLessThan(speed(false));
  });
  it('glue for the outer baffles is counted over every cabinet', () => {
    const W: DriverSnapshot = { id: 'w', name: 'Test 12', fs: 30, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400, cutoutWM: 0.282, outsideDiaM: 0.31, depthM: 0.14, flangeM: 0.01 };
    const v = L.computeBuild(project([band(design({ driverClass: M.CUSTOM_CLASS, libDriver: W, type: 'sealed', volumeL: 60 }), { count: 4, build: { ...B.DEFAULT_BUILD, doubleBaffle: true } })]));
    const g = v.bands[0]!.cabinets[0]!.geometry;
    expect(v.bom.find((b) => b.item === 'Wood glue for the outer baffle')!.qty).toBe(Math.ceil((4 * g.wO * g.hO) / L.OUTER_GLUE_M2_PER_BOTTLE - 1e-9));
    expect(v.bom.find((b) => b.item === 'Wood glue for the outer baffle')!.qty).toBeGreaterThan(1);
  });
});

describe('driver frames on the baffle', () => {
  const m = { cutoutM: 0.2, outsideM: 0.24, depthM: 0.1, motorM: 0.1, flangeM: 0.008, estimated: false };
  const drv = (cx: number, cy: number): L.HolePos => ({ kind: 'driver', cx, cy, r: 0.1, shape: 'round', w: 0.2, h: 0.2, mount: m });
  const port = (cx: number, cy: number): L.HolePos => ({ kind: 'port', cx, cy, r: 0.05, shape: 'round', w: 0.1, h: 0.1 });
  const slot = (cx: number, cy: number): L.HolePos => ({ kind: 'port', cx, cy, r: 0.15, shape: 'rect', w: 0.3, h: 0.05 });
  it('a frame over a port, over another frame or past the edge is a clash; clear of them it is not', () => {
    expect(L.frameClashes('Box', [drv(0.3, 0.3), port(0.3, 0.48)], 0.6, 0.8, 'mm')).toEqual([]); // 180 mm apart: frame 120 + port 50 clear
    expect(L.frameClashes('Box', [drv(0.3, 0.3), port(0.3, 0.46)], 0.6, 0.8, 'mm')).toEqual(["Box: a driver's 240 mm frame overlaps a port opening. Space them further apart, use a bigger baffle or a smaller part."]);
    expect(L.frameClashes('Box', [drv(0.3, 0.3), slot(0.3, 0.44)], 0.6, 0.8, 'mm')).toHaveLength(1);
    expect(L.frameClashes('Box', [drv(0.3, 0.3), slot(0.3, 0.45)], 0.6, 0.8, 'mm')).toEqual([]);
    expect(L.frameClashes('Box', [drv(0.15, 0.3), drv(0.38, 0.3)], 0.6, 0.8, 'mm')).toEqual(["Box: a driver's 240 mm frame overlaps another driver's frame. Space them further apart, use a bigger baffle or a smaller part."]);
    expect(L.frameClashes('Box', [drv(0.13, 0.3), drv(0.38, 0.3)], 0.6, 0.8, 'mm')).toEqual([]);
    expect(L.frameClashes('Box', [drv(0.11, 0.3)], 0.6, 0.8, 'mm')).toEqual(['Box: a 240 mm driver frame runs past the edge of the 600 x 800 mm baffle. Make the baffle bigger or choose a smaller driver.']);
    expect(L.frameClashes('Box', [drv(0.3, 0.7)], 0.6, 0.8, 'mm')).toHaveLength(1);
    expect(L.frameClashes('Box', [drv(0.3, 0.68)], 0.6, 0.8, 'mm')).toEqual([]); // the frame just reaches the edge
    expect(L.frameClashes('Box', [{ ...drv(0.11, 0.3), mount: undefined }], 0.6, 0.8, 'mm')).toEqual([]); // no frame known: only the hole
  });
  it('the build spaces holes frame to frame, and warns of a database driver whose wide flange still overlaps', () => {
    const W: DriverSnapshot = { id: 'w', name: 'Wide', fs: 30, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400, cutoutWM: 0.282, outsideDiaM: 0.36, depthM: 0.14 };
    const v = L.computeBuild(project([band(design({ driverClass: M.CUSTOM_CLASS, libDriver: W, type: 'ported', volumeL: 100, portAuto: false, portDiameterCm: 10 }))]));
    expect(v.warnings.filter((w) => w.includes('frame'))).toEqual([]);
    const [a, b] = L.holePositions(v.bands[0]!.cabinets[0]!);
    const gap = Math.hypot(b!.cx - a!.cx, b!.cy - a!.cy) - 0.18 - b!.r; // the frame's radius, then the port's
    expect(gap).toBeGreaterThan(0.01);
  });
});

describe('horns inside their box', () => {
  const shortHorn = (more: Partial<M.HornDesign> = {}, d: Partial<M.Design> = {}): M.Design =>
    M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 5, type: 'horn', volumeL: 6, ...d, horn: { ...M.DEFAULT_DESIGN.horn, flare: 'hyperbolic', cutoffHz: 200, t: 0.7, throatCm2: 120, mouthCm2: 1500, throatChamberL: 0.3, widthCm: 30, ...more } });
  it('which horns fold: a scoop, a horn longer than 0.8 m, or one folded by hand; a short front-loaded horn stays straight', () => {
    expect(M.hornFolds(shortHorn())).toBe(false);
    expect(M.hornFolds(shortHorn({ loading: 'rear' }))).toBe(true);
    expect(M.hornFolds(shortHorn({ fold: true }))).toBe(true);
    expect(M.hornFolds(M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn' }))).toBe(true); // the 1.5 m bass horn
    expect(P.flareLength(M.flareOf(M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn' })))).toBeGreaterThan(M.HORN_STRAIGHT_MAX_M);
  });
  it('the build folds a long horn with the recommended fold; one folded by hand keeps its own; a short one is unchanged', () => {
    const long = M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn' });
    const b = M.builtHorn(long, T);
    const sug = P.suggestFold(M.flareOf(long), long.horn.widthCm / 100, T, long.horn.foldStyle)!;
    expect([b.horn.fold, b.horn.legs, b.horn.widthCm, b.horn.depthCm]).toEqual([true, sug.legs, sug.widthM * 100, sug.depthOutM * 100]);
    const own = { ...long, horn: { ...long.horn, fold: true, legs: 6, depthCm: 150 } };
    expect(M.builtHorn(own, T)).toBe(own);
    expect(M.builtHorn(shortHorn(), T)).toEqual(shortHorn());
    // the box page simulates the design as set: a long horn not folded by hand is straight in the plots
    expect(M.compute(long).horn!.fold).toBeNull();
  });
  it('a straight horn box: the flare, the throat gap, the driver board, the sealed can behind it, the mouth in the front', () => {
    const d = shortHorn();
    const v = L.computeBuild(project([band(d)]));
    const c = v.bands[0]!.cabinets[0]!;
    const hb = c.hornBox!;
    const g = c.geometry;
    expect(hb.lengthM).toBeCloseTo(v.bands[0]!.horn!.sections.reduce((a, s) => a + s.sideLen, 0), 12);
    expect(g.dI).toBeCloseTo(hb.lengthM + hb.gapM + T + hb.chamberM, 12);
    expect(hb.gapM).toBeCloseTo(0.0003 / (g.wI * g.hI), 12);
    // the can holds the designed air when that is deeper than the driver reaches, else the driver's depth
    const m = c.cutouts.find((x) => x.kind === 'driver')!.mount!;
    const disp = P.driverDisplacementMount(M.driverOf(d).sd, false);
    expect(hb.chamberM).toBeCloseTo(Math.max((0.006 + disp) / (hb.canW * hb.canH), m.depthM + D.MOTOR_CLEAR_M - T), 12);
    expect(hb.canW).toBeLessThanOrEqual(g.wI + 1e-12);
    expect(c.panels.map((x) => x.name)).toContain('Driver board');
    // the mouth is the only hole in the front, centred; the driver's hole is in the board
    const holes = L.holePositions(c);
    expect(holes.map((h) => h.kind)).toEqual(['port']);
    expect([holes[0]!.cx, holes[0]!.cy]).toEqual([g.wO / 2, g.hO / 2]);
    expect(holes[0]!.w).toBeCloseTo(0.3, 12);
    expect(c.cutouts.some((x) => x.kind === 'driver')).toBe(true);
    expect(v.warnings.filter((w) => !/panel lengths/.test(w))).toEqual([]);
  });
  it('in 3D the flare runs inside the box from the mouth back to the board; the driver sits on the board firing into the throat', () => {
    const p = project([band(shortHorn())]);
    const v = L.computeBuild(p);
    const lay = D.layout3d(v, p);
    const c = v.bands[0]!.cabinets[0]!;
    const hb = c.hornBox!;
    const horn = lay.prisms.filter((q) => q.kind === 'horn');
    expect(horn).toHaveLength(4 * hb.sections.length); // top, bottom and two sides per section (1.29)
    const zs = horn.flatMap((q) => q.points.map((pt) => pt[2]));
    expect(Math.max(...zs)).toBeCloseTo(-T, 12); // the mouth at the inside face of the front
    expect(Math.min(...zs)).toBeCloseTo(-T - hb.lengthM, 12); // the throat
    expect(lay.prisms.every((q) => q.origin !== undefined)).toBe(true); // nothing drawn outside a cabinet
    const drv = lay.drivers[0]!;
    expect(drv.flange[2]).toBeCloseTo(-T - hb.lengthM - hb.gapM, 12);
    expect(drv.dir).toEqual([0, 0, -1]);
    expect(D.clearances(lay)).toEqual([]);
  });
  it('every horn starting point is built inside its box', () => {
    for (const label of ['3-way PA', 'Jamaican-style: roots dub stack', 'Jamaican-style: dancehall stack', 'Jamaican-style: mini desktop stack']) {
      const p = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === label));
      const v = L.computeBuild(p);
      v.bands.forEach((b, k) => {
        if (p.bands[k]!.design.type !== 'horn') return;
        expect(b.cabinets.every((c) => c.fold || c.hornBox), `${label} ${b.name}`).toBe(true);
      });
      expect(D.layout3d(v, p).prisms.every((q) => q.origin !== undefined)).toBe(true);
    }
  });
});

describe('closing the second 1.20 mutation pass', () => {
  const shortHorn = (more: Partial<M.HornDesign> = {}, d: Partial<M.Design> = {}): M.Design =>
    M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 5, type: 'horn', volumeL: 6, ...d, horn: { ...M.DEFAULT_DESIGN.horn, flare: 'hyperbolic', cutoffHz: 200, t: 0.7, throatCm2: 120, mouthCm2: 1500, throatChamberL: 0.3, widthCm: 30, ...more } });
  const hornCab = (d: M.Design): L.Cabinet => L.computeBuild(project([band(d)])).bands[0]!.cabinets[0]!;
  const mountOf = (c: L.Cabinet) => c.cutouts.find((x) => x.kind === 'driver')!.mount!;

  it("a folded horn's chamber is as deep as the driver reaches when its air alone would make it shallower", () => {
    const d = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 3, type: 'horn', volumeL: 2, horn: { ...M.DEFAULT_DESIGN.horn, fold: true, legs: 4, depthCm: 120 } });
    const c = hornCab(d);
    const m = mountOf(c);
    const reach = m.depthM + D.MOTOR_CLEAR_M - T;
    expect(reach).toBeGreaterThan(0.1); // deeper than the least chamber depth, so the driver's own depth decides
    expect(c.chamber!.heightM).toBeCloseTo(reach, 12);
  });

  it("a straight horn's can is as deep as the driver reaches when its air alone would make it shallower", () => {
    const c = hornCab(shortHorn({}, { volumeL: 0.5 }));
    const hb = c.hornBox!;
    const reach = mountOf(c).depthM + D.MOTOR_CLEAR_M - T;
    expect(hb.chamberM).toBeCloseTo(reach, 12);
    expect(reach).toBeGreaterThan(0.0005 / (hb.canW * hb.canH));
  });

  it('a horn narrower than the driver frame gets a box as wide as the frame', () => {
    const c = hornCab(shortHorn({ widthCm: 10, mouthCm2: 500 }));
    const m = mountOf(c);
    expect(c.hornBox!.widthM).toBeCloseTo(0.1, 12);
    expect(c.geometry.wI).toBeGreaterThanOrEqual(m.outsideM - 1e-12);
  });

  it('a mouth lower than the frame is centred on the front', () => {
    const c = hornCab(shortHorn({ widthCm: 30, mouthCm2: 300 }));
    const h = L.holePositions(c)[0]!;
    expect(h.h).toBeLessThan(c.geometry.hI - 1e-6);
    expect(h.cy).toBeCloseTo(c.geometry.hO / 2, 12);
  });

  it("a can narrower than the box has its own sides, as deep as the can and as high as it", () => {
    const c = hornCab(shortHorn());
    const hb = c.hornBox!;
    expect(hb.canW).toBeLessThan(c.geometry.wI - 1e-6);
    expect(c.panels.find((x) => x.name === 'Rear chamber sides')).toEqual({ name: 'Rear chamber sides', l: hb.chamberM, w: hb.canH, qty: 2 });
  });

  it("a horn box's double baffle: the mouth is not refitted and the driver on the board is not flange-checked", () => {
    const p = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === '3-way PA'));
    const thin = (mm: number) => L.computeBuild({ ...p, bands: p.bands.map((b, k) => (k === 2 ? { ...b, build: { ...b.build, doubleBaffle: true, outerMm: mm } } : b)) });
    for (const v of [thin(0), thin(3)]) {
      expect(v.bands[2]!.cabinets[0]!.hornBox).toBeDefined();
      expect(v.warnings.filter((w) => w.startsWith('High') && !/panel lengths/.test(w))).toEqual([]);
      expect((v.bands[2]!.notes ?? []).some((n) => n.includes("driver's ring"))).toBe(false);
    }
  });

  it('a home speaker slot port lies on the bottom wall', () => {
    const sp = Lo.applySpeakerTemplate(S.DEFAULT_PROJECT.speaker, Lo.SPEAKER_TEMPLATES.findIndex((t) => t.label.includes('ported')));
    const slot = { ...sp, slots: sp.slots.map((s) => (s.design.type === 'ported' ? { ...s, design: { ...s.design, portAuto: false, portShape: 'rect' as const, portWidthCm: 12, portHeightCm: 2, portOnWall: true } } : s)) };
    const c = L.computeBuild({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: slot }).bands[0]!.cabinets[0]!;
    const h = L.holePositions(c).find((x) => x.kind === 'port')!;
    expect(h).toBeDefined();
    expect(h.cy + h.h / 2).toBeCloseTo(c.geometry.hO - T, 12);
  });

  it('the driver body behind the board never reaches the flare, even with no throat gap', () => {
    const p = project([band(shortHorn({ throatChamberL: 0 }))]);
    const v = L.computeBuild(p);
    expect(v.bands[0]!.cabinets[0]!.hornBox!.gapM).toBe(0);
    expect(D.clearances(D.layout3d(v, p))).toEqual([]);
  });
});

describe('which boxes take the proportions (1.22 fix)', () => {
  it('usesProportions is true exactly for the box types whose build changes with Width / Height / Depth', () => {
    for (const k of M.BOX_KINDS) {
      const d = M.sanitize({ ...M.DEFAULT_DESIGN, type: k.id, driverClass: 2, volumeL: 100, tuneHz: 40 });
      const size = (rw: number, rh: number): string => {
        const c = L.computeBuild(project([band(d, { build: { ...B.DEFAULT_BUILD, rw, rh, rd: 1 } })])).bands[0]!.cabinets;
        return c.map((x) => [x.geometry.wO, x.geometry.hO, x.geometry.dO].map((v) => v.toFixed(4)).join('x')).join('|');
      };
      expect(size(1.6, 2.6) !== size(1.26, 1.59), k.id).toBe(L.usesProportions(d));
    }
  });
});
