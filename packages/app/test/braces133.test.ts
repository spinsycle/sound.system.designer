// 1.33: more brace types (shelf, dowel, rib, corner, block, magnet support), mixed with the window braces.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
import * as BR from '../src/brief';
import * as C from '../src/carsub';
import * as D from '../src/layout3d';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';
import * as S from '../src/system';

const T = 0.018;
const design = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, type: 'sealed', volumeL: 120, portAuto: false });
const pa = (extraBraces?: P.BraceItem[], brace: P.Brace = 'none', shape: B.BuildOpts['shape'] = 'box'): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design, count: 1, perBox: 1, build: { ...B.DEFAULT_BUILD, brace, shape, ...(extraBraces ? { extraBraces } : {}) } }] });
const band = (p: S.Project) => L.computeBuild(p).bands[0]!;

describe('the air each kind takes, worked by hand', () => {
  // inside 0.4 x 0.6 x 0.5 m, 18 mm board, drivers reaching 0.2 m in
  const v = (k: P.ExtraBrace): number => P.extraBraceVolume(k, 0.4, 0.6, 0.5, T, 0.2);
  it('shelf: half of a 0.4 x 0.3 panel (the drivers keep the front 0.2 m)', () => expect(v('shelf')).toBeCloseTo(0.4 * 0.3 * T * 0.5, 15));
  it('dowel: 25 mm across the width', () => expect(v('dowel')).toBeCloseTo(Math.PI * 0.0125 ** 2 * 0.4, 15));
  it('rib: 50 mm x board up the height', () => expect(v('rib')).toBeCloseTo(0.05 * T * 0.6, 15));
  it('corner: a 75 mm right triangle up the height', () => expect(v('corner')).toBeCloseTo((0.075 ** 2 / 2) * 0.6, 15));
  it('block: 50 x 50 mm of board', () => expect(v('block')).toBeCloseTo(0.05 * 0.05 * T, 15));
  it('magnet support: 100 mm x board from the back wall to the motor', () => expect(v('magnet')).toBeCloseTo(0.1 * T * 0.3, 15));
  it('the items add, count by count', () => {
    expect(P.extraBracesVolume([{ kind: 'dowel', count: 4 }, { kind: 'rib', count: 2 }], 0.4, 0.6, 0.5, T, 0.2)).toBeCloseTo(4 * v('dowel') + 2 * v('rib'), 15);
  });
});

describe('stored settings', () => {
  it('keeps known kinds with a whole count in range, one entry per kind; drops the rest', () => {
    expect(B.sanitizeExtraBraces([{ kind: 'dowel', count: 3.6 }, { kind: 'dowel', count: 2 }, { kind: 'x', count: 1 }, { kind: 'rib', count: 0 }, { kind: 'block', count: 99 }])).toEqual({ extraBraces: [{ kind: 'dowel', count: 4 }, { kind: 'block', count: P.EXTRA_BRACE_MAX }] });
    expect(B.sanitizeExtraBraces('junk')).toEqual({});
    expect(B.sanitizeBuild({}).extraBraces).toBeUndefined();
    expect(LS.sanitizeLoudspeaker({ extraBraces: [{ kind: 'shelf', count: 1 }] }).extraBraces).toEqual([{ kind: 'shelf', count: 1 }]);
  });
});

