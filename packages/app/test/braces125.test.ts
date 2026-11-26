// 1.25: braces placed by hand. Where they go (kept inside and apart), and that the placement reaches the cut list and the 3D view
// of a PA band, a tapered box, a home speaker and a car box; a single brace sits off centre by default.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/buildlist';
import { moveBrace, placeBrace, withBraceAt } from '../src/braceedit';
import { sanitizeBuild } from '../src/build';
import * as C from '../src/carsub';
import * as D from '../src/layout3d';
import * as L from '../src/loudspeaker';
import * as M from '../src/model';
import * as S from '../src/system';

const T = 0.018;

describe('braceSpots', () => {
  it('one brace sits at 40 % of the depth, several evenly', () => {
    expect(P.braceSpots(1, 0.5, T)).toEqual([0.2]);
    const three = P.braceSpots(3, 0.8, T);
    expect(three.map((z) => z.toFixed(6))).toEqual(['0.200000', '0.400000', '0.600000']);
    expect(P.braceSpots(0, 0.8, T)).toEqual([]);
  });

  it('a placement with one share per brace is used, sorted', () => {
    expect(P.braceSpots(2, 1, T, [0.7, 0.25]).map((z) => z.toFixed(6))).toEqual(['0.250000', '0.700000']);
  });

  it('a placement of the wrong length, or with a non-number, is ignored', () => {
    expect(P.braceSpots(2, 1, T, [0.3])).toEqual(P.braceSpots(2, 1, T));
    expect(P.braceSpots(1, 1, T, [Number.NaN])).toEqual([0.4]);
  });

  it('the gap is 10 mm: a brace pushed to the front wall stops 19 mm behind it (half of 18 mm plus 10)', () => {
    expect(P.braceSpots(1, 1, 0.018, [0.000001])[0]).toBeCloseTo(0.019, 12);
  });

  it('a brace is kept its half thickness plus the gap from each wall', () => {
    const lo = T / 2 + P.BRACE_GAP;
    expect(P.braceSpots(1, 1, T, [0.0001])[0]).toBeCloseTo(lo, 12);
    expect(P.braceSpots(1, 1, T, [0.9999])[0]).toBeCloseTo(1 - lo, 12);
  });

  it('braces are kept a thickness plus the gap apart, inside the box', () => {
    const step = T + P.BRACE_GAP;
    const at = P.braceSpots(3, 1, T, [0.5, 0.5, 0.5]);
    expect(at[1]! - at[0]!).toBeCloseTo(step, 12);
    expect(at[2]! - at[1]!).toBeCloseTo(step, 12);
    const end = P.braceSpots(3, 1, T, [0.999, 0.999, 0.999]);
    expect(end[2]).toBeCloseTo(1 - T / 2 - P.BRACE_GAP, 12);
    expect(end[1]).toBeCloseTo(end[2]! - step, 12);
    expect(end[0]).toBeCloseTo(end[1]! - step, 12);
  });

  it('a depth too small to keep them apart falls back to automatic', () => {
    // 0.08 m less a gap and half a brace at each end leaves 0.042 m, under the 0.056 m two spacings need
    expect(P.braceSpots(3, 0.08, T, [0.2, 0.5, 0.8])).toEqual(P.braceSpots(3, 0.08, T));
  });

  it('solveBox and solveTaper place them; a plan trapezoid brace is as wide as the interior where it now sits', () => {
    expect(P.solveBox(0.1, 0, 1, 1.5, 3, T, 'window', false, [0.3, 0.6]).braceAt!.length).toBeGreaterThan(0);
    const auto = P.solveTaper(0.15, 0, 1, 1.2, 2, 0.6, 'plan', T, 'single');
    const back = P.solveTaper(0.15, 0, 1, 1.2, 2, 0.6, 'plan', T, 'single', [], [0.8]);
    expect(auto.braceAt[0]).toBeCloseTo(0.4 * auto.dI, 3);
    expect(back.braceAt[0]! / back.dI).toBeCloseTo(0.8, 3);
    expect(back.braceWidths[0]).toBeLessThan(auto.braceWidths[0]!);
  });
});

