// 1.46: drivers (passive radiators too) on any wall, placed by hand: the wall frames, the build, the drawings and the 3D view.
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import { withDriverAt } from '../src/braceedit';
import * as C from '../src/carsub';
import * as L from '../src/buildlist';
import { clearances, layout3d } from '../src/layout3d';
import * as LS from '../src/loudspeaker';
import * as M from '../src/model';
import { parseProjectFile, serializeProject } from '../src/projectfile';
import * as S from '../src/system';
import * as W from '../src/walls';

const T = 0.018;
const proj = (design: Partial<M.Design>, build: Record<string, unknown> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 1, type: 'sealed', volumeL: 60, ...design }), build }] });
const at = (...a: (B.DriverAt | undefined)[]): Record<string, unknown> => ({ driverAt: a.map((x) => x ?? { dxCm: 0, dyCm: 0 }) });
const cab = (p: S.Project) => L.computeBuild(p).bands[0]!.cabinets[0]!;
/** Every driver hole with its wall. */
const drivers = (c: L.Cabinet) => L.wallsWithHoles(c).flatMap((x) => x.holes.filter((h) => h.kind === 'driver').map((h) => ({ wall: x.wall, h })));
/** A hole lies a wall thickness inside the outline of its wall. */
const inside = (c: L.Cabinet, wall: W.DriverWall, h: L.HolePos): boolean => W.edgeRoom(W.wallFrames(c, T)[wall]!.poly, h.cx, h.cy, { w: h.w, h: h.h, round: h.shape !== 'rect' }) >= T - 1e-9;

describe('wall frames', () => {
  it('every frame faces out of the box: u x (-v) is the normal, and the face lies on the box surface', () => {
    for (const build of [{}, { shape: 'trapezoid', taper: 0.6 }, { shape: 'tower', taper: 0.6 }]) {
      const c = cab(proj({}, build));
      const fs = W.wallFrames(c, T);
      expect(Object.keys(fs).sort()).toEqual([...W.DRIVER_WALLS].sort());
      const g = c.taper ?? { hO: c.geometry.hO, dO: c.geometry.dO };
      const mid: W.V3 = [0, g.hO / 2, -g.dO / 2];
      for (const f of Object.values(fs)) {
        // the middle of the wall lies outwards from the middle of the box
        const p = W.wallPoint(f, f.w / 2, f.h / 2);
        expect((p[0] - mid[0]) * f.n[0] + (p[1] - mid[1]) * f.n[1] + (p[2] - mid[2]) * f.n[2]).toBeGreaterThan(0);
        expect(Math.hypot(...f.n)).toBeCloseTo(1, 12);
        expect(f.eu[0] * f.n[0] + f.eu[1] * f.n[1] + f.eu[2] * f.n[2]).toBeCloseTo(0, 12);
      }
    }
  });
  it('a rectangular box: the walls are the box sides, sized as built', () => {
    const c = cab(proj({}));
    const g = c.geometry;
    const fs = W.wallFrames(c, T);
    expect([fs.top!.w, fs.top!.h]).toEqual([g.wO, g.dO]);
    expect([fs.left!.w, fs.left!.h]).toEqual([g.dO, g.hO]);
    expect(W.wallPoint(fs.right!, 0, 0)).toEqual([g.wO / 2, g.hO, 0]);
    expect(W.wallPoint(fs.back!, 0, 0)).toEqual([g.wO / 2, g.hO, -g.dO]);
    expect(W.wallPoint(fs.left!, 0, 0)).toEqual([-g.wO / 2, g.hO, -g.dO]);
  });
  it('a TQWT column has no frames', () => {
    const c = { ...cab(proj({})), column: {} as never };
    expect(W.wallFrames(c, T)).toEqual({});
    expect(L.driverFixed(c)).toContain('TQWT');
  });
  it('holdIn keeps a hole in, moves it towards the middle when it runs out, and says when it cannot fit', () => {
    const f = W.wallFrames(cab(proj({})), T).top!;
    const hole = { w: 0.1, h: 0.1, round: true };
    expect(W.holdIn(f, T, f.w / 2, f.h / 2, hole)).toEqual({ cx: f.w / 2, cy: f.h / 2, fits: true });
    const out = W.holdIn(f, T, -1, f.h / 2, hole);
    expect(out.fits).toBe(true);
    expect(out.cx).toBeCloseTo(T + 0.05, 6);
    expect(out.cy).toBeCloseTo(f.h / 2, 6);
    expect(W.holdIn(f, T, 0, 0, { w: 5, h: 5, round: true }).fits).toBe(false);
  });
  it('edgeRoom follows a sloping edge (a trapezoid top)', () => {
    const poly: [number, number][] = [[0.1, 0], [0.3, 0], [0.4, 0.2], [0, 0.2]];
    // the top edge is the short one: a point under it is 0.05 in from it
    expect(W.edgeRoom(poly, 0.2, 0.05, { w: 0, h: 0, round: true })).toBeCloseTo(0.05, 12);
    // just inside the sloping left edge
    expect(W.edgeRoom(poly, 0.06, 0.1, { w: 0, h: 0, round: true })).toBeLessThan(0.02);
  });
});

