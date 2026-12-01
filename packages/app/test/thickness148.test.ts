// 1.48: a board per panel: the box's outside, the cut list, one sheet layout per board, the bill of materials, the 3D view.
import { describe, expect, it } from 'vitest';
import * as P from '@soundsystemdesigner/physics';
import * as B from '../src/build';
import * as C from '../src/carsub';
import * as L from '../src/buildlist';
import * as LS from '../src/loudspeaker';
import { layout3d } from '../src/layout3d';
import * as M from '../src/model';
import { parseProjectFile, serializeProject } from '../src/projectfile';
import * as S from '../src/system';

const proj = (build: Record<string, unknown> = {}, design: Partial<M.Design> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 1, type: 'sealed', volumeL: 60, ...design }), build }] });
const MIX: B.WallMm = { front: 25, back: 12, top: 19, bottom: 25, sides: 12, inner: 6 };
const cab = (p: S.Project) => L.computeBuild(p).bands[0]!.cabinets[0]!;
const panel = (c: L.Cabinet, name: string) => c.panels.find((x) => x.name === name)!;

describe('a board per panel on a rectangular box', () => {
  it('every panel at the wall material is the 1.47 box: the same inside, outside and cut sizes', () => {
    const a = cab(proj());
    const b = cab(proj({ wallMm: { front: 18, back: 18, top: 18, bottom: 18, sides: 18, inner: 18 } }));
    for (const k of ['wI', 'hI', 'dI', 'wO', 'hO', 'dO'] as const) expect(b.geometry[k]).toBeCloseTo(a.geometry[k], 12);
    expect(b.panels.map((x) => [x.name, x.l, x.w, x.qty])).toEqual(a.panels.map((x) => [x.name, expect.closeTo(x.l, 12), expect.closeTo(x.w, 12), x.qty]));
    expect(L.computeBuild(proj()).sheets).toBe(L.computeBuild(proj({ wallMm: { front: 18 } })).sheets);
  });

  it('the inside holds the air; the outside adds each wall its own board', () => {
    const a = cab(proj());
    const c = cab(proj({ wallMm: MIX }));
    for (const k of ['wI', 'hI', 'dI'] as const) expect(c.geometry[k]).toBeCloseTo(a.geometry[k], 12);
    expect(c.geometry.wO).toBeCloseTo(c.geometry.wI + 0.024, 12);
    expect(c.geometry.hO).toBeCloseTo(c.geometry.hI + 0.044, 12);
    expect(c.geometry.dO).toBeCloseTo(c.geometry.dI + 0.037, 12);
  });

  it('each panel is cut to fit its neighbours and carries its board; a top and bottom of different boards are two lines', () => {
    const c = cab(proj({ wallMm: MIX }));
    const g = c.geometry;
    expect(panel(c, 'Front baffle')).toMatchObject({ l: g.wO, w: g.hO, t: 0.025 });
    expect(panel(c, 'Back')).toMatchObject({ t: 0.012 });
    expect(panel(c, 'Top')).toMatchObject({ l: g.wO, w: expect.closeTo(g.dO - 0.037, 12), qty: 1, t: 0.019 });
    expect(panel(c, 'Bottom')).toMatchObject({ qty: 1, t: 0.025 });
    expect(c.panels.some((x) => x.name === 'Top and bottom')).toBe(false);
    expect(panel(c, 'Sides')).toMatchObject({ l: expect.closeTo(g.hO - 0.044, 12), w: expect.closeTo(g.dO - 0.037, 12), qty: 2, t: 0.012 });
  });

  it('braces and dividers are cut from the inner board and take its wood out of the air', () => {
    const c = cab(proj({ brace: 'single', wallMm: { inner: 6 } }, { type: 'bandpass', volumeL: 60, frontVolumeL: 30 }));
    expect(c.panels.filter((x) => x.name === 'Brace frame' || x.name === 'Divider').every((x) => x.t === 0.006)).toBe(true);
    const thick = cab(proj({ brace: 'single', wallMm: { inner: 25 } }, { type: 'bandpass', volumeL: 60, frontVolumeL: 30 }));
    expect(thick.geometry.wI * thick.geometry.hI * thick.geometry.dI).toBeGreaterThan(c.geometry.wI * c.geometry.hI * c.geometry.dI);
  });

  it('a tapered box keeps one board', () => {
    const c = cab(proj({ shape: 'trapezoid', wallMm: MIX }));
    expect(c.walls).toBeUndefined();
    expect(c.panels.every((x) => x.t === undefined)).toBe(true);
  });
});