const pa = (build: Record<string, unknown>): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, bands: [{ design: { ...M.DEFAULT_DESIGN, driverClass: 2, type: 'sealed', volumeL: 150 }, build: { rw: 1, rh: 1.5, rd: 3, brace: 'window', ...build } }] });
const braceZs = (lay: D.Layout3): number[] => lay.boxes.filter((b) => b.kind === 'brace').map((b) => b.center[2]).sort((a, b) => b - a);

describe('placed braces in the build', () => {
  it('a PA band: the 3D braces and the cut-list note follow the placement', () => {
    const auto = pa({});
    const n = B.computeBuild(auto).bands[0]!.cabinets[0]!.geometry.braces;
    expect(n).toBeGreaterThanOrEqual(2);
    const want = Array.from({ length: n }, (_, k) => 0.15 + 0.1 * k);
    const p = pa({ braceAt: want });
    const v = B.computeBuild(p);
    const g = v.bands[0]!.cabinets[0]!.geometry;
    expect(g.braceAt!.map((z) => z / g.dI)).toEqual(want.map((f) => expect.closeTo(f, 9)));
    // z runs forward from the box's centre, braceAt back from the inside of the front
    const front = g.dO / 2 - T; // the inside of the front, from the box's centre
    const lay = D.layout3d(v, p);
    const box = lay.boxes.find((b) => b.part === 'front')!;
    const centre = box.center[2] + T / 2 - g.dO / 2;
    expect(braceZs(lay)).toEqual(g.braceAt!.map((d) => expect.closeTo(centre + front - d, 9)));
    const row = v.cutList.find((r) => r.part.startsWith('Brace frame'))!;
    expect(row.note).toContain('behind the inside of the front');
    expect(row.note).toContain(`${Math.round(g.braceAt![0]! * 1000)}`);
    // the auto build differs: the placement did something
    expect(B.computeBuild(auto).bands[0]!.cabinets[0]!.geometry.braceAt).not.toEqual(g.braceAt);
  });

  it('a plan trapezoid lists each brace frame with its own place; other rows get no place', () => {
    const p = pa({ shape: 'trapezoid', taper: 0.6 });
    const v = B.computeBuild(p);
    const at = v.bands[0]!.cabinets[0]!.taper!.braceAt;
    expect(at.length).toBeGreaterThanOrEqual(2);
    const mm = (z: number): string => `${Math.round(z * 1000)} mm`;
    const first = v.cutList.find((r) => r.part === `Brace frame 1 of ${at.length}`)!;
    expect(first.note).toContain(mm(at[0]!));
    expect(first.note).not.toContain(mm(at[1]!));
    for (const r of v.cutList.filter((r) => !r.part.startsWith('Brace frame'))) expect(r.note).not.toContain('behind the inside of the front');
  });

  it('every brace in the 3D view carries its place, so the view can move it', () => {
    const p = pa({});
    const lay = D.layout3d(B.computeBuild(p), p);
    const br = lay.boxes.filter((b) => b.kind === 'brace');
    expect(br.map((b) => b.brace!.k)).toEqual(br.map((_, k) => k));
    const g = B.computeBuild(p).bands[0]!.cabinets[0]!.geometry;
    for (const b of br) expect(b.brace!.at).toEqual(g.braceAt!.map((z) => expect.closeTo(z / g.dI, 12)));
    // a plan trapezoid's braces carry theirs too
    const tp = pa({ shape: 'trapezoid', taper: 0.6 });
    const tl = D.layout3d(B.computeBuild(tp), tp);
    const tb = tl.boxes.filter((b) => b.kind === 'brace');
    expect(tb.length).toBeGreaterThan(0);
    expect(tb.map((b) => b.brace?.k)).toEqual(tb.map((_, k) => k));
  });

  it('a tapered tower and a plan trapezoid take the placement', () => {
    for (const shape of ['trapezoid', 'tower']) {
      const p = pa({ shape, taper: 0.6, brace: 'single', braceAt: [0.7] });
      const c = B.computeBuild(p).bands[0]!.cabinets[0]!;
      expect(c.taper!.braceAt[0]! / c.taper!.dI).toBeCloseTo(0.7, 6);
      expect(c.geometry.braceAt![0]).toBeCloseTo(c.taper!.braceAt[0]!, 12);
    }
  });

  it('a home speaker takes the placement', () => {
    const s = L.defaultSpeaker('two-way');
    s.brace = 'single';
    s.slots[0]!.design.volumeL = 60; // deep enough for a brace (0.2 m)
    const base = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: L.sanitizeLoudspeaker(s) });
    const g0 = B.computeBuild(base).bands[0]!.cabinets[0]!.geometry;
    expect(g0.braces).toBe(1);
    expect(g0.braceAt![0]! / g0.dI).toBeCloseTo(0.4, 9);
    const p = withBraceAt(base, 0, [0.65]);
    const g = B.computeBuild(p).bands[0]!.cabinets[0]!.geometry;
    expect(g.braceAt![0]! / g.dI).toBeCloseTo(0.65, 9);
    // a tower speaker too
    const tower = withBraceAt(S.sanitizeProject({ ...base, speaker: { ...base.speaker, boxShape: 'tower' } }), 0, [0.65]);
    const c = B.computeBuild(tower).bands[0]!.cabinets[0]!;
    expect(c.taper).toBeDefined();
    expect(c.taper!.braceAt[0]! / c.taper!.dI).toBeCloseTo(0.65, 6);
  });

  it('a car box takes the placement', () => {
    const base = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'car', car: { ...C.DEFAULT_CAR, build: { ...C.DEFAULT_CAR.build, brace: 'single' } } });
    const g0 = B.computeBuild(base).bands[0]!.cabinets[0]!.geometry;
    expect(g0.braces).toBe(1);
    const g = B.computeBuild(withBraceAt(base, 0, [0.3])).bands[0]!.cabinets[0]!.geometry;
    expect(g.braceAt![0]! / g.dI).toBeCloseTo(0.3, 9);
  });
});