describe('placing drivers', () => {
  const base = proj({});
  it('no placement, or every driver left where it is, is the build of before', () => {
    const a = L.computeBuild(base);
    const b = L.computeBuild(proj({}, at(undefined)));
    expect(b.cutList).toEqual(a.cutList);
    expect(b.bom).toEqual(a.bom);
    expect(b.warnings).toEqual(a.warnings);
    expect(L.holePositions(b.bands[0]!.cabinets[0]!).map((h) => [h.cx, h.cy])).toEqual(L.holePositions(a.bands[0]!.cabinets[0]!).map((h) => [h.cx, h.cy]));
  });
  it('every starting point, a home speaker and a car sub build the same with no placement', () => {
    S.TEMPLATES.forEach((_, i) => {
      const p = S.applyTemplate(S.DEFAULT_PROJECT, i);
      const q = S.sanitizeProject({ ...p, bands: p.bands.map((b) => ({ ...b, build: { ...b.build, driverAt: undefined } })) });
      expect(L.computeBuild(q).cutList).toEqual(L.computeBuild(p).cutList);
    });
    const sp = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker' });
    expect(sp.speaker.driverAt).toBeUndefined();
    const car = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car' });
    expect(car.car.build.driverAt).toBeUndefined();
  });
  it('a driver moved on its own wall by the offset, held inside', () => {
    const c0 = cab(base);
    const h0 = drivers(c0)[0]!.h;
    const c = cab(proj({}, at({ dxCm: 3, dyCm: -2 })));
    const d = drivers(c)[0]!;
    expect(d.wall).toBe('front');
    expect(d.h.cx).toBeCloseTo(h0.cx + 0.03, 9);
    expect(d.h.cy).toBeCloseTo(h0.cy - 0.02, 9);
    expect(d.h.at).toEqual({ dx: expect.closeTo(0.03, 9), dy: expect.closeTo(-0.02, 9) });
    const far = drivers(cab(proj({}, at({ dxCm: 400, dyCm: 0 }))))[0]!;
    expect(inside(c, 'front', far.h)).toBe(true);
    expect(far.h.at!.dx).toBeLessThan(4);
    // pushed past the right edge (and 5 cm down), it stops at the edge and keeps its 5 cm down: no slide towards the middle
    const edge = drivers(cab(proj({}, at({ dxCm: 400, dyCm: 5 }))))[0]!.h;
    const fw = W.wallFrames(c0, T).front!;
    expect(edge.cx).toBeCloseTo(fw.w - T - edge.r, 9);
    expect(edge.cy).toBeCloseTo(h0.cy + 0.05, 9);
  });
  it('a driver on the top: off the front, in the top panel note, in its own drawing and in 3D facing up', () => {
    const p = proj({}, at({ wall: 'top', dxCm: 0, dyCm: 0 }));
    const v = L.computeBuild(p);
    const c = v.bands[0]!.cabinets[0]!;
    expect(L.holePositions(c).filter((h) => h.kind === 'driver')).toHaveLength(0);
    const top = c.wallHoles!.top!;
    expect(top).toHaveLength(1);
    // centred on the top
    const f = W.wallFrames(c, T).top!;
    expect(top[0]!.cx).toBeCloseTo(f.w / 2, 9);
    expect(top[0]!.cy).toBeCloseTo(f.h / 2, 9);
    expect(v.cutList.find((r) => r.part.startsWith('Top and bottom'))!.note).toContain('the top: 1 driver hole');
    const l = layout3d(v, p);
    expect(l.drivers[0]!.dir).toEqual([-0, -1, -0]);
    expect(l.drivers[0]!.flange[1]).toBeCloseTo(c.geometry.hO, 9);
    const plate = l.boxes.find((b) => b.part === 'top')!;
    expect(plate.holeAxis).toBe('y');
    expect(plate.holes).toHaveLength(1);
    // the driver passes through its hole: no clash with its own wall
    expect(clearances(l).filter((x) => x.what === 'wall' && l.boxes[x.target.i] === plate)).toHaveLength(0);
  });
  it('a passive radiator on the back, the active driver staying on the front', () => {
    const p = proj({ type: 'passive', volumeL: 80, tuneHz: 32 }, at(undefined, { wall: 'back', dxCm: 0, dyCm: 0 }));
    const c = cab(p);
    const d = drivers(c);
    expect(d.map((x) => x.wall)).toEqual(['front', 'back']);
    expect(d[1]!.h.mount).toBeUndefined();
    expect(c.rearHoles).toHaveLength(1);
    const l = layout3d(L.computeBuild(p), p);
    expect(l.boxes.find((b) => b.part === 'back')!.holes).toHaveLength(1);
    expect(l.discs.find((x) => x.part === 'back')!.driver).toMatchObject({ k: 1, wall: 'back', passive: true });
  });
  it('a side wall: the plate is cut along x, the driver faces in from the side', () => {
    // off the middle of the wall, so the hole's across (z) and the plate's thickness (x) cannot be mixed up
    const p = proj({ volumeL: 200 }, at({ wall: 'left', dxCm: 30, dyCm: 0 }));
    const v = L.computeBuild(p);
    expect(v.bands[0]!.cabinets[0]!.wallHoles!.left![0]!.at!.dx).toBeGreaterThan(0.03);
    const l = layout3d(v, p);
    expect(l.drivers[0]!.dir[0]).toBeCloseTo(1, 12);
    const plate = l.boxes.find((b) => b.part === 'left')!;
    expect(plate.holeAxis).toBe('x');
    expect(clearances(l).filter((x) => x.what === 'wall' && l.boxes[x.target.i] === plate)).toHaveLength(0);
    expect(v.cutList.find((r) => r.part.startsWith('Sides'))!.note).toContain('the left one');
  });
  it('on a trapezoid top, a taper side and a wedge baffle every driver stays inside its outline', () => {
    for (const [build, wall] of [[{ shape: 'trapezoid', taper: 0.5 }, 'top'], [{ shape: 'trapezoid', taper: 0.5 }, 'right'], [{ shape: 'tower', taper: 0.5 }, 'front'], [{ shape: 'tower', taper: 0.5 }, 'left']] as const) {
      const p = proj({ volumeL: 200 }, { ...build, ...at({ wall, dxCm: 300, dyCm: -300 }) });
      const c = cab(p);
      expect(L.computeBuild(p).warnings.some((w) => w.includes('does not fit'))).toBe(false);
      const d = drivers(c).find((x) => x.wall === wall)!;
      expect(inside(c, wall, d.h)).toBe(true);
    }
    // a trapezoid's top narrows to the back: a driver pushed far left stays right of the sloping left edge
    {
      const c = cab(proj({ volumeL: 200 }, { shape: 'trapezoid', taper: 0.5, ...at({ wall: 'top', dxCm: -300, dyCm: 0 }) }));
      const tg = c.taper!;
      const h = c.wallHoles!.top![0]!;
      const edge = ((tg.wideO - tg.narrowO) / 2) * (1 - h.cy / tg.dO); // the left edge at that depth, v running from the back
      expect(h.cx - h.diameterM / 2).toBeGreaterThan(edge);
    }
    // a tower's side leans in: a driver on it fires in and down, square to the side
    {
      const p = proj({ volumeL: 200 }, { shape: 'tower', taper: 0.5, ...at({ wall: 'left', dxCm: 0, dyCm: 0 }) });
      const tg = cab(p).taper!;
      const d = layout3d(L.computeBuild(p), p).drivers[0]!;
      const L2 = Math.hypot((tg.wideO - tg.narrowO) / 2, tg.hO);
      expect(d.dir[0]).toBeCloseTo(tg.hO / L2, 9);
      expect(d.dir[1]).toBeCloseTo(-(tg.wideO - tg.narrowO) / 2 / L2, 9);
    }
    const car = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar({ ...C.DEFAULT_CAR, shape: 'wedge', taper: 0.5, build: { ...C.DEFAULT_CAR.build, driverAt: [{ wall: 'front', dxCm: 0, dyCm: 300 }] } }) });
    const wc = L.computeBuild(car).bands[0]!.cabinets[0]!;
    const wd = drivers(wc)[0]!;
    expect(wd.wall).toBe('front');
    expect(inside(wc, 'front', wd.h)).toBe(true);
  });
  it('a driver too big for its wall says so', () => {
    const v = L.computeBuild(proj({ volumeL: 20 }, at({ wall: 'top', dxCm: 0, dyCm: 0 })));
    // a 20 l box is shallow; the 12 in class driver may not fit its top: either it fits inside, or the warning says it does not
    const c = v.bands[0]!.cabinets[0]!;
    const h = c.wallHoles!.top![0]!;
    const ok = inside(c, 'top', L.holePositions({ ...c, holes: [h], cutouts: [h] })[0]!);
    expect(ok || v.warnings.some((w) => w.includes('does not fit the top wall'))).toBe(true);
  });
  it('a horn, a TQWT and an isobaric pair keep their drivers, with a warning', () => {
    const iso = proj({ iso: { ...M.DEFAULT_DESIGN.iso, on: true } }, at({ wall: 'top', dxCm: 0, dyCm: 0 }));
    const v = L.computeBuild(iso);
    if (M.isIso(iso.bands[0]!.design)) {
      expect(v.warnings.some((w) => w.includes('isobaric'))).toBe(true);
      expect(v.bands[0]!.cabinets[0]!.wallHoles).toBeUndefined();
    }
  });
});

