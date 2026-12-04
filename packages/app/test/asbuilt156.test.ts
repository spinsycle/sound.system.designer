// 1.56: the As built readout: fitted numbers against the design, the port advice, the leak flag, and putting the fit into the design.
import { readFileSync } from 'node:fs';
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import { asBuilt, asBuiltKindOf } from '../src/asbuilt';
import { DEFAULT_DESIGN, type Design, portLengthOf, prOf, rawEvaluator, sanitize } from '../src/model';

const base = (more: Partial<Design>): Design => sanitize({ ...DEFAULT_DESIGN, portModes: false, fillOn: false, ...more });
const grid = Array.from({ length: 80 }, (_, i) => 10 * 40 ** (i / 79));
/** A measured impedance file made from a design's own model, with a phase column. */
function measured(d: Design, phase = true): P.MeasuredCurve {
  const raw = rawEvaluator(d);
  const z = grid.map((f) => raw(f).z);
  return { kind: 'zma', freqHz: grid, mag: z.map(P.abs), phaseDeg: phase ? P.unwrapDeg(z.map(P.phaseDeg)) : null };
}
const ok = (r: ReturnType<typeof asBuilt>) => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('box types the fit knows (1.56)', () => {
  it('sealed, ported and passive yes; the rest, and an isobaric pair, with a reason', () => {
    expect(asBuiltKindOf(base({ type: 'sealed' }))).toEqual({ kind: 'sealed' });
    expect(asBuiltKindOf(base({ type: 'ported' }))).toEqual({ kind: 'ported' });
    expect(asBuiltKindOf(base({ type: 'passive' }))).toEqual({ kind: 'passive' });
    expect('reason' in asBuiltKindOf(base({ type: 'bandpass' }))).toBe(true);
    expect('reason' in asBuiltKindOf(base({ type: 'horn' }))).toBe(true);
  });
  it('a band-pass box is refused with the reason, not fitted', () => {
    const d = base({ type: 'bandpass' });
    const r = asBuilt(d, measured(d));
    expect(r.ok).toBe(false);
  });
});

describe('ported as built (1.56)', () => {
  const d = base({ type: 'ported', volumeL: 100, tuneHz: 38, qL: 7 });
  it('a box built to the design reads the design, and is left alone', () => {
    const r = ok(asBuilt(d, measured(d)));
    expect(r.fit.params.fHz).toBeCloseTo(38, 1);
    expect(r.fit.params.vbM3 * 1000).toBeCloseTo(100, 0);
    expect(r.advice[0]).toMatch(/leave the port/);
    expect(r.leak).toBe(false);
  });
  it('a box tuned low reads low, and the advice is to shorten the port by the length that fixes it', () => {
    const built = { ...d, tuneHz: 34, volumeL: 104 };
    const r = ok(asBuilt(d, measured(built)));
    expect(r.fit.params.fHz).toBeCloseTo(34, 0);
    expect(r.advice[0]).toMatch(/Tuned 4\.\d Hz low: shorten the port/);
    // the advice is the length the port is over what the design's tuning needs in the volume it really has
    const vbL = r.fit.params.vbM3 * 1000;
    const wantCm = (portLengthOf({ ...d, tuneHz: r.fit.params.fHz }, vbL) - portLengthOf(d, vbL)) * 100;
    expect(r.advice[0]).toContain(`${wantCm.toFixed(1)} cm`);
    expect(wantCm).toBeGreaterThan(0);
  });
  it('a box tuned high reads high, and the advice is to lengthen the port', () => {
    const r = ok(asBuilt(d, measured({ ...d, tuneHz: 42 })));
    expect(r.advice[0]).toMatch(/high: lengthen the port/);
  });
  it('a leaky box (QL 2.5) is flagged', () => {
    const r = ok(asBuilt(d, measured({ ...d, qL: 2.5 })));
    expect(r.leak).toBe(true);
    expect(r.advice.join(' ')).toMatch(/leak/);
  });
  it('"Use as-built values" puts the fit into the design, and the design then predicts the measurement', () => {
    const built = { ...d, tuneHz: 34, volumeL: 104, qL: 9 };
    const curve = measured(built);
    const r = ok(asBuilt(d, curve));
    const raw = rawEvaluator(r.applied);
    for (const f of [grid[5]!, grid[20]!, grid[40]!, grid[60]!]) {
      const z = raw(f).z;
      const m = P.curveValue(curve, f);
      expect(P.abs(P.add(z, P.scale(m, -1))) / P.abs(m), `${f} Hz`).toBeLessThan(0.02);
    }
  });
  it('a file with no phase still finds the tuning, and says so', () => {
    const r = ok(asBuilt(d, measured({ ...d, tuneHz: 34 }, false)));
    expect(r.usedPhase).toBe(false);
    expect(r.fit.params.fHz).toBeCloseTo(34, 0);
    expect(r.advice.join(' ')).toMatch(/no phase column/);
  });
});

