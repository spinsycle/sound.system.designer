// 1.19: the driver drawn to its own size, and the check that its basket and motor stay clear of the cabinet.
import { describe, expect, it } from 'vitest';
import * as L from '../src/buildlist';
import * as D from '../src/layout3d';
import * as M from '../src/model';
import * as S from '../src/system';
import type { DriverSnapshot } from '../src/drivers/entry';
import { SPEAKER_TEMPLATES, applySpeakerTemplate } from '../src/loudspeaker';
import { CAR_TEMPLATES, applyCarTemplate } from '../src/cartemplates';
import { CUTOUT_PER_CONE, DOME_CUTOUT_EXTRA_M, classCutoutM, coneOf, mountOf } from '../src/mount';
import * as P from '@soundsystemdesigner/physics';

const IN = 0.0254;
/** A 5-1/2 in woofer as the database holds it: 5 in cut-out, 6 in frame, 4.125 in deep. */
const W: DriverSnapshot = { id: 'w', name: 'Test 5.5', fs: 40, re: 6.6, qes: 0.45, qms: 2.94, vasM3: 0.0076, sd: 0.0095, xmax: 0.0147, pe: 200, le: 0.0016, cutoutWM: 5 * IN, outsideDiaM: 6 * IN, depthM: 4.125 * IN };
const proj = (snap: DriverSnapshot | undefined, design: Partial<M.Design>, build: Partial<S.Band['build']> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: { ...M.DEFAULT_DESIGN, ...(snap ? { driverClass: M.CUSTOM_CLASS, libDriver: snap } : { driverClass: 2 }), ...design }, build }] });
const run = (p: S.Project) => {
  const v = L.computeBuild(p);
  const lay = D.layout3d(v, p);
  return { v, lay, clashes: D.clearances(lay) };
};

describe('the driver as built', () => {
  const { v, lay } = run(proj(W, { type: 'sealed', volumeL: 20 }));
  it('the baffle hole is the database cut-out, and the 3D driver carries its frame and depth', () => {
    const hole = v.bands[0]!.cabinets[0]!.cutouts.find((c) => c.kind === 'driver')!;
    expect(hole.diameterM).toBeCloseTo(5 * IN, 12);
    const d = lay.drivers[0]!;
    expect(d.radius).toBeCloseTo(2.5 * IN, 12);
    expect(d.mount!.outsideM).toBeCloseTo(6 * IN, 12);
    expect(d.mount!.depthM).toBeCloseTo(4.125 * IN, 12);
    expect(d.mount!.estimated).toBe(false);
  });
  it('the bill of materials names the database driver', () => {
    expect(v.bom.some((b) => b.item.startsWith('Test 5.5'))).toBe(true);
    expect(v.bom.some((b) => b.item === 'Custom driver')).toBe(false);
  });
  it('a 20 L box is deep enough: no clash', () => expect(D.clearances(lay)).toEqual([]));
});

