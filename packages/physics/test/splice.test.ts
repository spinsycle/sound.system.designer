import { describe, expect, it } from 'vitest';
import * as P from '../src/index';

const simDb = (f: number): number => P.dB(P.abs(P.div(P.cx(-((f / 60) ** 2)), P.cx(1 - (f / 60) ** 2, f / 60 / 0.7))));

describe('minimum phase (v0.31)', () => {
  const grid = P.logGrid(2, 100000, 600);
  it('a flat magnitude has no phase, and a falling step lags while a rising step leads', () => {
    expect(Math.max(...P.minPhaseLogMag(grid, grid.map(() => 0.7)).map(Math.abs))).toBeLessThan(1e-9);
    const stepAt = (sign: number) => grid.map((f) => sign * 0.5 * P.spliceWeight(f, 1000));
    const down = P.minPhaseLogMag(grid, stepAt(-1));
    const up = P.minPhaseLogMag(grid, stepAt(1));
    const k = grid.findIndex((f) => f >= 900);
    expect(down[k]!).toBeLessThan(0);
    expect(up[k]!).toBeGreaterThan(0);
    expect(up[k]!).toBeCloseTo(-down[k]!, 9);
  });
  it('a magnitude scaled up scales the phase with it (it is linear)', () => {
    const base = grid.map((f) => 0.4 * P.spliceWeight(f, 500));
    const a = P.minPhaseLogMag(grid, base);
    const b = P.minPhaseLogMag(grid, base.map((x) => 3 * x));
    for (const k of [50, 200, 400]) expect(b[k]!).toBeCloseTo(3 * a[k]!, 9);
  });
});

describe('splice (v0.31)', () => {
  const ripple = (f: number): number => simDb(f) - 3 + 2 * Math.sin(2 * Math.PI * Math.log2(f / 1000));
  const sp = P.spliceSetup(simDb, ripple, 300);
  it('the weight is 0 below the band, 1 above it, one half at the centre, and never goes back', () => {
    const lo = 300 * 2 ** (-1 / 6);
    const hi = 300 * 2 ** (1 / 6);
    expect(P.spliceWeight(lo * 0.999, 300)).toBe(0);
    expect(P.spliceWeight(hi * 1.001, 300)).toBe(1);
    expect(P.spliceWeight(300, 300)).toBeCloseTo(0.5, 12);
    let prev = 0;
    for (let i = 0; i < 100; i++) {
      const w = P.spliceWeight(lo * (hi / lo) ** (i / 99), 300);
      expect(w).toBeGreaterThanOrEqual(prev - 1e-15);
      prev = w;
    }
  });
  it('is the simulation below the band and the measurement (moved to its level) above it', () => {
    for (const f of [20, 80, 200, 240]) expect(sp.correctionDb(f)).toBe(0);
    for (const f of [400, 1000, 4000, 12000]) expect(simDb(f) + sp.correctionDb(f)).toBeCloseTo(ripple(f) + sp.shiftDb, 9);
  });
  it('meets the simulation in level over the band: the shift is the mean difference', () => {
    const lo = 300 * 2 ** (-1 / 6);
    const hi = 300 * 2 ** (1 / 6);
    const pts = P.logGrid(lo, hi, 24);
    expect(sp.shiftDb).toBeCloseTo(pts.reduce((a, f) => a + simDb(f) - ripple(f), 0) / 24, 9);
  });
  it('the magnitude is continuous through the band (no step at either edge)', () => {
    const lo = 300 * 2 ** (-1 / 6);
    const hi = 300 * 2 ** (1 / 6);
    for (const f of [lo, hi]) expect(Math.abs(sp.correctionDb(f * 1.0001) - sp.correctionDb(f * 0.9999))).toBeLessThan(0.05);
  });
  it('apply gives the simulated value times the correction, magnitude exactly', () => {
    for (const f of [100, 300, 1000, 8000]) {
      const sim = P.cx(0.3, -0.8);
      expect(P.abs(sp.apply(f, sim))).toBeCloseTo(P.abs(sim) * 10 ** (sp.correctionDb(f) / 20), 12);
    }
  });
  it('a measurement of the simulation (offset only) changes nothing, with the file offset by any amount', () => {
    for (const off of [-30, 0, 12]) {
      const id = P.spliceSetup(simDb, (f) => simDb(f) + off, 500);
      for (const f of [30, 500, 5000]) {
        const sim = P.cx(0.2, 0.5);
        const a = id.apply(f, sim);
        expect(a.re).toBeCloseTo(sim.re, 9);
        expect(a.im).toBeCloseTo(sim.im, 9);
      }
    }
  });
  it('a measured boost above the band leads in phase near the band; a measured fall lags', () => {
    const up = P.spliceSetup(simDb, (f) => simDb(f) + 6 * P.spliceWeight(f, 600), 300);
    const down = P.spliceSetup(simDb, (f) => simDb(f) - 6 * P.spliceWeight(f, 600), 300);
    expect(up.phase(500)).toBeGreaterThan(0);
    expect(down.phase(500)).toBeLessThan(0);
  });
});