describe('a PA box with a mix of braces', () => {
  const mix: P.BraceItem[] = [{ kind: 'shelf', count: 1 }, { kind: 'dowel', count: 4 }, { kind: 'magnet', count: 1 }];
  const plain = band(pa());
  const braced = band(pa(mix, 'single'));
  const c = braced.cabinets[0]!;
  const g = c.geometry;

  it('keeps the designed air: the box grows by what the braces take', () => {
    expect(g.netM3).toBeCloseTo(plain.cabinets[0]!.geometry.netM3, 9);
    const reach = c.extraBraces!.reachM;
    const taken = P.extraBracesVolume(mix, g.wI, g.hI, g.dI, T, reach) + g.braces * P.braceVolume(g.wI, g.hI, T);
    expect(g.wI * g.hI * g.dI - taken).toBeGreaterThan(plain.cabinets[0]!.geometry.wI * plain.cabinets[0]!.geometry.hI * plain.cabinets[0]!.geometry.dI - 1e-9);
    expect(g.braces).toBe(1);
  });
  it('the cut list has the shelf and magnet rows with their notes; the dowels are stock in the parts list', () => {
    const shelf = c.panels.find((x) => x.name === 'Shelf brace')!;
    expect(shelf).toMatchObject({ l: g.wI, qty: 1 });
    expect(shelf.w).toBeCloseTo(g.dI - c.extraBraces!.reachM, 12);
    expect(c.panels.find((x) => x.name === 'Magnet support brace')).toMatchObject({ w: P.MAGNET_BAR, qty: 1 });
    expect(L.panelNote(shelf, 'mm')).toContain('cut out the middle');
    const v = L.computeBuild(pa(mix, 'single'));
    const dowel = v.bom.find((x) => x.item.startsWith('Dowel or rod'))!;
    expect(dowel.qty).toBeCloseTo(Math.ceil(4 * g.wI * 10 - 1e-9) / 10, 9);
  });
  it('3D draws each one as a brace, and none of them hits the driver', () => {
    const p = pa(mix, 'single');
    const v = L.computeBuild(p);
    const lay = D.layout3d(v, p);
    const base = D.layout3d(L.computeBuild(pa(undefined, 'single')), pa(undefined, 'single'));
    expect(lay.boxes.filter((b) => b.kind === 'brace').length - base.boxes.filter((b) => b.kind === 'brace').length).toBe(1 + 4 + 1);
    expect(D.clearances(lay)).toEqual([]);
  });
  it('every kind draws its count; corners are triangle prisms, dowels round bars', () => {
    for (const k of P.EXTRA_BRACES.map((b) => b.id)) {
      const n = k === 'magnet' ? 1 : 3;
      const p = pa([{ kind: k, count: n }]);
      const lay = D.layout3d(L.computeBuild(p), p);
      const boxes = lay.boxes.filter((b) => b.kind === 'brace');
      const prisms = lay.prisms.filter((q) => q.kind === 'brace');
      expect(k === 'corner' ? prisms : boxes).toHaveLength(n);
      expect(k === 'corner' ? boxes : prisms).toHaveLength(0);
      if (k === 'dowel') expect(boxes.every((b) => b.round === true)).toBe(true);
    }
  });
  it('a corner prism is a right triangle with the legs given, in the corner of the inside', () => {
    const p = pa([{ kind: 'corner', count: 1, size: 0.1 }]);
    const v = L.computeBuild(p);
    const g = v.bands[0]!.cabinets[0]!.geometry;
    const q = D.layout3d(v, p).prisms.find((x) => x.kind === 'brace')!;
    const [c0, , a, b] = q.points;
    expect(Math.hypot(a![0] - c0![0], a![2] - c0![2])).toBeCloseTo(0.1, 12);
    expect(Math.hypot(b![0] - c0![0], b![2] - c0![2])).toBeCloseTo(0.1, 12);
    expect((a![0] - c0![0]) * (b![0] - c0![0]) + (a![2] - c0![2]) * (b![2] - c0![2])).toBeCloseTo(0, 12);
    expect(q.points[4]![1] - q.points[0]![1]).toBeCloseTo(g.hI, 12);
    // a point inside the triangle is solid, one past the hypotenuse is air
    const at = (f: number): [number, number, number] => [c0![0] + (a![0] - c0![0]) * f + (b![0] - c0![0]) * f, c0![1] + g.hI / 2, c0![2] + (a![2] - c0![2]) * f + (b![2] - c0![2]) * f];
    expect(D.inPrism(q, at(0.3))).toBe(true);
    expect(D.inPrism(q, at(0.6))).toBe(false);
  });
  it('a dowel is round: a point in its square corner is air', () => {
    const p = pa([{ kind: 'dowel', count: 1, size: 0.04 }]);
    const bar = D.layout3d(L.computeBuild(p), p).boxes.find((b) => b.kind === 'brace')!;
    expect(bar.size.slice(1)).toEqual([0.04, 0.04]);
    const [x, y, z] = bar.center;
    expect(D.inBox(bar, [x, y + 0.015, z])).toBe(true);
    expect(D.inBox(bar, [x, y + 0.017, z + 0.017])).toBe(false);
  });
});

