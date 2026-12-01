// 1.47: ports on any wall, placed by hand: the build, the warnings, the cut list and the 3D view.
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as C from '../src/carsub';
import { withPortAt } from '../src/braceedit';
import * as L from '../src/buildlist';
import { inTube, layout3d } from '../src/layout3d';
import * as M from '../src/model';
import { parseProjectFile, serializeProject } from '../src/projectfile';
import * as S from '../src/system';
import * as W from '../src/walls';

const T = 0.018;
const proj = (design: Partial<M.Design>, build: Record<string, unknown> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 1, type: 'ported', volumeL: 60, tuneHz: 35, ...design }), build }] });
const on = (wall: B.PortOffset['wall'], dxCm = 0, dyCm = 0): Record<string, unknown> => ({ portAt: [{ ...(wall ? { wall } : {}), dxCm, dyCm }] });
const band = (p: S.Project) => L.computeBuild(p).bands[0]!;
const cab = (p: S.Project) => band(p).cabinets[0]!;
const portsOn = (c: L.Cabinet) => L.wallsWithHoles(c).flatMap((x) => x.holes.filter((h) => h.kind === 'port').map((h) => ({ wall: x.wall, h })));

describe('a port on another wall', () => {
  it('no wall, or its own wall, leaves it where 1.46 put it', () => {
    const base = portsOn(cab(proj({})));
    expect(base.map((x) => x.wall)).toEqual(['front']);
    for (const build of [on(undefined), on('front')]) {
      const x = portsOn(cab(proj({}, build)))[0]!;
      expect(x.wall).toBe('front');
      expect(x.h.cx).toBeCloseTo(base[0]!.h.cx, 12);
      expect(x.h.cy).toBeCloseTo(base[0]!.h.cy, 12);
    }
  });

  it('on the top it leaves the front and lands centred on the top, the drivers staying put', () => {
    const before = cab(proj({}));
    const c = cab(proj({}, on('top')));
    const f = W.wallFrames(c, T).top!;
    const x = portsOn(c);
    expect(x.map((y) => y.wall)).toEqual(['top']);
    expect(x[0]!.h.cx).toBeCloseTo(f.w / 2, 12);
    expect(x[0]!.h.cy).toBeCloseTo(f.h / 2, 12);
    expect(x[0]!.h.pk).toBe(0);
    expect(L.holePositions(c).filter((h) => h.kind === 'driver')).toEqual(L.holePositions(before).filter((h) => h.kind === 'driver'));
  });

  it('an offset there moves it, held a wall thickness inside the wall', () => {
    const c = cab(proj({}, on('left', 5, -3)));
    const f = W.wallFrames(c, T).left!;
    const h = c.wallHoles!.left![0]!;
    expect(h.cx).toBeCloseTo(f.w / 2 + 0.05, 12);
    expect(h.cy).toBeCloseTo(f.h / 2 - 0.03, 12);
    expect(h.at).toEqual({ dx: expect.closeTo(0.05, 12), dy: expect.closeTo(-0.03, 12) });
    const far = cab(proj({}, on('left', 400, 0))).wallHoles!.left![0]!;
    expect(far.cx).toBeCloseTo(f.w - T - far.diameterM / 2, 9);
    expect(far.cy).toBeCloseTo(f.h / 2, 9);
  });

  it('with two ports, only the one named moves; the other keeps its place on the front', () => {
    const two = (build: Record<string, unknown> = {}): S.Project => S.sanitizeProject({ ...proj({}, build), bands: [{ ...proj({}, build).bands[0]!, count: 2, perBox: 2 }] });
    const before = portsOn(cab(two()));
    expect(before).toHaveLength(2);
    const after = portsOn(cab(two({ portAt: [{ dxCm: 0, dyCm: 0 }, { wall: 'top', dxCm: 0, dyCm: 0 }] })));
    expect(after.map((x) => [x.wall, x.h.pk])).toEqual([['front', 0], ['top', 1]]);
    expect(after[0]!.h.cx).toBeCloseTo(before[0]!.h.cx, 12);
  });

  it('a slot built against its wall stays on it, with a warning', () => {
    const b = band(proj({ portShape: 'rect', portOnWall: true }, on('top')));
    expect(portsOn(b.cabinets[0]!).map((x) => x.wall)).toEqual(['front']);
    expect(b.warnings.some((w) => /slot built against its wall, so it stays on the front/.test(w))).toBe(true);
  });

  it('a port longer than the box is deep behind its wall is warned; one that fits is not', () => {
    const deep = (tuneHz: number) => band(proj({ volumeL: 30, tuneHz, portDiameterCm: 15 }, on('left')));
    const long = deep(25);
    const c = long.cabinets[0]!;
    const room = L.depthBehind(c, W.wallFrames(c, T).left!);
    expect(room).toBeCloseTo(c.geometry.wI, 12);
    expect(long.ports[0]!.lengthM).toBeGreaterThan(room);
    expect(long.warnings.some((w) => /port 1 is .* long, but the box is only .* deep behind the left wall/.test(w))).toBe(true);
    const short = deep(35);
    expect(short.ports[0]!.lengthM).toBeLessThan(room);
    expect(short.warnings.some((w) => /deep behind the left wall/.test(w))).toBe(false);
  });

  it('how deep the box is behind each wall', () => {
    const c = cab(proj({}));
    const fs = W.wallFrames(c, T);
    const g = c.geometry;
    expect(L.depthBehind(c, fs.top!)).toBe(g.hI);
    expect(L.depthBehind(c, fs.right!)).toBe(g.wI);
    expect(L.depthBehind(c, fs.front!)).toBe(g.dI);
  });

  it('near an edge of the wall it is on, the gap is warned', () => {
    const b = band(proj({}, on('top', 0, 400)));
    // held at the edge: its opening ends at the inside of the wall
    expect(b.warnings.some((w) => /port 1 \(top wall\) is 0 mm from the edge of the inside/.test(w))).toBe(true);
  });

  it('the cut list notes it on its panel', () => {
    const v = L.computeBuild(proj({}, on('top')));
    expect(v.cutList.find((r) => /^Top/.test(r.part))!.note).toMatch(/the top: 1 port hole/);
  });

  it('to the back wall: in the back with its number, its tube running forward', () => {
    const p = proj({}, on('back'));
    const c = cab(p);
    expect(L.frontPortCount(c)).toBe(0);
    expect(c.rearHoles![0]!.pk).toBe(0);
    const tube = layout3d(L.computeBuild(p), p).tubes.find((t) => t.port)!;
    expect(tube.forward).toBe(true);
    expect(tube.port!.wall).toBe('back');
    // moved there with an offset: it moves by it once
    const off = cab(proj({}, on('back', 4, 0))).rearHoles![0]!;
    expect(off.cx - c.rearHoles![0]!.cx).toBeCloseTo(0.04, 12);
    expect(L.holePositions(cab(proj({}, on('back', 4, 0))), true)[0]!.cx).toBeCloseTo(off.cx, 12);
  });
});

