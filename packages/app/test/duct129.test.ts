// 1.29: rectangular and slot ports drawn as the open ducts the cut list cuts, and a straight horn as its panels with the air path empty.
import { describe, expect, it } from 'vitest';
import * as L from '../src/buildlist';
import * as D from '../src/layout3d';
import * as M from '../src/model';
import * as S from '../src/system';

const T = 0.018;
const one = (design: Partial<M.Design>): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: { ...M.DEFAULT_DESIGN, driverClass: 2, type: 'ported', volumeL: 100, tuneHz: 40, portAuto: false, ...design } }] });
const rect = (extra: Partial<M.Design> = {}): Partial<M.Design> => ({ portShape: 'rect', portWidthCm: 30, portHeightCm: 6, ...extra });
const build = (p: S.Project) => {
  const v = L.computeBuild(p);
  return { v, lay: D.layout3d(v, p) };
};
const mm = (m: number): number => Math.round(m * 1000);
/** A panel's extent across the opening: [a from, a to, b from, b to] (b is y for a tube along z). */
const span = (x: { size: number[]; off: number[] }): number[] => [x.off[0]! - x.size[0]! / 2, x.off[0]! + x.size[0]! / 2, x.off[1]! - x.size[1]! / 2, x.off[1]! + x.size[1]! / 2];

describe('a rectangular port is an open duct of four panels', () => {
  const { v, lay } = build(one(rect()));
  const tube = lay.tubes[0]!;
  const panels = D.ductPanels(tube);

  it('four panels the size of the cut list rows, along the whole tube', () => {
    expect(tube.rect).toEqual({ w: 0.3, h: 0.06, t: T });
    expect(panels).toHaveLength(4);
    const tb = v.cutList.find((r) => r.part === 'Rectangular port: top and bottom')!;
    const sd = v.cutList.find((r) => r.part === 'Rectangular port: sides')!;
    expect(panels.filter((x) => mm(x.size[1]) === mm(T)).map((x) => mm(x.size[0]))).toEqual([tb.w, tb.w]);
    expect(panels.filter((x) => mm(x.size[0]) === mm(T)).map((x) => mm(x.size[1]))).toEqual([sd.w, sd.w]);
    for (const x of panels) expect(x.size[2]).toBeCloseTo(tube.length, 12);
  });

  it('the opening is empty and the panels close round it', () => {
    for (const x of panels) {
      const [a0, a1, b0, b1] = span(x);
      // no panel reaches into the w x h opening
      expect(a1 <= -0.15 + 1e-12 || a0 >= 0.15 - 1e-12 || b1 <= -0.03 + 1e-12 || b0 >= 0.03 - 1e-12).toBe(true);
    }
    const all = panels.map(span);
    expect(Math.min(...all.map((s) => s[0]!))).toBeCloseTo(-0.15 - T, 12);
    expect(Math.max(...all.map((s) => s[1]!))).toBeCloseTo(0.15 + T, 12);
    expect(Math.min(...all.map((s) => s[2]!))).toBeCloseTo(-0.03 - T, 12);
    expect(Math.max(...all.map((s) => s[3]!))).toBeCloseTo(0.03 + T, 12);
  });

  it('a duct standing in y (a baffle facing down) lays its panels across x and z', () => {
    const up = D.ductPanels({ ...tube, axis: 'y' });
    expect(up.map((x) => x.size)).toEqual(panels.map((x) => [x.size[0], tube.length, x.size[1]]));
    expect(up.map((x) => x.off)).toEqual(panels.map((x) => [x.off[0], 0, x.off[1]]));
  });

  it('the clearance check counts the panels as part of the port', () => {
    const c = tube.center;
    const z = c[2] - tube.length / 2;
    expect(D.inTube(tube, [c[0], c[1] + 0.03 + T / 2, z])).toBe(true); // in the top panel
    expect(D.inTube(tube, [c[0] + 0.15 + T / 2, c[1], z])).toBe(true); // in a side
    expect(D.inTube(tube, [c[0], c[1] + 0.03 + T + 0.002, z])).toBe(false);
  });
});