describe('sheets per board', () => {
  it('every piece lies on a sheet of its own board; the sheets of each board are counted and bought on their own', () => {
    const v = L.computeBuild(proj({ wallMm: MIX }));
    const boards = [...new Set(v.sheetT)];
    expect(boards.sort()).toEqual([0.006, 0.012, 0.019, 0.025].filter((t) => v.sheetT.includes(t)).sort());
    expect(v.sheetT).toEqual([...v.sheetT].sort((a, b) => b - a));
    for (const p of v.pieces) {
      const row = v.cutList.find((r) => p.label === `${r.band} ${r.part}`)!;
      expect(v.sheetT[p.placement.sheet]! * 1000).toBeCloseTo(row.tMm!, 6);
    }
    const lines = v.bom.filter((b) => b.key === 'sheet');
    expect(lines.reduce((a, b) => a + b.qty, 0)).toBe(v.sheets);
    expect(new Set(lines.map((b) => b.sheet!.thicknessMm)).size).toBe(lines.length);
  });

  it('with one board the cut list does not repeat it on every line', () => {
    expect(L.computeBuild(proj()).cutList.every((r) => r.tMm === undefined && !r.note.includes('board'))).toBe(true);
  });

  it('a 1/16 in panel nests and warns as flat stock; an outer baffle of flat stock alone does not make the walls flat stock', () => {
    const v = L.computeBuild(proj({ wallMm: { back: 1.5875 } }));
    expect(v.sheetT).toContain(0.0015875);
    expect(v.warnings.some((w) => w.includes('flat stock'))).toBe(true);
    const outer = L.computeBuild(proj({ doubleBaffle: true, outerMm: 3 }));
    expect(outer.warnings.some((w) => w.includes('flat stock'))).toBe(false);
  });
});

describe('the car wedge and the home speaker', () => {
  it('a wedge with a thick bottom: the height adds the top and bottom, the bottom panel is its own board', () => {
    const car = (wallMm?: B.WallMm) => S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: C.sanitizeCar({ ...C.DEFAULT_CAR, shape: 'wedge', taper: 0.5, build: { ...C.DEFAULT_CAR.build, ...(wallMm ? { wallMm } : {}) } }) });
    const c = cab(car({ bottom: 19.05, front: 12.7, back: 15.875, top: 12.7, sides: 12.7 }));
    const w = c.wedge!;
    expect(w.hO).toBeCloseTo(w.hI + 0.0127 + 0.01905, 12);
    expect(w.wO).toBeCloseTo(w.wI + 2 * 0.0127, 12);
    expect(panel(c, 'Bottom').t).toBeCloseTo(0.01905, 12);
    expect(panel(c, 'Sides').t).toBeCloseTo(0.0127, 12);
    expect(c.outside![2]).toBeCloseTo(w.dBottomI + 0.0127 + 0.015875, 12);
    const l = layout3d(L.computeBuild(car({ bottom: 19.05, front: 12.7, back: 15.875, top: 12.7, sides: 12.7 })), car({ bottom: 19.05, front: 12.7, back: 15.875, top: 12.7, sides: 12.7 }));
    expect(l.boxes.find((b) => b.part === 'bottom')!.size[1]).toBeCloseTo(0.01905, 12);
    expect(l.boxes.find((b) => b.part === 'back')!.size[2]).toBeCloseTo(0.015875, 12);
  });

  it('a speaker: the baffle you ask for is the outside, so thicker sides leave less width inside; a tower keeps one board and says so', () => {
    const sp = (patch: Partial<LS.Loudspeaker>) => S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: LS.sanitizeLoudspeaker({ ...patch }) });
    const base = sp({});
    const c = cab(sp({ wallMm: { sides: 25, top: 12 } }));
    expect(c.geometry.wO).toBeCloseTo(base.speaker.baffleWidthCm / 100, 12);
    expect(c.geometry.wI).toBeCloseTo(base.speaker.baffleWidthCm / 100 - 0.05, 12);
    expect(c.geometry.hI).toBeCloseTo(base.speaker.baffleHeightCm / 100 - 0.012 - 0.018, 12);
    const tower = L.computeBuild(sp({ boxShape: 'tower', wallMm: { sides: 25 } }));
    expect(tower.warnings.some((w) => w.includes('a board per panel is for a rectangular cabinet'))).toBe(true);
  });
});

