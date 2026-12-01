// 1.49: resizing a box by a face: the air is held, the locked dimensions stay, every shape that has proportions.
import { describe, expect, it } from 'vitest';
import * as C from '../src/carsub';
import * as L from '../src/buildlist';
import * as M from '../src/model';
import * as R from '../src/resize';
import { faceOut } from '../src/Scene3D';
import * as S from '../src/system';

const proj = (design: Partial<M.Design> = {}, build: Record<string, unknown> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 1, type: 'sealed', volumeL: 60, ...design }), build }] });
const cab = (p: S.Project) => L.computeBuild(p).bands[0]!.cabinets[0]!;
/** Drag: set `dim` to `to` inside with the locks, rebuild, and return the new cabinet (or the refusal). */
const drag = (p: S.Project, dim: R.Dim, to: number, lock: R.Dim[] = []) => {
  const c = cab(p);
  const next = R.holdAir(R.sizeOf(c).inside, dim, to, lock);
  if (!next) return null;
  const r = R.withSize(p, 0, c, next);
  return 'why' in r ? r.why : cab(r.project);
};

describe('holdAir', () => {
  it('sets the dimension, keeps the locked ones, scales the free ones alike, and holds the product', () => {
    const cur = { w: 0.3, h: 0.5, d: 0.2 };
    const a = R.holdAir(cur, 'h', 0.6, [])!;
    expect(a.h).toBe(0.6);
    expect(a.w * a.h * a.d).toBeCloseTo(0.03, 15);
    expect(a.w / a.d).toBeCloseTo(1.5, 12);
    const b = R.holdAir(cur, 'h', 0.6, ['w'])!;
    expect(b.w).toBe(0.3);
    expect(b.d).toBeCloseTo(0.03 / (0.3 * 0.6), 15);
  });
  it('refuses when nothing is free, or a size of nothing', () => {
    expect(R.holdAir({ w: 1, h: 1, d: 1 }, 'h', 2, ['w', 'd'])).toBeNull();
    expect(R.holdAir({ w: 1, h: 1, d: 1 }, 'h', 0, [])).toBeNull();
  });
});

describe('resizing a box', () => {
  it('a PA box: the height goes where it was dragged, the air stays, width and depth shrink together', () => {
    const p = proj();
    const before = cab(p);
    const c = drag(p, 'h', before.geometry.hI + 0.1) as L.Cabinet;
    expect(c.geometry.hI).toBeCloseTo(before.geometry.hI + 0.1, 9);
    expect(c.geometry.netM3).toBeCloseTo(before.geometry.netM3, 9);
    expect(c.geometry.wI / c.geometry.dI).toBeCloseTo(before.geometry.wI / before.geometry.dI, 9);
  });
  it('a locked width never moves; the depth gives', () => {
    const p = proj();
    const before = cab(p);
    const c = drag(p, 'h', before.geometry.hI + 0.1, ['w']) as L.Cabinet;
    expect(c.geometry.wI).toBeCloseTo(before.geometry.wI, 9);
    expect(c.geometry.dI).toBeLessThan(before.geometry.dI);
    expect(c.geometry.netM3).toBeCloseTo(before.geometry.netM3, 9);
  });
  it('with bracing the locked side stays within a millimetre (the braces take a little more or less air)', () => {
    const p = proj({}, { brace: 'window' });
    const before = cab(p);
    const c = drag(p, 'd', before.geometry.dI * 1.5, ['w']) as L.Cabinet;
    expect(Math.abs(c.geometry.wI - before.geometry.wI)).toBeLessThan(0.001);
    expect(c.geometry.netM3).toBeCloseTo(before.geometry.netM3, 9);
  });
  it('a port sized for air speed changes with the shape: the depth still lands where it was put, the locked width stays', () => {
    const p = S.sanitizeProject(S.DEFAULT_PROJECT);
    const c = cab(p);
    const to = R.sizeOf(c).inside.d + 0.076;
    for (const lock of [[], ['w']] as R.Dim[][]) {
      const r = R.resizeProject(p, 0, c, 'd', to, lock);
      const got = R.sizeOf(cab((r as { project: S.Project }).project)).inside;
      expect(Math.abs(got.d - to)).toBeLessThan(1e-4);
      if (lock.length) expect(Math.abs(got.w - R.sizeOf(c).inside.w)).toBeLessThan(1e-4);
    }
    expect(R.resizeProject(p, 0, c, 'd', to, ['w', 'h'])).toEqual({ why: expect.stringMatching(/Unlock a dimension/) });
  });
  it('a shape too long and thin is refused with a reason', () => {
    const p = proj();
    expect(drag(p, 'h', 30)).toMatch(/too long and thin/);
  });
  it('a car wedge: the depth along the bottom moves, the slope ratio is kept, the air held', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar({ ...C.DEFAULT_CAR, shape: 'wedge', taper: 0.5 }) });
    const before = cab(p);
    const c = drag(p, 'd', before.wedge!.dBottomI + 0.05) as L.Cabinet;
    expect(c.wedge!.dBottomI).toBeCloseTo(before.wedge!.dBottomI + 0.05, 9);
    expect(c.wedge!.dTopI / c.wedge!.dBottomI).toBeCloseTo(0.5, 9);
    expect(c.wedge!.netM3).toBeCloseTo(before.wedge!.netM3, 9);
  });
  it('a tapered tower: the wide end moves, the taper is kept, the air held', () => {
    const p = proj({}, { shape: 'tower' });
    const before = cab(p);
    const c = drag(p, 'w', before.taper!.wideI * 1.2) as L.Cabinet;
    expect(c.taper!.wideI).toBeCloseTo(before.taper!.wideI * 1.2, 9);
    expect(c.taper!.netM3).toBeCloseTo(before.taper!.netM3, 9);
  });
  it('a home speaker: the baffle is resized (its outside), and the depth follows from the air', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker' });
    const before = cab(p);
    const c = drag(p, 'w', before.geometry.wI + 0.04) as L.Cabinet;
    expect(c.geometry.wI).toBeCloseTo(before.geometry.wI + 0.04, 9);
    expect(c.geometry.netM3).toBeCloseTo(before.geometry.netM3, 6);
    expect(c.geometry.dI).toBeLessThan(before.geometry.dI);
  });
  it('a speaker baffle out of its range is refused', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker' });
    expect(drag(p, 'w', 2)).toMatch(/the baffle can be/);
  });
  it('a horn or a line sets its own size: no face drag', () => {
    const horn = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, type: 'horn' }) }] });
    const hc = cab(horn);
    expect(R.resizeWhy(hc)).toMatch(/horn or line/);
    expect(R.resizeWhy(cab(proj()))).toBeUndefined();
  });
});

describe('the face handle', () => {
  it('each face moves its own dimension, out of the box positive', () => {
    expect(R.dimOfFace('front')).toBe('d');
    expect(R.dimOfFace('back')).toBe('d');
    expect(R.dimOfFace('top')).toBe('h');
    expect(R.dimOfFace('bottom')).toBe('h');
    expect(R.dimOfFace('left')).toBe('w');
    expect(R.dimOfFace('right')).toBe('w');
    const d = { x: 0.1, y: 0.2, z: 0.3 };
    expect([faceOut('front', d), faceOut('back', d), faceOut('top', d), faceOut('bottom', d), faceOut('right', d), faceOut('left', d)]).toEqual([0.3, -0.3, 0.2, -0.2, 0.1, -0.1]);
  });
});