describe('a slot against a wall uses the wall as its fourth side', () => {
  it('on the bottom wall: a cover and two ends, nothing below the opening, the opening on the wall', () => {
    const { v, lay } = build(one(rect({ portOnWall: true })));
    const tube = lay.tubes[0]!;
    expect(tube.rect!.against).toBe('bottom');
    const panels = D.ductPanels(tube);
    expect(panels).toHaveLength(3);
    for (const x of panels) expect(span(x)[2]!).toBeGreaterThanOrEqual(-0.03 - 1e-12);
    expect(tube.center[1] - 0.03).toBeCloseTo(T, 12); // the bottom of the opening is the inside of the bottom wall
    const cover = v.cutList.find((r) => r.part.endsWith('cover'))!;
    const ends = v.cutList.find((r) => r.part.endsWith('ends'))!;
    expect(panels.filter((x) => mm(x.size[1]) === mm(T)).map((x) => mm(x.size[0]))).toEqual([cover.w]);
    expect(panels.filter((x) => mm(x.size[0]) === mm(T)).map((x) => mm(x.size[1]))).toEqual([ends.w, ends.w]);
  });

  it('against a side wall: a cover on the right, two ends, the opening on the left wall', () => {
    const { v, lay } = build(one(rect({ portOnWall: true, portOrient: 'vertical', portWidthCm: 6, portHeightCm: 30 })));
    const tube = lay.tubes[0]!;
    expect(tube.rect!.against).toBe('side');
    const panels = D.ductPanels(tube);
    expect(panels).toHaveLength(3);
    for (const x of panels) expect(span(x)[0]!).toBeGreaterThanOrEqual(-tube.rect!.w / 2 - 1e-12);
    expect(tube.center[0] - tube.rect!.w / 2).toBeCloseTo(T, 12); // the left of the opening is the inside of the left wall
    const all = panels.map(span);
    const { w, h } = tube.rect!;
    for (const x of all) expect(x[1]! <= -w / 2 + 1e-12 || x[0]! >= w / 2 - 1e-12 || x[3]! <= -h / 2 + 1e-12 || x[2]! >= h / 2 - 1e-12).toBe(true); // the opening is empty
    expect(Math.min(...all.map((x) => x[2]!))).toBeCloseTo(-h / 2 - T, 12); // an end under it
    expect(Math.max(...all.map((x) => x[3]!))).toBeCloseTo(h / 2 + T, 12); // and one over it
    expect(Math.max(...all.map((x) => x[1]!))).toBeCloseTo(w / 2 + T, 12);
    const cover = v.cutList.find((r) => r.part.endsWith('cover'))!;
    const ends = v.cutList.find((r) => r.part.endsWith('ends'))!;
    expect(panels.filter((x) => mm(x.size[0]) === mm(T)).map((x) => mm(x.size[1]))).toEqual([cover.w]);
    expect(panels.filter((x) => mm(x.size[1]) === mm(T)).map((x) => mm(x.size[0]))).toEqual([ends.w, ends.w]);
  });
});