describe('storing a placement', () => {
  it('the sanitizer keeps one to twenty shares strictly inside (0, 1), else drops them', () => {
    expect(sanitizeBuild({ braceAt: [0.2, 0.6] }).braceAt).toEqual([0.2, 0.6]);
    for (const bad of [[], [0], [1], [0.5, Number.NaN], ['0.5'], 0.5, Array(21).fill(0.5)]) expect(sanitizeBuild({ braceAt: bad }).braceAt).toBeUndefined();
    expect('braceAt' in sanitizeBuild({})).toBe(false);
    expect(L.sanitizeLoudspeaker({ ...L.defaultSpeaker('two-way'), braceAt: [0.3] }).braceAt).toEqual([0.3]);
  });

  it('withBraceAt stores on the right band and clears with undefined', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 2 });
    const q = withBraceAt(p, 1, [0.25]);
    expect(q.bands[1]!.build.braceAt).toEqual([0.25]);
    expect(q.bands[0]!.build.braceAt).toBeUndefined();
    expect('braceAt' in withBraceAt(q, 1, undefined).bands[1]!.build).toBe(false);
    expect(withBraceAt(p, 0, [0]).bands[0]!.build.braceAt![0]).toBeGreaterThan(0); // pulled off the wall, so it is stored
  });

  it('a drag forward moves the brace towards the front, a typed distance puts it there', () => {
    const ref: D.BraceRef = { k: 1, at: [0.2, 0.5], dI: 1 };
    expect(moveBrace(ref, 1, 0.1)).toEqual([0.2, expect.closeTo(0.4, 12)]);
    expect(moveBrace(ref, 0, -0.05)).toEqual([expect.closeTo(0.25, 12), 0.5]);
    expect(placeBrace(ref, 1, 0.75)).toEqual([0.2, 0.75]);
    expect(placeBrace({ ...ref, dI: 2 }, 1, 0.5)).toEqual([0.2, 0.25]);
  });
});
