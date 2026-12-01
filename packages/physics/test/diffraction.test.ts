import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

const rect = (w: number, h: number): [number, number][] => [[0, 0], [w, 0], [w, h], [0, h]];

describe('baffle diffraction (v0.27)', () => {
  it('weights sum to 1 for either winding and any place on the baffle', () => {
    for (const o of [rect(0.25, 0.9), [...rect(0.25, 0.9)].reverse()]) {
      for (const [x, y] of [[0.125, 0.1], [0.02, 0.88], [0.2, 0.45]] as const) {
        const s = P.edgeSources(o, x, y)!;
        expect(s.reduce((a, e) => a + e.w, 0)).toBeCloseTo(1, 12);
        expect(s.every((e) => e.w > 0)).toBe(true);
      }
    }
  });
  it('is the old -6 dB far below the baffle size and 0 dB far above it on average', () => {
    const s = P.edgeSources(rect(0.3, 0.5), 0.1, 0.12)!;
    expect(P.dB(P.abs(P.diffraction(0.1, s)))).toBeCloseTo(-6.0206, 3);
    // far above, the edge terms average out: the mean level over an octave band near 20 kHz is within 0.5 dB of 0
    const hi = Array.from({ length: 200 }, (_, i) => P.dB(P.abs(P.diffraction(14000 * 2 ** (i / 200), s))));
    expect(Math.abs(hi.reduce((a, b) => a + b, 0) / hi.length)).toBeLessThan(0.5);
  });
  it('a source off the baffle has no edge sources', () => {
    expect(P.edgeSources(rect(0.2, 0.3), 0.25, 0.1)).toBeNull();
    expect(P.edgeSources(rect(0.2, 0.3), 0.1, -0.01)).toBeNull();
  });
  it('a round-over pulls the response towards flat and does nothing at radius 0', () => {
    const s = P.edgeSources(rect(0.2, 0.3), 0.1, 0.08)!;
    for (const f of [1500, 3000, 6000]) {
      const sharp = P.diffraction(f, s);
      expect(P.diffraction(f, s, 0)).toEqual(sharp);
      const round = P.diffraction(f, s, 0.03);
      expect(P.abs(P.add(round, P.cx(-1)))).toBeLessThan(P.abs(P.add(sharp, P.cx(-1))));
    }
  });
  it('a centred source on a square baffle shows its first peak near c / (2 x half-width)', () => {
    const s = P.edgeSources(rect(0.2, 0.2), 0.1, 0.1)!;
    const fs = Array.from({ length: 400 }, (_, i) => 300 + i * 10);
    const peak = fs.reduce((best, f) => (P.abs(P.diffraction(f, s)) > P.abs(P.diffraction(best, s)) ? f : best), fs[0]!);
    expect(peak).toBeGreaterThan(P.C / 0.2 * 0.7);
    expect(peak).toBeLessThan(P.C / 0.2 * 1.3);
  });
});

describe('directivity (v0.28)', () => {
  const s = P.edgeSources(rect(0.25, 0.4), 0.125, 0.1)!;
  it('on axis equals the on-axis diffraction for any piston size', () => {
    for (const f of [200, 1500, 6000]) for (const ka of [0, 2, 9]) {
      const a = P.offAxis(f, s, P.direction('hor', 0), ka);
      const b = P.diffraction(f, s);
      expect(a.re).toBeCloseTo(b.re, 12);
      expect(a.im).toBeCloseTo(b.im, 12);
    }
  });
  it('far below the baffle size it is 0.5 in every direction, front and back', () => {
    for (const plane of ['hor', 'ver'] as const) for (const deg of P.ORBIT_DEGS) expect(P.abs(P.offAxis(0.3, s, P.direction(plane, deg), 0))).toBeCloseTo(0.5, 2);
  });
  it('a big piston beams: 60 degrees off axis is well down at high ka', () => {
    expect(P.abs(P.offAxis(5000, s, P.direction('hor', 60), 6))).toBeLessThan(0.4);
  });
  it('directions: horizontal turns to +x, vertical turns up (-y), 180 is behind', () => {
    expect(P.direction('hor', 90).x).toBeCloseTo(1, 12);
    expect(P.direction('ver', 90).y).toBeCloseTo(-1, 12);
    expect(P.direction('hor', 180).z).toBeCloseTo(-1, 12);
  });
  it('the spin of a source equal all round is flat; groups and points are the standard counts', () => {
    const o = P.spin(() => 1);
    for (const v of Object.values(o)) expect(v).toBeCloseTo(1, 12);
    expect([P.LW_POINTS.length, P.ER_GROUPS.map((g) => g.length)]).toEqual([9, [3, 3, 7, 10, 3]]);
    const keys = new Set(P.SPIN_POINTS.map((x) => `${x.plane}${x.deg}`));
    expect(keys.size).toBe(70);
    for (const g of [P.LW_POINTS, ...P.ER_GROUPS]) for (const x of g) expect(keys.has(`${x.plane}${x.deg}`) || (x.plane === 'ver' && (x.deg === 0 || x.deg === 180))).toBe(true);
  });
  it('a source only in front has a sound power 3 dB under its listening window at low ka', () => {
    const o = P.spin((plane, deg) => (P.direction(plane, deg).z >= 0 ? 1 : 0));
    expect(P.dB(o.sp)).toBeGreaterThan(-3.3);
    expect(P.dB(o.sp)).toBeLessThan(-2.5);
    expect(o.lw).toBeCloseTo(1, 12);
  });
});