describe('clashes', () => {
  it('a box shallower than the driver: the back wall, short by about the difference', () => {
    const deep = { ...W, depthM: 0.25 };
    const { v, lay, clashes } = run(proj(deep, { type: 'sealed', volumeL: 8 }));
    const g = v.bands[0]!.cabinets[0]!.geometry;
    const t = 0.018;
    const walls = clashes.filter((c) => c.what === 'wall');
    expect(walls.length).toBeGreaterThan(0);
    // the back wall's inner face is t + dI behind the baffle's face; the body reaches depth + 5 mm
    const back = walls.find((c) => lay.boxes[c.target.i]!.center[2] < -g.dO / 2)!;
    expect(back.shortM).toBeGreaterThanOrEqual(0.25 + D.MOTOR_CLEAR_M - (t + g.dI) - 1e-9);
    expect(back.shortM).toBeLessThanOrEqual(0.25 + D.MOTOR_CLEAR_M - (t + g.dI) + 0.0081);
    const text = D.clashWarnings(clashes, lay, ['Sub'], 'mm');
    expect(text[0]).toMatch(/^Sub: driver 1 hits a cabinet wall, about \d+ mm short of room behind it, keeping 5 mm clear of the motor; make the box deeper or pick a shallower driver\.$/);
  });
  it('a motor 4 mm from the back wall is a clash (5 mm kept clear); 10 mm is not', () => {
    const { v } = run(proj(W, { type: 'sealed', volumeL: 20 }));
    const g = v.bands[0]!.cabinets[0]!.geometry;
    const reach = (gap: number) => run(proj({ ...W, depthM: 0.018 + g.dI - gap }, { type: 'sealed', volumeL: 20 })).clashes.filter((c) => c.what === 'wall').length;
    expect(reach(0.003)).toBeGreaterThan(0);
    expect(reach(0.012)).toBe(0);
  });
  it('a brace bar across the motor clashes; through its window it does not; another driver in the way clashes', () => {
    const mount = { cutoutM: 0.127, outsideM: 0.1524, depthM: 0.105, motorM: 0.08, flangeM: 0.006, estimated: false };
    const drv: D.Driver3 = { band: 0, flange: [0, 0, 0], dir: [0, 0, -1], radius: 0.0635, mount };
    // a brace 60 mm behind the baffle; its window either round the driver's axis or 0.2 m off to the side
    const brace = (u: number): D.Box3 => ({ band: 0, kind: 'brace', size: [0.6, 0.6, 0.018], center: [0, 0, -0.06], origin: [0, 0, 0], holes: [{ u, v: 0, radius: 0, shape: 'rect', w: 0.15, h: 0.15 }] });
    const lay = (b: D.Box3, more: D.Driver3[] = []): D.Layout3 => ({ boxes: [b], discs: [], tubes: [], drivers: [drv, ...more], prisms: [], extent: [1, 1, 1] });
    const hit = D.clearances(lay(brace(0.2)));
    expect(hit.map((c) => [c.what, c.target])).toEqual([['brace', { list: 'boxes', i: 0 }]]);
    // the first contact is where the body meets the brace's front face, 51 mm in: 105 + 5 - 51 = 59 mm short, to within a step
    expect(hit[0]!.shortM).toBeGreaterThan(0.059 - 1e-9);
    expect(hit[0]!.shortM).toBeLessThan(0.059 + 0.0081);
    expect(D.clearances(lay(brace(0)))).toEqual([]);
    const beside: D.Driver3 = { ...drv, flange: [0.05, 0, 0] };
    const both = D.clearances(lay({ ...brace(0), center: [0, 0, -0.5] }, [beside])); // the brace out of reach
    expect(both.map((c) => [c.driver, c.what])).toEqual([[0, 'driver'], [1, 'driver']]);
    expect(D.clearances(lay(brace(0), [{ ...drv, flange: [0.3, 0, 0], mount: undefined }]))).toEqual([]); // a radiator is not checked
  });
  it('an estimated driver says so in its warning', () => {
    const { lay, clashes } = run(proj(undefined, { type: 'sealed', volumeL: 3 }));
    expect(lay.drivers[0]!.mount!.estimated).toBe(true);
    expect(clashes.length).toBeGreaterThan(0);
    expect(D.clashWarnings(clashes, lay, ['Top'], 'in')[0]).toMatch(/size is estimated; enter the depth, outside diameter and cut-out/);
  });
});