describe('the 3D view', () => {
  it("a port on the top: its tube runs down from the top's outer face, its handle across and down the top", () => {
    const p = proj({}, on('top'));
    const c = cab(p);
    const tube = layout3d(L.computeBuild(p), p).tubes.find((t) => t.port)!;
    const f = W.wallFrames(c, T).top!;
    expect(tube.dir!.map((x) => x + 0)).toEqual([0, -1, 0]);
    expect(tube.across).toEqual(f.eu);
    expect(tube.center[1]).toBeCloseTo(c.geometry.hO, 12);
    expect(tube.port).toMatchObject({ k: 0, wall: 'top', eu: f.eu, ev: f.ev });
    expect(tube.port!.walls).toEqual(expect.arrayContaining(['front', 'back', 'left']));
    // a point just below the opening is in the tube, one beside it is not
    expect(inTube(tube, [tube.center[0], tube.center[1] - 0.05, tube.center[2]])).toBe(true);
    expect(inTube(tube, [tube.center[0] + tube.radius + 0.01, tube.center[1] - 0.05, tube.center[2]])).toBe(false);
    expect(inTube(tube, [tube.center[0], tube.center[1] + 0.01, tube.center[2]])).toBe(false);
  });

  it('a port facing down and one on a sloping wedge baffle have their wall\'s axes, so they drag along it', () => {
    const down = proj({ layout: { ...M.DEFAULT_DESIGN.layout, facing: 'down' } });
    const r = layout3d(L.computeBuild(down), down).tubes.find((t) => t.port)!.port!;
    expect(r.wall).toBe('bottom');
    expect(r.ev).toEqual([0, 0, -1]);
    const wp = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar({ ...C.DEFAULT_CAR, shape: 'wedge', taper: 0.5, design: M.sanitize({ ...C.DEFAULT_CAR.design, type: 'ported', tuneHz: 35 }) }) });
    const c = L.computeBuild(wp).bands[0]!.cabinets[0]!;
    expect(c.wedge).toBeDefined();
    const t = layout3d(L.computeBuild(wp), wp).tubes.find((x) => x.port)!;
    expect(t.port!.wall).toBe('front');
    expect(t.port!.ev).toEqual(W.wallFrames(c, T).front!.ev);
    expect(Math.abs(t.port!.ev[2])).toBeGreaterThan(0);
  });

  it('a slot slides one way and cannot change wall', () => {
    const p = proj({ portShape: 'rect', portOnWall: true });
    const r = layout3d(L.computeBuild(p), p).tubes.find((t) => t.port)!.port!;
    expect(r.slide).toBe('x');
    expect(r.walls).toEqual([]);
  });
});

describe('stored', () => {
  it('a known wall is kept, an unknown one dropped', () => {
    expect(B.sanitizePortAt([{ wall: 'top', dxCm: 1, dyCm: 2 }]).portAt).toEqual([{ wall: 'top', dxCm: 1, dyCm: 2 }]);
    expect(B.sanitizePortAt([{ wall: 'roof', dxCm: 1, dyCm: 2 }]).portAt).toEqual([{ dxCm: 1, dyCm: 2 }]);
  });
  it('withPortAt stores the wall; the others keep theirs', () => {
    const p = withPortAt(proj({}), 0, { k: 1, n: 2, wall: 'left', dxCm: 3, dyCm: 0 });
    expect(p.bands[0]!.build.portAt).toEqual([{ dxCm: 0, dyCm: 0 }, { wall: 'left', dxCm: 3, dyCm: 0 }]);
  });
  it('a saved project keeps a port on another wall', () => {
    const p = proj({}, on('right', 2, 1));
    const r = parseProjectFile(serializeProject(p));
    expect(r.ok && r.project!.bands[0]!.build.portAt).toEqual([{ wall: 'right', dxCm: 2, dyCm: 1 }]);
  });
});