describe('a straight horn is its panels, the air path empty', () => {
  const pa = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === '3-way PA'));
  const p = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === '3-way PA'));
  const { v, lay } = build(p);
  const band = v.bands.findIndex((b) => b.cabinets[0]?.hornBox);
  const hb = v.bands[band]!.cabinets[0]!.hornBox!;
  const horn = lay.prisms.filter((q) => q.kind === 'horn' && q.band === band);

  it('four panels per section, as wide and as tall as the cut list cuts them', () => {
    expect(band).toBeGreaterThanOrEqual(0);
    expect(horn).toHaveLength(4 * hb.sections.length);
    hb.sections.forEach((s, k) => {
      const q = horn.slice(4 * (hb.sections.length - 1 - k), 4 * (hb.sections.length - k)); // built from the mouth back
      const ext = (pr: D.Prism3, i: number): number => Math.max(...pr.points.map((x) => x[i]!)) - Math.min(...pr.points.map((x) => x[i]!));
      expect(ext(q[0]!, 0)).toBeCloseTo(hb.widthM, 12); // top
      expect(ext(q[1]!, 0)).toBeCloseTo(hb.widthM, 12); // bottom
      expect(ext(q[2]!, 1)).toBeCloseTo(s.sideH, 12); // the sides: the taller end's h + 2t
      expect(ext(q[3]!, 1)).toBeCloseTo(s.sideH, 12);
      expect(ext(q[2]!, 2)).toBeCloseTo(s.sideLen, 12);
    });
  });

  it('open from the throat to the mouth: no panel on the axis, the mouth at the inside of the front', () => {
    const cx = (lay.boxes.find((b) => b.band === band)!).origin;
    const zs = horn.flatMap((q) => q.points.map((x) => x[2]!));
    expect(Math.max(...zs)).toBeCloseTo(-T, 12);
    expect(Math.min(...zs)).toBeCloseTo(-T - hb.lengthM, 12);
    for (let z = -T - 0.001; z > -T - hb.lengthM; z -= 0.01) expect(horn.some((q) => D.inPrism(q, [cx[0], cx[1], z]))).toBe(false);
  });

  it('each section: air inside the opening a quarter in from each end, a panel just outside it on all four sides', () => {
    const tall = S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 5, type: 'horn', volumeL: 6, horn: { ...M.DEFAULT_DESIGN.horn, flare: 'hyperbolic', cutoffHz: 200, t: 0.7, throatCm2: 120, mouthCm2: 1500, throatChamberL: 0.3, widthCm: 30 } }) }] });
    for (const p of [pa, tall]) {
      const { v, lay } = build(p);
      const bi = v.bands.findIndex((b) => b.cabinets[0]?.hornBox);
      const hbx = v.bands[bi]!.cabinets[0]!.hornBox!;
      const prs = lay.prisms.filter((q) => q.kind === 'horn' && q.band === bi);
      const o = lay.boxes.find((b) => b.band === bi)!.origin;
      const inAny = (pt: [number, number, number]): boolean => prs.some((q) => D.inPrism(q, pt));
      let z = -T;
      for (const s of [...hbx.sections].reverse()) {
        for (const f of [0.25, 0.75]) {
          const zz = z - s.sideLen * f; // f from the mouth end
          const h = s.h2 + (s.h1 - s.h2) * f;
          const e = 0.0005;
          for (const sy of [1, -1]) {
            expect(inAny([o[0], o[1] + sy * (h / 2 - e), zz])).toBe(false);
            expect(inAny([o[0], o[1] + sy * (h / 2 + T / 2), zz])).toBe(true);
          }
          for (const sx of [1, -1]) {
            expect(inAny([o[0] + sx * (hbx.widthM / 2 - e), o[1], zz])).toBe(false);
            expect(inAny([o[0] + sx * (hbx.widthM / 2 + T / 2), o[1], zz])).toBe(true);
          }
        }
        z -= s.sideLen;
      }
    }
  });
});

describe('a straight horn fits its box with its own panels', () => {
  const tall = S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 5, type: 'horn', volumeL: 6, horn: { ...M.DEFAULT_DESIGN.horn, flare: 'hyperbolic', cutoffHz: 200, t: 0.7, throatCm2: 120, mouthCm2: 1500, throatChamberL: 0.3, widthCm: 30 } }) }] });
  const pa = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label === '3-way PA'));
  for (const [name, p] of [['a tall mouth', tall], ['a wide flat mouth (the 3-way PA high band)', pa]] as const) {
    it(`${name}: every horn panel inside the box, clear of its walls; the mouth hole is the horn's opening`, () => {
      const { v, lay } = build(p);
      const band = v.bands.findIndex((b) => b.cabinets[0]?.hornBox);
      const c = v.bands[band]!.cabinets[0]!;
      const g = c.geometry;
      const o = lay.boxes.find((b) => b.band === band)!.origin;
      for (const q of lay.prisms.filter((x) => x.kind === 'horn' && x.band === band))
        for (const [x, y] of q.points) {
          expect(Math.abs(x - o[0])).toBeLessThanOrEqual(g.wI / 2 + 1e-9);
          expect(Math.abs(y - o[1])).toBeLessThanOrEqual(g.hI / 2 + 1e-9);
        }
      const last = c.hornBox!.sections[c.hornBox!.sections.length - 1]!;
      expect(g.wI).toBeGreaterThanOrEqual(c.hornBox!.widthM + 2 * T - 1e-12);
      expect(g.hI).toBeGreaterThanOrEqual(last.h2 + 2 * T - 1e-12);
      expect(L.holePositions(c)[0]).toMatchObject({ w: c.hornBox!.widthM, h: last.h2 });
    });
  }
  it('the tall horn is the one that sets the box height', () => {
    const c = L.computeBuild(tall).bands[0]!.cabinets[0]!;
    const last = c.hornBox!.sections[c.hornBox!.sections.length - 1]!;
    expect(c.geometry.hI).toBeCloseTo(last.h2 + 2 * T, 12);
    expect(c.geometry.wI).toBeCloseTo(c.hornBox!.widthM + 2 * T, 12);
  });
});