describe('editable sizes', () => {
  it('each kind takes its own size in its air, cut list and parts list; out of range is clamped', () => {
    const w = 0.4, h = 0.6, d = 0.5;
    expect(P.extraBracesVolume([{ kind: 'rib', count: 2, size: 0.08 }], w, h, d, T)).toBeCloseTo(2 * 0.08 * T * h, 15);
    expect(P.extraBracesVolume([{ kind: 'shelf', count: 1, size: 0.3 }], w, h, d, T, 0.2)).toBeCloseTo(w * 0.3 * T * 0.7, 15);
    expect(P.extraBracePanels([{ kind: 'block', count: 1, size: 0.07 }], w, h, d)).toEqual([{ name: 'Block brace', l: 0.07, w: 0.07, qty: 1 }]);
    expect(B.sanitizeExtraBraces([{ kind: 'dowel', count: 1, size: 1 }]).extraBraces![0]!.size).toBe(P.BRACE_SIZES.dowel.max);
    expect(B.sanitizeExtraBraces([{ kind: 'dowel', count: 1 }]).extraBraces![0]!.size).toBeUndefined();
    const v = L.computeBuild(pa([{ kind: 'dowel', count: 2, size: 0.032 }]));
    expect(v.bom.find((x) => x.item.startsWith('Dowel or rod'))!.item).toContain('32');
  });
  it('a tapered box is built without them, and says so', () => {
    const t = band(pa([{ kind: 'dowel', count: 2 }], 'none', 'tower'));
    expect(t.cabinets[0]!.extraBraces).toBeUndefined();
    expect(t.warnings.some((w) => w.includes('built without them'))).toBe(true);
    expect(band(pa()).warnings.some((w) => w.includes('built without them'))).toBe(false);
  });
});

describe('the Brief', () => {
  it('reads the kinds, counts and sizes, and refuses junk', () => {
    const e: string[] = [];
    expect(BR.validateBuild({ extraBraces: [{ kind: 'dowel', count: 4, size: 30 }, { kind: 'shelf', count: 1, size: 40 }] }, 'build', e)).toEqual({ extraBraces: [{ kind: 'dowel', count: 4, size: 0.03 }, { kind: 'shelf', count: 1, size: 0.4 }] });
    expect(e).toEqual([]);
    const bad: string[] = [];
    BR.validateBuild({ extraBraces: [{ kind: 'strut', count: 1 }, { kind: 'rib', count: 99 }, { kind: 'block', count: 1 }, { kind: 'block', count: 2 }] }, 'build', bad);
    expect(bad).toHaveLength(3);
    expect(JSON.stringify(BR.buildSchema())).toContain('extraBraces');
    expect(BR.optionalBuild()).toContain('"extraBraces"');
    expect(BR.WORDS_TO_SETTINGS).toContain('"dowel"');
  });
});

describe('the car and home speaker pages take them too', () => {
  it('a car box', () => {
    const car = C.sanitizeCar({ ...C.DEFAULT_CAR, build: { ...C.DEFAULT_CAR.build, extraBraces: [{ kind: 'rib', count: 2 }] } });
    const cab = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car })).bands[0]!.cabinets[0]!;
    expect(cab.panels.find((x) => x.name === 'Rib brace')).toMatchObject({ l: cab.geometry.hI, w: P.RIB_W, qty: 2 });
    // the box grows by the ribs' air and keeps its designed air
    const none = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar({ ...C.DEFAULT_CAR }) })).bands[0]!.cabinets[0]!.geometry;
    const g = cab.geometry;
    expect(g.wI * g.hI * g.dI - none.wI * none.hI * none.dI).toBeCloseTo(2 * P.extraBraceVolume('rib', g.wI, g.hI, g.dI, T), 6);
  });
  it('a home speaker', () => {
    const sp = LS.sanitizeLoudspeaker({ extraBraces: [{ kind: 'corner', count: 4 }] });
    const cab = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp })).bands[0]!.cabinets[0]!;
    expect(cab.panels.find((x) => x.name === 'Corner brace (triangle)')).toMatchObject({ l: cab.geometry.hI, qty: 4 });
    const none = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: LS.sanitizeLoudspeaker({}) })).bands[0]!.cabinets[0]!;
    expect(cab.geometry.dI).toBeGreaterThan(none.geometry.dI);
  });
});