describe('the 3D view', () => {
  it('each wall plate is its own board thick, and a brace sits in the middle of the inside', () => {
    const p = proj({ brace: 'single', wallMm: MIX });
    const l = layout3d(L.computeBuild(p), p);
    const part = (w: string) => l.boxes.find((b) => b.part === w)!;
    expect(part('front').size[2]).toBeCloseTo(0.025, 12);
    expect(part('back').size[2]).toBeCloseTo(0.012, 12);
    expect(part('top').size[1]).toBeCloseTo(0.019, 12);
    expect(part('bottom').size[1]).toBeCloseTo(0.025, 12);
    expect(part('left').size[0]).toBeCloseTo(0.012, 12);
    const brace = l.boxes.find((b) => b.kind === 'brace')!;
    expect(brace.size[2]).toBeCloseTo(0.006, 12);
    // its middle is halfway between the inner faces of the top and bottom
    const top = part('top');
    const bottom = part('bottom');
    expect(brace.center[1]).toBeCloseTo((top.center[1] - 0.019 / 2 + bottom.center[1] + 0.025 / 2) / 2, 12);
  });
});

describe('stored boards', () => {
  it('known panels in range are kept, anything else dropped; none is absent', () => {
    expect(B.sanitizeWallMm({ front: 25, nose: 3, back: -1, top: 999 })).toEqual({ wallMm: { front: 25, top: B.SHOP_RANGES.thicknessMm.max } });
    expect(B.sanitizeWallMm({})).toEqual({});
    expect(B.sanitizeWallMm('x')).toEqual({});
    expect(B.sanitizeBuild({ wallMm: { inner: 0.5 } }).wallMm).toEqual({ inner: B.SHOP_RANGES.thicknessMm.min });
  });

  it('a project keeps them through a save and load, as a plain (version 8) file', () => {
    const p = proj({ wallMm: MIX });
    const text = serializeProject(p);
    expect(JSON.parse(text).version).toBe(8); // no measured curves in it
    const r = parseProjectFile(text);
    expect(r.ok && r.project!.bands[0]!.build.wallMm).toEqual(MIX);
  });

  it('the front port runs through the front board and the outer layer', () => {
    expect(B.baffleDepthOf({ wallMm: { front: 25 }, doubleBaffle: true, outerMm: 9 }, 18)).toBeCloseTo(0.034, 12);
    expect(B.baffleDepthOf({ wallMm: { bottom: 12 } }, 18, true)).toBeCloseTo(0.012, 12);
    expect(B.baffleDepthOf({}, 18)).toBeCloseTo(0.018, 12);
  });

  it('boxWallsOf: none set is undefined (one board), else each wall its own or the wall material', () => {
    expect(B.boxWallsOf({}, 0.018)).toBeUndefined();
    expect(B.boxWallsOf({ wallMm: {} }, 0.018)).toBeUndefined();
    expect(B.boxWallsOf({ wallMm: { back: 12 } }, 0.019)).toEqual({ ...P.sameWalls(0.019), back: 0.012 });
  });
});
