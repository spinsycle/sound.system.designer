// 1.26: front ports moved by hand. The offset reaches every reader of the holes (3D, drawings, outer baffle), is held inside the baffle,
// a slot along a wall only slides along it, and a moved port too close to a wall or a driver is warned about.
import { describe, expect, it } from 'vitest';
import * as B from '../src/buildlist';
import { withPortAt } from '../src/braceedit';
import { sanitizeBuild } from '../src/build';
import * as C from '../src/carsub';
import * as D from '../src/layout3d';
import * as L from '../src/loudspeaker';
import * as M from '../src/model';
import * as S from '../src/system';
import * as X from '../src/export';

const pa = (design: Partial<M.Design> = {}, build: Record<string, unknown> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: { ...M.DEFAULT_DESIGN, driverClass: 2, type: 'ported', volumeL: 150, tuneHz: 40, portAuto: false, portDiameterCm: 10, ...design }, build }] });
const cab = (p: S.Project): B.Cabinet => B.computeBuild(p).bands[0]!.cabinets[0]!;
const ports = (c: B.Cabinet): B.HolePos[] => B.holePositions(c).filter((h) => h.kind === 'port');
const warns = (p: S.Project): string[] => B.computeBuild(p).warnings;

describe('a moved port', () => {
  const base = pa();
  const auto = ports(cab(base))[0]!;

  it('moves by its offset in every reader of the holes', () => {
    const p = pa({}, { portAt: [{ dxCm: 5, dyCm: -3 }] });
    const c = cab(p);
    const at = ports(c)[0]!;
    expect(at.cx - auto.cx).toBeCloseTo(0.05, 12);
    expect(at.cy - auto.cy).toBeCloseTo(-0.03, 12);
    // the 3D tube, the baffle drawing and the drivers stay where they were
    const tube = D.layout3d(B.computeBuild(p), p).tubes[0]!;
    const tube0 = D.layout3d(B.computeBuild(base), base).tubes[0]!;
    expect(tube.center[0] - tube0.center[0]).toBeCloseTo(0.05, 12);
    expect(tube.center[1] - tube0.center[1]).toBeCloseTo(0.03, 12);
    expect(X.baffleSvg(c, 'x', 'mm')).not.toBe(X.baffleSvg(cab(base), 'x', 'mm'));
    expect(B.holePositions(c).filter((h) => h.kind === 'driver')).toEqual(B.holePositions(cab(base)).filter((h) => h.kind === 'driver'));
    // the tube reports where it landed, for the 3D view
    expect(tube.port).toMatchObject({ k: 0, wall: 'front', dx: expect.closeTo(0.05, 12), dy: expect.closeTo(-0.03, 12) });
  });

  it('is held a wall thickness in from the edge, and the 3D view reports where it landed', () => {
    const p = pa({}, { portAt: [{ dxCm: 500, dyCm: 500 }] });
    const c = cab(p);
    const { w, h, t } = B.baffleSize(c);
    const at = ports(c)[0]!;
    expect(at.cx).toBeCloseTo(w - t - at.w / 2, 12);
    expect(at.cy).toBeCloseTo(h - t - at.h / 2, 12);
    const left = ports(cab(pa({}, { portAt: [{ dxCm: -500, dyCm: -500 }] })))[0]!;
    expect(left.cx).toBeCloseTo(t + left.w / 2, 12);
    expect(left.cy).toBeCloseTo(t + left.h / 2, 12);
    const tube = D.layout3d(B.computeBuild(p), p).tubes[0]!;
    expect(tube.port!.dx).toBeCloseTo(at.cx - auto.cx, 12);
    expect(tube.port!.dy).toBeCloseTo(at.cy - auto.cy, 12);
  });

  it('the edge is the wall thickness (18 mm here); a baffle facing down is as tall as the box is deep', () => {
    expect(B.baffleSize(cab(pa())).t).toBeCloseTo(0.018, 12);
    const down = pa({ layout: { ...M.DEFAULT_DESIGN.layout, facing: 'down' } }, { portAt: [{ dxCm: 0, dyCm: 500 }] });
    const c = cab(down);
    expect(c.facing).toBe('down');
    const at = ports(c)[0]!;
    expect(at.cy).toBeCloseTo(c.geometry.dO - 0.018 - at.h / 2, 12);
    expect(D.layout3d(B.computeBuild(down), down).tubes[0]!.port!.wall).toBe('bottom');
  });

  it('the second of two ports moves by the second offset, the first by the first', () => {
    const two = (build: Record<string, unknown> = {}): S.Project => S.sanitizeProject({ ...pa({}, build), bands: [{ ...pa({}, build).bands[0]!, count: 2, perBox: 2 }] });
    const before = ports(cab(two()));
    expect(before).toHaveLength(2);
    const after = ports(cab(two({ portAt: [{ dxCm: 0, dyCm: 0 }, { dxCm: 3, dyCm: 0 }] })));
    expect(after[0]!.cx).toBeCloseTo(before[0]!.cx, 12);
    expect(after[1]!.cx - before[1]!.cx).toBeCloseTo(0.03, 12);
  });

  it('a slot standing along a side wall only slides up and down', () => {
    const slot = { portShape: 'rect' as const, portOnWall: true, portWidthCm: 5, portHeightCm: 20, portOrient: 'vertical' as const };
    const before = ports(cab(pa(slot)))[0]!;
    const after = ports(cab(pa(slot, { portAt: [{ dxCm: 4, dyCm: -3 }] })))[0]!;
    expect(after.cx).toBeCloseTo(before.cx, 12);
    expect(after.cy - before.cy).toBeCloseTo(-0.03, 12);
  });

  it('a slot along the bottom wall only slides across', () => {
    const slot = { portShape: 'rect' as const, portOnWall: true, portWidthCm: 20, portHeightCm: 5, portOrient: 'horizontal' as const };
    const before = ports(cab(pa(slot)))[0]!;
    const after = ports(cab(pa(slot, { portAt: [{ dxCm: 4, dyCm: -10 }] })))[0]!;
    expect(after.cy).toBeCloseTo(before.cy, 12);
    expect(after.cx - before.cx).toBeCloseTo(0.04, 12);
    const p = pa(slot);
    expect(D.layout3d(B.computeBuild(p), p).tubes[0]!.port!.slide).toBe('x');
  });

  it('an offset only for the ports it names; the others keep their place', () => {
    expect(ports(cab(pa({}, { portAt: [{ dxCm: 0, dyCm: 0 }] })))[0]).toEqual(auto);
  });
});