describe('solids', () => {
  const box: D.Box3 = { band: 0, kind: 'brace', size: [0.4, 0.4, 0.02], center: [0, 0, 0], origin: [0, 0, 0], holes: [{ u: 0, v: 0, radius: 0, shape: 'rect', w: 0.3, h: 0.3 }] };
  it('a holed plate: the bars are solid, the window is air', () => {
    expect(D.inBox(box, [0.18, 0, 0])).toBe(true);
    expect(D.inBox(box, [0.1, 0.1, 0])).toBe(false);
    expect(D.inBox(box, [0.18, 0, 0.02])).toBe(false);
    expect(D.inBox({ ...box, holes: undefined }, [0, 0, 0])).toBe(true);
  });
  it('a bottom plate measures its holes across x and z', () => {
    const bottom: D.Box3 = { band: 0, kind: 'panel', size: [0.4, 0.02, 0.4], center: [0, 0, 0], origin: [0, 0, 0], holeAxis: 'y', holes: [{ u: 0.1, v: -0.1, radius: 0.05 }] };
    expect(D.inBox(bottom, [0.1, 0, -0.1])).toBe(false);
    expect(D.inBox(bottom, [0.1, 0, 0.1])).toBe(true);
  });
  it('a tilted plate turns with its tilt', () => {
    const septum: D.Box3 = { band: 0, kind: 'divider', size: [0.4, 0.02, 0.4], center: [0, 0, 0], origin: [0, 0, 0], tilt: Math.PI / 2 };
    expect(D.inBox(septum, [0, 0.15, 0])).toBe(true);
    expect(D.inBox(septum, [0, 0, 0.15])).toBe(false);
  });
  it('a port tube along z and one standing up in y; round and slot', () => {
    const tube: D.Tube3 = { band: 0, center: [0, 0, 0], radius: 0.05, length: 0.3 };
    expect(D.inTube(tube, [0, 0.04, -0.2])).toBe(true);
    expect(D.inTube(tube, [0, 0.06, -0.2])).toBe(false);
    expect(D.inTube(tube, [0, 0, 0.05])).toBe(false);
    expect(D.inTube(tube, [0, 0, -0.35])).toBe(false);
    const up: D.Tube3 = { ...tube, axis: 'y', rect: { w: 0.2, h: 0.04, t: 0.018 } };
    expect(D.inTube(up, [0.09, 0.2, 0.01])).toBe(true);
    expect(D.inTube(up, [0.09, 0.2, 0.03])).toBe(true); // in the duct's panel (1.29)
    expect(D.inTube(up, [0.09, 0.2, 0.04])).toBe(false);
    expect(D.inTube(up, [0, -0.01, 0])).toBe(false);
  });
  it('a prism: inside its faces, and air in its hole', () => {
    // a tower brace: a trapezoid 0.4 wide at the bottom, 0.2 at the top, 0.4 high, 0.02 thick
    const quad = (z: number): [number, number, number][] => [[-0.2, 0, z], [0.2, 0, z], [0.1, 0.4, z], [-0.1, 0.4, z]];
    const pr: D.Prism3 = { band: 0, points: [...quad(0), ...quad(-0.02)], kind: 'brace' };
    expect(D.inPrism(pr, [0, 0.2, -0.01])).toBe(true);
    expect(D.inPrism(pr, [0.18, 0.35, -0.01])).toBe(false); // outside the sloping edge
    expect(D.inPrism(pr, [0, 0.2, 0.01])).toBe(false);
    const holed = { ...pr, holes: [{ u: 0.2, v: 0.2, radius: 0.05 }] };
    expect(D.inPrism(holed, [0, 0.2, -0.01])).toBe(false);
    expect(D.inPrism(holed, [0.12, 0.05, -0.01])).toBe(true);
  });
  it('the body narrows from the cut-out to the motor by half its depth', () => {
    const m = { cutoutM: 0.2, outsideM: 0.24, depthM: 0.2, motorM: 0.1, flangeM: 0.01, estimated: false };
    expect(D.bodyRadius(m, 0)).toBeCloseTo(0.097, 12);
    expect(D.bodyRadius(m, 0.03)).toBeCloseTo(0.097, 12);
    expect(D.bodyRadius(m, 0.065)).toBeCloseTo((0.097 + 0.05) / 2, 12);
    expect(D.bodyRadius(m, 0.1)).toBeCloseTo(0.05, 12);
    expect(D.bodyRadius(m, 0.2)).toBeCloseTo(0.05, 12);
  });
});

describe('the other pages', () => {
  it('a home speaker and a car sub carry their drivers mounts into 3D', () => {
    const sp = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker' });
    const a = run(sp);
    expect(a.lay.drivers.length).toBeGreaterThan(0);
    expect(a.lay.drivers.every((d) => d.mount !== undefined)).toBe(true);
    const car = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car' });
    const b = run(car);
    expect(b.lay.drivers.every((d) => d.mount !== undefined)).toBe(true);
  });
});

describe('every starting point builds clean (1.19: real-size cut-outs and the clearance check)', () => {
  // advisory notes, not problems: a horn cut along its ideal flare, and how a folded horn is built
  const ADVISORY = /no panel lengths are entered|the folded horn is one cabinet/;
  const problems = (p: S.Project): string[] => {
    const v = L.computeBuild(p);
    const lay = D.layout3d(v, p);
    return [...v.warnings.filter((w) => !ADVISORY.test(w)), ...D.clashWarnings(D.clearances(lay), lay, v.bands.map((b) => b.name), 'mm')];
  };
  it.each(S.TEMPLATES.map((t, i) => [t.label, i] as const))('system: %s', (_, i) => expect(problems(S.applyTemplate(S.DEFAULT_PROJECT, i))).toEqual([]));
  it.each(SPEAKER_TEMPLATES.map((t, i) => [t.label, i] as const))('home speaker: %s', (_, i) => expect(problems({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: applySpeakerTemplate(S.DEFAULT_PROJECT.speaker, i) })).toEqual([]));
  it.each(CAR_TEMPLATES.map((t, i) => [t.label, i] as const))('car: %s', (_, i) => expect(problems({ ...S.DEFAULT_PROJECT, kind: 'car', car: applyCarTemplate(S.DEFAULT_PROJECT.car, i) })).toEqual([]));
  it.each(M.HORN_PRESETS.map((h, i) => [h.label, i] as const))('box page horn: %s', (_, i) => {
    const h = M.HORN_PRESETS[i]!;
    const design = M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn', ...h.patch, horn: { ...M.DEFAULT_DESIGN.horn, ...(h.patch.horn ?? {}) } });
    expect(problems(S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design }] }))).toEqual([]);
  });
});