describe('calibrated splice and the file phase (v0.32)', () => {
  const simC = (f: number): P.Cx => P.div(P.cx(-((f / 60) ** 2)), P.cx(1 - (f / 60) ** 2, f / 60 / 0.7));
  const simDb2 = (f: number): number => P.dB(P.abs(simC(f)));
  const simPh = (f: number): number => Math.atan2(simC(f).im, simC(f).re);
  const meas = (f: number): number => simDb2(f) - 3 + 2 * Math.sin(2 * Math.PI * Math.log2(f / 1000));
  it('calibrated: above the band the spliced magnitude is the measurement itself, below it the simulation moved to meet it', () => {
    const cal = P.spliceSetup(simDb2, meas, 300, { calibrated: true });
    const plain = P.spliceSetup(simDb2, meas, 300);
    expect(cal.shiftDb).toBeCloseTo(plain.shiftDb, 12);
    for (const f of [400, 1000, 5000]) expect(simDb2(f) + cal.correctionDb(f)).toBeCloseTo(meas(f), 9);
    for (const f of [30, 100, 200]) expect(simDb2(f) + cal.correctionDb(f)).toBeCloseTo(simDb2(f) - cal.shiftDb, 9);
    for (const f of [30, 500, 9000]) expect(cal.correctionDb(f) - plain.correctionDb(f)).toBeCloseTo(-plain.shiftDb, 9);
  });
  const withDelay = (tau: number, a: number, extra: (f: number) => number = () => 0) => {
    const base = P.spliceSetup(simDb2, meas, 300);
    const grid = P.logGrid(P.PHASE_GRID.lo, P.PHASE_GRID.hi, P.PHASE_GRID.n);
    const phS = P.unwrapRad(grid.map((f) => simPh(f) + base.phase(f)));
    const measPhase = (f: number): number => P.interpLog(grid, phS, f) - 2 * Math.PI * f * tau + a + extra(f);
    return { base, measPhase, sp: P.spliceSetup(simDb2, meas, 300, { simPhase: simPh, measPhase, topHz: 20000, bottomHz: 20 }) };
  };
  it('a measurement that is the splice plus a time of flight has its delay found and no excess phase left', () => {
    for (const tau of [0.0005, 0.0023, 0.006]) {
      const { base, sp } = withDelay(tau, 0.4);
      expect(sp.excess!.trusted).toBe(true);
      expect(sp.excess!.tauS).toBeCloseTo(tau, 5);
      for (const f of [200, 700, 2000, 9000]) expect(sp.phase(f)).toBeCloseTo(base.phase(f), 5);
    }
  });
  it('a file with an excess phase brings it in above the band, faded across it, and none below', () => {
    const { base, sp } = withDelay(0.002, 0, (f) => 0.4 * P.spliceWeight(f, 3000));
    expect(sp.excess!.trusted).toBe(true);
    expect(Math.abs(sp.phase(100) - base.phase(100))).toBeLessThan(1e-6);
    expect(Math.abs(sp.phase(6000) - base.phase(6000))).toBeGreaterThan(0.05);
  });
  it('no phase column, a noisy phase or too short a band leaves the minimum phase alone', () => {
    const base = P.spliceSetup(simDb2, meas, 300);
    expect(base.excess).toBeNull();
    const noisy = P.spliceSetup(simDb2, meas, 300, { simPhase: simPh, measPhase: (f) => 3 * Math.sin(40 * Math.log(f)), topHz: 20000, bottomHz: 20 });
    expect(noisy.excess!.trusted).toBe(false);
    for (const f of [100, 1000, 8000]) expect(noisy.phase(f)).toBe(base.phase(f));
    const narrow = P.spliceSetup(simDb2, meas, 3000, { simPhase: simPh, measPhase: () => 0, topHz: 5000, bottomHz: 20 });
    expect(narrow.excess!.trusted).toBe(false);
  });
  it('unwrapRad and interpLog behave', () => {
    const w = P.unwrapRad([0, 3, -3, 0.5, 3.4]);
    for (let i = 1; i < w.length; i++) expect(Math.abs(w[i]! - w[i - 1]!)).toBeLessThan(Math.PI + 1e-12);
    expect(P.interpLog([10, 100, 1000], [0, 1, 3], 31.6227766)).toBeCloseTo(0.5, 6);
    expect(P.interpLog([10, 100], [2, 4], 1)).toBe(2);
    expect(P.interpLog([10, 100], [2, 4], 1e5)).toBe(4);
  });
});