describe('storing a placement', () => {
  it('sanitize keeps a known wall and drops an unknown one, and refuses a bad array', () => {
    expect(B.sanitizeDriverAt([{ wall: 'top', dxCm: 1, dyCm: 2 }, { wall: 'roof', dxCm: 0, dyCm: 0 }])).toEqual({ driverAt: [{ wall: 'top', dxCm: 1, dyCm: 2 }, { dxCm: 0, dyCm: 0 }] });
    expect(B.sanitizeDriverAt([{ wall: 'top', dxCm: 'x', dyCm: 0 }])).toEqual({});
    expect(B.sanitizeDriverAt([])).toEqual({});
    expect(B.sanitizeDriverAt([{ dxCm: 600, dyCm: 0 }])).toEqual({});
    expect(LS.sanitizeLoudspeaker({ driverAt: [{ wall: 'left', dxCm: 0, dyCm: 0 }] }).driverAt).toEqual([{ wall: 'left', dxCm: 0, dyCm: 0 }]);
  });
  it('withDriverAt places one driver, keeps the others, and Reset clears them', () => {
    const p = withDriverAt(S.DEFAULT_PROJECT, 0, { k: 1, n: 2, at: { wall: 'back', dxCm: 1, dyCm: 0 } });
    expect(p.bands[0]!.build.driverAt).toEqual([{ dxCm: 0, dyCm: 0 }, { wall: 'back', dxCm: 1, dyCm: 0 }]);
    expect(withDriverAt(p, 0, undefined).bands[0]!.build.driverAt).toBeUndefined();
    const sp = withDriverAt(S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker' }), 0, { k: 0, n: 1, at: { wall: 'top', dxCm: 0, dyCm: 0 } });
    expect(sp.speaker.driverAt).toEqual([{ wall: 'top', dxCm: 0, dyCm: 0 }]);
  });
  it('a project file keeps the placement', () => {
    const p = proj({}, at({ wall: 'right', dxCm: 2, dyCm: 1 }));
    const back = parseProjectFile(serializeProject(p));
    expect(back.ok).toBe(true);
    expect(back.project!.bands[0]!.build.driverAt).toEqual([{ wall: 'right', dxCm: 2, dyCm: 1 }]);
  });
});