describe('sealed as built (1.56)', () => {
  const d = base({ type: 'sealed', volumeL: 60 });
  it('reads the volume and a leak, and the applied design carries a leakage QL', () => {
    const built = { ...d, volumeL: 54, sealedQL: 4 };
    const r = ok(asBuilt(d, measured(built)));
    expect(r.fit.params.vbM3 * 1000).toBeCloseTo(54, 0);
    expect(r.fit.params.ql).toBeCloseTo(4, 0);
    expect(r.leak).toBe(true);
    expect(r.applied.sealedQL).toBeCloseTo(r.fit.params.ql, 9);
    expect(r.applied.volumeL).toBeCloseTo(54, 0);
  });
  it('a sealed design with no sealedQL is the lossless box, and one with it is not', () => {
    const lossless = rawEvaluator(d)(45).z;
    const leaky = rawEvaluator({ ...d, sealedQL: 3 })(45).z;
    expect(P.abs(lossless)).not.toBeCloseTo(P.abs(leaky), 2);
    expect(P.abs(rawEvaluator({ ...d, sealedQL: 1000 })(45).z) / P.abs(lossless)).toBeCloseTo(1, 2);
  });
  it('the leaky sealed box response is 1 in the passband and, as QL grows, the lossless response', () => {
    const lossless = rawEvaluator(d);
    const nearly = rawEvaluator({ ...d, sealedQL: 1000 });
    // with the coil inductance off the passband is 1 (with it on, both fall off together at the top)
    expect(P.abs(rawEvaluator({ ...d, voiceCoilLe: false, sealedQL: 1000 })(300).g)).toBeCloseTo(1, 1);
    for (const f of [25, 45, 90]) expect(P.abs(nearly(f).g) / P.abs(lossless(f).g)).toBeCloseTo(1, 2);
    expect(P.abs(rawEvaluator({ ...d, sealedQL: 3 })(45).g)).not.toBeCloseTo(P.abs(lossless(45).g), 2);
  });
  it('sealedQL is kept by the sanitiser, clamped, and absent stays absent', () => {
    expect(sanitize({ ...d, sealedQL: 7 }).sealedQL).toBe(7);
    expect(sanitize({ ...d, sealedQL: 5000 }).sealedQL).toBe(1000);
    expect(sanitize({ ...d }).sealedQL).toBeUndefined();
  });
});

describe('passive radiator as built (1.56)', () => {
  const d = base({ type: 'passive', volumeL: 80, tuneHz: 30, qL: 7 });
  it('reads the box tuning and advises mass when it is off', () => {
    // the radiator cannot be lighter than its own mass, so the box tunes to what prOf gives, not always to the number typed
    const built = { ...d, tuneHz: 26 };
    const r = ok(asBuilt(d, measured(built)));
    expect(r.fit.fbHz).toBeCloseTo(prOf(built).fbHz, 1);
    expect(r.advice[0]).toMatch(/low: take mass off the radiator/);
  });
});

describe('a file that is not this box (1.56)', () => {
  it('a curve with one Lorentzian peak and no box in it is refused, not shown with nonsense numbers', () => {
    const f = grid;
    const mag = f.map((x) => 6 + 30 / (1 + ((x - 45) / 9) ** 2));
    const ph = f.map((x) => -Math.atan((x - 45) / 9) * 55);
    for (const type of ['sealed', 'ported', 'passive'] as const) {
      const r = asBuilt(base({ type, volumeL: 100, tuneHz: 38 }), { kind: 'zma', freqHz: f, mag, phaseDeg: ph });
      expect(r.ok, type).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/off this measurement|too few|does not determine/);
    }
  });
});

describe('the file (1.56)', () => {
  it('too few points in the fit band is said, and a response file is not an impedance', () => {
    const d = base({ type: 'sealed', volumeL: 60 });
    const few = { kind: 'zma' as const, freqHz: [500, 600, 700, 800, 900], mag: [8, 8, 8, 8, 8], phaseDeg: null };
    expect(asBuilt(d, few).ok).toBe(false);
    expect(asBuilt(d, { kind: 'frd', freqHz: grid, mag: grid.map(() => 90), phaseDeg: null }).ok).toBe(false);
  });
});

describe('the As built charts (1.56)', () => {
  it('the design and fitted curves have a line colour, or they are drawn invisible', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    for (const label of ['Design', 'Fitted']) expect(css).toMatch(new RegExp(`\\.overlay-${label}\\s*\\{[^}]*stroke:`));
  });
});
