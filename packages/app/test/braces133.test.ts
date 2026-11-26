// 1.33: more brace types (shelf, dowel, rib, corner, block, magnet support), mixed with the window braces.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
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
  it('every kind draws its count', () => {
    for (const k of P.EXTRA_BRACES.map((b) => b.id)) {
      const n = k === 'magnet' ? 1 : 3;
      const p = pa([{ kind: k, count: n }]);
      const lay = D.layout3d(L.computeBuild(p), p);
      expect(lay.boxes.filter((b) => b.kind === 'brace')).toHaveLength(n);
    }
  });
  it('a tapered box is built without them, and says so', () => {
    const t = band(pa(mix, 'none', 'tower'));
    expect(t.cabinets[0]!.extraBraces).toBeUndefined();
    expect(t.warnings.some((w) => w.includes('built without them'))).toBe(true);
    expect(plain.warnings.some((w) => w.includes('built without them'))).toBe(false);
  });
});

describe('the car and home speaker pages take them too', () => {
  it('a car box', () => {
    const car = C.sanitizeCar({ ...C.DEFAULT_CAR, build: { ...C.DEFAULT_CAR.build, extraBraces: [{ kind: 'rib', count: 2 }] } });
    const cab = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car })).bands[0]!.cabinets[0]!;
    expect(cab.panels.find((x) => x.name === 'Rib brace')).toMatchObject({ l: cab.geometry.hI, w: P.RIB_W, qty: 2 });
  });
  it('a home speaker', () => {
    const sp = LS.sanitizeLoudspeaker({ extraBraces: [{ kind: 'corner', count: 4 }] });
    const cab = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp })).bands[0]!.cabinets[0]!;
    expect(cab.panels.find((x) => x.name === 'Corner brace (triangle)')).toMatchObject({ l: cab.geometry.hI, qty: 4 });
    const none = L.computeBuild(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: LS.sanitizeLoudspeaker({}) })).bands[0]!.cabinets[0]!;
    expect(cab.geometry.dI).toBeGreaterThan(none.geometry.dI);
  });
});