describe('estimated cut-outs', () => {
  it('a cone is cut 1.12 times its diameter, a dome its faceplate, a car front its own class hole', () => {
    expect(classCutoutM('12 in', 0.05)).toBeCloseTo(coneOf(0.05) * CUTOUT_PER_CONE, 12);
    expect(classCutoutM('1 in dome', 5e-4)).toBeCloseTo(coneOf(5e-4) + DOME_CUTOUT_EXTRA_M, 12);
    expect(classCutoutM('Planar tweeter', 0.001)).toBeCloseTo(coneOf(0.001) + DOME_CUTOUT_EXTRA_M, 12);
    expect(classCutoutM('6.5 in door', 0.013)).toBe(0.142);
  });
  it('a 2.5-way puts the lower woofer below its chamber shelf', () => {
    const p = { ...S.DEFAULT_PROJECT, kind: 'speaker' as const, speaker: applySpeakerTemplate(S.DEFAULT_PROJECT.speaker, SPEAKER_TEMPLATES.findIndex((t) => t.label.startsWith('2.5-way'))) };
    const c = L.computeBuild(p).bands[0]!.cabinets[0]!;
    const t = p.shop.thicknessMm / 1000;
    const shelf = c.shelves![0]!;
    for (const h of L.holePositions(c).filter((x) => x.kind === 'driver')) expect(h.cy + h.r <= t + shelf || h.cy - h.r >= 2 * t + shelf).toBe(true);
  });
  it('a folded chamber is as deep as its driver reaches, plus the motor clearance', () => {
    const h = M.HORN_PRESETS.find((x) => x.label === 'Scoop')!;
    const design = M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn', ...h.patch, horn: { ...M.DEFAULT_DESIGN.horn, ...(h.patch.horn ?? {}) } });
    const v = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design }] }));
    const c = v.bands[0]!.cabinets[0]!;
    expect(c.chamber!.depthM).toBeGreaterThanOrEqual(c.cutouts[0]!.mount!.depthM + D.MOTOR_CLEAR_M - 0.018 - 1e-12);
  });
});

describe('closing the first mutation pass', () => {
  it('the motor is never wider than 0.95 of the cut-out', () => {
    const m = mountOf(0.01, { id: 'x', name: 'x', fs: 40, re: 6, qes: 0.4, qms: 3, vasM3: 0.01, sd: 0.01, xmax: 0.005, pe: 50, cutoutWM: 0.15, outsideDiaM: 0.3, depthM: 0.1 });
    expect(m.motorM).toBeCloseTo(0.15 * 0.95, 12);
  });
  it('the basket reaches the motor at half the depth', () => {
    const m = { cutoutM: 0.2, outsideM: 0.24, depthM: 0.2, motorM: 0.1, flangeM: 0.01, estimated: false };
    expect(D.bodyRadius(m, 0.11)).toBeCloseTo(0.05, 12);
  });
  it('a slanted plate measures a hole up the face at right angles to its bottom edge', () => {
    const quad = (z: number): [number, number, number][] => [[-0.2, 0, z], [0.2, 0, z], [0.1, 0.4, z], [-0.1, 0.4, z]];
    const pr: D.Prism3 = { band: 0, points: [...quad(0), ...quad(-0.02)], kind: 'brace', holes: [{ u: 0.2, v: 0.2, radius: 0.05 }] };
    expect(D.inPrism(pr, [0.04, 0.2, -0.01])).toBe(false);
  });
  it('a point behind the motor of another driver is not inside it', () => {
    const mount = { cutoutM: 0.127, outsideM: 0.1524, depthM: 0.105, motorM: 0.08, flangeM: 0.006, estimated: false };
    const a: D.Driver3 = { band: 0, flange: [0, 0, 0], dir: [0, 0, -1], radius: 0.0635, mount };
    const b: D.Driver3 = { ...a, flange: [0, 0, -0.13] };
    expect(D.clearances({ boxes: [], discs: [], tubes: [], drivers: [a, b], prisms: [], extent: [1, 1, 1] })).toEqual([]);
  });
  it('a folded chamber made deeper for its driver gets lower, so it still holds the air designed', () => {
    const h = M.HORN_PRESETS.find((x) => x.label === 'Scoop')!;
    const design = M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn', ...h.patch, horn: { ...M.DEFAULT_DESIGN.horn, ...(h.patch.horn ?? {}) } });
    const c = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design }] })).bands[0]!.cabinets[0]!;
    const disp = P.driverDisplacementMount(M.driverOf(design).sd, false);
    expect(c.chamber!.airM3).toBeCloseTo(design.horn.throatChamberL / 1000 + disp, 9);
  });
});