describe('too close', () => {
  const c0 = cab(pa());
  const auto = ports(c0)[0]!;
  const { h, t } = B.baffleSize(c0);
  const size = auto.w;
  /** The offset down that leaves `f` port sizes between the port and the inside of the bottom wall. */
  const toBottom = (f: number): number => (h - t - auto.h / 2 - f * size - auto.cy) * 100;

  it('no warning for the ports the app places', () => {
    expect(warns(pa()).some((w) => w.includes('restricts the flow'))).toBe(false);
  });

  it('a port 0.9 of its size from the bottom wall is warned; 1.1 is not', () => {
    const near = warns(pa({}, { portAt: [{ dxCm: 0, dyCm: toBottom(0.9) }] }));
    expect(near.some((w) => w.includes('port 1') && w.includes('bottom wall'))).toBe(true);
    const far = warns(pa({}, { portAt: [{ dxCm: 0, dyCm: toBottom(1.1) }] }));
    expect(far.some((w) => w.includes('bottom wall'))).toBe(false);
  });

  it('a port moved onto the driver is warned as overlapping', () => {
    const d = B.holePositions(c0).find((x) => x.kind === 'driver')!;
    const w = warns(pa({}, { portAt: [{ dxCm: (d.cx - auto.cx) * 100, dyCm: (d.cy - auto.cy) * 100 }] }));
    expect(w.some((x) => x.includes('overlaps a driver hole'))).toBe(true);
  });

  it('a port 0.9 of its size from a driver hole is warned; 1.1 is not', () => {
    const d = B.holePositions(c0).find((x) => x.kind === 'driver')!;
    // straight below the driver's centre, `f` port sizes clear of its hole
    const below = (f: number): number => (d.cy + d.r + f * size + auto.r - auto.cy) * 100;
    const move = (f: number): S.Project => pa({}, { portAt: [{ dxCm: (d.cx - auto.cx) * 100, dyCm: below(f) }] });
    expect(warns(move(0.9)).some((w) => w.includes('from a driver hole'))).toBe(true);
    expect(warns(move(1.1)).some((w) => w.includes('from a driver hole'))).toBe(false);
  });

  it('a slot is not warned about the wall it lies along', () => {
    const slot = { portShape: 'rect' as const, portOnWall: true, portWidthCm: 20, portHeightCm: 5, portOrient: 'horizontal' as const };
    expect(warns(pa(slot, { portAt: [{ dxCm: 0.1, dyCm: 0 }] })).some((w) => w.includes('bottom wall'))).toBe(false);
  });
});

