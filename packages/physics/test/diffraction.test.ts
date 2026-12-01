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
