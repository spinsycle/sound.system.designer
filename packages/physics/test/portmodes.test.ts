import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

const spec: P.DriverSpec = { name: 'ref', fs: 30, qes: 0.4, qms: 1 / (1 / 0.3826834 - 1 / 0.4), vasM3: 0.2, sd: 0.085, re: 5, xmax: 0.01, pe: 100 };
const r = P.deriveDriver(spec);

describe('voice-coil inductance factor (v0.29)', () => {
  const x0 = P.cx(1e-6, -3e-6);
  it('is 1 with no inductance, near 1 in the bass and falls above the inductance corner', () => {
    expect(P.leFactor(500, x0, r.bl, 5, 0)).toEqual(P.cx(1));
    expect(P.abs(P.leFactor(20, x0, r.bl, 5, 1e-3))).toBeGreaterThan(0.99);
    const hi = P.abs(P.leFactor(10000, x0, r.bl, 5, 1e-3));
    const lo = P.abs(P.leFactor(1000, x0, r.bl, 5, 1e-3));
    expect(hi).toBeLessThan(lo);
    expect(hi).toBeLessThan(0.2);
  });
  it('more inductance rolls off more', () => {
    for (const f of [500, 2000, 8000]) expect(P.abs(P.leFactor(f, x0, r.bl, 5, 2e-3))).toBeLessThan(P.abs(P.leFactor(f, x0, r.bl, 5, 1e-3)));
  });
});

describe('port as a duct (v0.30)', () => {
  const long: P.DuctPort = { lengthM: 0.45, areaM2: Math.PI * 0.075 ** 2 };
  it('the first mode comes down as the port gets longer', () => {
    const f = [0.1, 0.2, 0.4, 0.8].map((lengthM) => P.portModeHz({ lengthM, areaM2: long.areaM2 }));
    for (let i = 1; i < f.length; i++) expect(f[i]!).toBeLessThan(f[i - 1]!);
    expect(P.portModeHz({ lengthM: 0.5, areaM2: long.areaM2 }) / P.portModeHz({ lengthM: 1.0, areaM2: long.areaM2 })).toBeGreaterThan(1.5);
  });
  it("the port impedance falls to a minimum at the tube's own resonance and is a mass far below it", () => {
    const f1 = P.portModeHz(long);
    const at = (f: number): number => P.abs(P.portImpedance(f, long));
    expect(at(f1)).toBeLessThan(at(f1 * 0.7));
    expect(at(f1)).toBeLessThan(at(f1 * 1.3));
    const z = P.portImpedance(10, long);
    expect(z.im / z.re).toBeGreaterThan(50);
  });
  it('in the bass it is the lumped box; near the tube resonance it departs from it by more than half a dB', () => {
    const vb = 0.15;
    const fb = 25;
    const lumped = (f: number): number => P.dB(P.abs(P.ventedG(f, spec.fs, r.qts, spec.vasM3 / vb, fb)));
    const duct = (f: number): number => P.dB(P.abs(P.ventedDuct(f, spec, r, vb, long, fb).g));
    for (const f of [20, 30, 50, 80]) expect(Math.abs(duct(f) - lumped(f))).toBeLessThan(0.3);
    const f1 = P.portModeHz(long);
    const worst = Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(duct(f1 * (0.8 + i * 0.01)) - lumped(f1 * (0.8 + i * 0.01)))));
    expect(worst).toBeGreaterThan(0.5);
  });
  it('a leak (QL) lowers the response around the tuning', () => {
    const port = { lengthM: 0.15, areaM2: Math.PI * 0.05 ** 2 };
    const tight = P.abs(P.ventedDuct(30, spec, r, 0.14, port, 30).g);
    const leaky = P.abs(P.ventedDuct(30, spec, r, 0.14, port, 30, 3).g);
    expect(leaky).toBeLessThan(tight);
  });
  it('the cone displacement is least near the tuning', () => {
    const port = { lengthM: 0.11, areaM2: Math.PI * 0.05 ** 2 };
    const x = (f: number): number => P.abs(P.ventedDuct(f, spec, r, 0.141, port, 30).x);
    expect(x(30)).toBeLessThan(x(20));
    expect(x(30)).toBeLessThan(x(45));
  });
});