describe('storing it', () => {
  it('the sanitizer keeps one to twenty offsets of two numbers within 5 m', () => {
    expect(sanitizeBuild({ portAt: [{ dxCm: 1, dyCm: -2 }] }).portAt).toEqual([{ dxCm: 1, dyCm: -2 }]);
    for (const bad of [[], [{ dxCm: 1 }], [{ dxCm: 501, dyCm: 0 }], [{ dxCm: Number.NaN, dyCm: 0 }], 'x', Array(21).fill({ dxCm: 0, dyCm: 0 })]) expect(sanitizeBuild({ portAt: bad }).portAt).toBeUndefined();
    expect(L.sanitizeLoudspeaker({ ...L.defaultSpeaker('two-way'), portAt: [{ dxCm: 2, dyCm: 0 }] }).portAt).toEqual([{ dxCm: 2, dyCm: 0 }]);
  });

  it('withPortAt sets one port of n, keeps the others, clears with undefined', () => {
    const p = withPortAt(pa(), 0, { k: 1, n: 2, dxCm: 3, dyCm: 4 });
    expect(p.bands[0]!.build.portAt).toEqual([{ dxCm: 0, dyCm: 0 }, { dxCm: 3, dyCm: 4 }]);
    const q = withPortAt(p, 0, { k: 0, n: 2, dxCm: -1, dyCm: 0 });
    expect(q.bands[0]!.build.portAt).toEqual([{ dxCm: -1, dyCm: 0 }, { dxCm: 3, dyCm: 4 }]);
    expect('portAt' in withPortAt(q, 0, undefined).bands[0]!.build).toBe(false);
    expect(withPortAt(pa(), 0, { k: 2, n: 1, dxCm: 1, dyCm: 1 }).bands[0]!.build.portAt).toHaveLength(3);
  });

  it('a home speaker and a car box take it', () => {
    const s = L.defaultSpeaker('two-way');
    s.slots[0]!.design.type = 'ported';
    s.slots[0]!.design.tuneHz = 50;
    s.slots[0]!.design.portDiameterCm = 4;
    s.slots[0]!.design.portAuto = false;
    const sp = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: L.sanitizeLoudspeaker(s) });
    const before = ports(cab(sp))[0]!;
    const after = ports(cab(withPortAt(sp, 0, { k: 0, n: 1, dxCm: 1, dyCm: 0 })))[0]!;
    expect(after.cx - before.cx).toBeCloseTo(0.01, 12);
    const car = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: { ...C.DEFAULT_CAR, design: { ...C.DEFAULT_CAR.design, type: 'ported', tuneHz: 35, portAuto: false } } });
    const cb = ports(cab(car))[0];
    expect(cb).toBeDefined();
    const ca = ports(cab(withPortAt(car, 0, { k: 0, n: 1, dxCm: -2, dyCm: 0 })))[0]!;
    expect(ca.cx - cb!.cx).toBeCloseTo(-0.02, 12);
  });
});
