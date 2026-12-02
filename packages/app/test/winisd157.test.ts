// 1.57: the WinISD export, checked against files WinISD itself saved (test/fixtures/winisd): the keys, the box type numbers, and the port length the
// app writes against the length WinISD stored for the same box.
import * as P from '@soundsystemdesigner/physics';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CUSTOM_CLASS, DEFAULT_DESIGN, type Design, prOf, sanitize } from '../src/model';
import { WINISD_BTYPE, num, portLengthWinisd, winisdDriverFile, winisdProjectFile } from '../src/winisd';

type Ini = Record<string, Record<string, string>>;
function parse(text: string): Ini {
  const out: Ini = {};
  let cur = '';
  for (const line of text.split(/\r?\n/)) {
    const h = /^\[(.+)\]$/.exec(line);
    if (h) out[(cur = h[1]!)] = {};
    else if (cur && line.includes('=')) out[cur]![line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
  }
  return out;
}
const fixture = (name: string): Ini => parse(readFileSync(join(__dirname, 'fixtures', 'winisd', name), 'utf8'));
const n = (ini: Ini, s: string, k: string): number => Number(ini[s]![k]);

// Driver A of Vented.wpr, as the app takes a driver
const DRIVER_A = { fsHz: 24.75, qts: 0.429, qms: 6.46, vasL: 91.12, sdCm2: 530.9, reOhm: 3.56, xmaxMm: 12.5, powerW: 250 };
const design = (more: Partial<Design>): Design => sanitize({ ...DEFAULT_DESIGN, driverClass: CUSTOM_CLASS, custom: DRIVER_A, portModes: false, fillOn: false, ...more });
const write = (d: Design, count?: number): Ini => {
  const r = winisdProjectFile(d, count ? { count } : {});
  if (!r.ok) throw new Error(r.error);
  return parse(r.text);
};
const close = (a: number, b: number, rel = 2e-3): void => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.abs(b));

describe('driver keys (1.57)', () => {
  it('match the derived values WinISD stored for Driver A', () => {
    const f = fixture('Vented.wpr').Driver!;
    const mine = parse(winisdDriverFile(P.customDriver(DRIVER_A)).replace(/^/, '')).Driver!;
    for (const k of ['Fs', 'Qts', 'Qes', 'Qms', 'Re', 'Xmax', 'Pe']) close(Number(mine[k]), Number(f[k]), 3e-3);
    close(Number(mine.Vas), Number(f.Vas), 1e-3);
    close(Number(mine.Sd), Number(f.Sd), 1e-3);
    // derived by the app's constants (343 m/s, 1.18), WinISD's are 343.68 and 1.20095: a percent or two
    close(Number(mine.Cms), Number(f.Cms), 3e-2);
    close(Number(mine.BL), Number(f.BL), 3e-2);
    close(Number(mine.no), Number(f.no), 1e-3);
    expect(Math.abs(Number(mine.SPL) - Number(f.SPL))).toBeLessThan(0.05);
  });
  it('a .wdr has no VCCon or ParState and alfaVC 0, as WinISD saves it', () => {
    const w = parse(winisdDriverFile(P.customDriver(DRIVER_A))).Driver!;
    expect(w.VCCon).toBeUndefined();
    expect(w.ParState).toBeUndefined();
    expect(w.alfaVC).toBe('0');
    expect(Object.keys(fixture('driver-a.wdr').Driver!).filter((k) => !(k in w))).toEqual([]);
  });
});

describe('box types and the lengths WinISD stored (1.57)', () => {
  it('ported, round: type 1, Vr, Fr, port length 0.31303 m, area, shape 1', () => {
    const f = fixture('Vented.wpr');
    const w = write(design({ type: 'ported', volumeL: 121.487664510661, tuneHz: 22.783122630077, portShape: 'round', portDiameterCm: 10.2 }));
    expect(n(w, 'Box', 'BType')).toBe(1);
    expect(WINISD_BTYPE).toEqual({ sealed: 0, ported: 1, bandpass: 2, bandpass6: 3, passive: 4 });
    close(n(w, 'Box', 'Vr'), n(f, 'Box', 'Vr'), 1e-9);
    close(n(w, 'Box', 'Fr'), n(f, 'Box', 'Fr'), 1e-9);
    close(n(w, 'VentRear', 'len'), n(f, 'VentRear', 'len'), 1e-3);
    expect(n(w, 'VentRear', 'Shape')).toBe(1);
    close(n(w, 'VentRear', 'carea'), n(f, 'VentRear', 'carea'), 1e-3);
    close(n(w, 'Box', 'Sdrport'), n(f, 'Box', 'Sdrport'), 1e-3);
  });
  it('ported, rectangular: shape 2, width and height in dia1 and dia2, length 0.79385 m', () => {
    const f = fixture('rectangle port.wpr');
    const w = write(design({ type: 'ported', volumeL: 48.7359301352104, tuneHz: 26.9702081816634, portShape: 'rect', portWidthCm: 12, portHeightCm: 8.67 }));
    expect(n(w, 'VentRear', 'Shape')).toBe(2);
    close(n(w, 'VentRear', 'dia1'), 0.12);
    close(n(w, 'VentRear', 'dia2'), 0.0867);
    close(n(w, 'VentRear', 'carea'), 0.12 * 0.0867, 1e-6);
    close(n(w, 'VentRear', 'len'), n(f, 'VentRear', 'len'), 1e-3);
  });
  it('sealed: type 0, volume, no vent', () => {
    const f = fixture('Ported.wpr');
    const w = write(design({ type: 'sealed', volumeL: 91.864650832947 }));
    expect(n(w, 'Box', 'BType')).toBe(0);
    close(n(w, 'Box', 'Vr'), n(f, 'Box', 'Vr'), 1e-9);
    expect(n(w, 'VentRear', 'len')).toBe(0);
    expect(n(w, 'Box', 'Sdrport')).toBe(0);
  });
  it('4th order band-pass: type 2, front chamber and vent, sealed rear chamber', () => {
    const f = fixture('4th Order Bandpass.wpr');
    const w = write(design({ type: 'bandpass', volumeL: 86.4802974109397, frontVolumeL: 43.957957214923, tuneHz: 39.3603625855995, portShape: 'round', portDiameterCm: 10.2 }));
    expect(n(w, 'Box', 'BType')).toBe(2);
    close(n(w, 'Box', 'Vf'), n(f, 'Box', 'Vf'), 1e-9);
    close(n(w, 'Box', 'Vr'), n(f, 'Box', 'Vr'), 1e-9);
    close(n(w, 'Box', 'Ff'), n(f, 'Box', 'Ff'), 1e-9);
    close(n(w, 'VentFront', 'len'), n(f, 'VentFront', 'len'), 2e-3);
    expect(n(w, 'VentRear', 'len')).toBe(0);
  });
  it('6th order band-pass: type 3, a vent on each chamber', () => {
    const f = fixture('6th Order.wpr');
    const w = write(design({ type: 'bandpass6', frontVolumeL: 20, tuneHz: 25, volumeL: 30, portShape: 'round', portDiameterCm: 10.2, bp6: { ...DEFAULT_DESIGN.bp6, rearTuneHz: 35, rearPortDiameterCm: 10.2 } }));
    expect(n(w, 'Box', 'BType')).toBe(3);
    close(n(w, 'VentFront', 'len'), n(f, 'VentFront', 'len'), 1e-3);
    close(n(w, 'VentRear', 'len'), n(f, 'VentRear', 'len'), 1e-3);
    close(n(w, 'Box', 'Fr'), 35, 1e-9);
    close(n(w, 'Box', 'Ff'), 25, 1e-9);
  });
  it('passive radiator: type 4, one radiator, its section in SI units', () => {
    const w = write(design({ type: 'passive', volumeL: 50, tuneHz: 30, pr: { sdpCm2: 500, vapL: 80, massG: 0, xmaxMm: 15 } }));
    expect(n(w, 'Box', 'BType')).toBe(4);
    expect(n(w, 'Box', 'Npr')).toBe(1);
    expect(w.PassiveRadiator).toBeDefined();
    close(n(w, 'PassiveRadiator', 'Sd'), 0.05);
    close(n(w, 'PassiveRadiator', 'Vas'), 0.08);
    close(n(w, 'PassiveRadiator', 'Xmax'), 0.015);
    expect(Object.keys(fixture('Passive.wpr').PassiveRadiator!).filter((k) => !(k in w.PassiveRadiator!))).toEqual([]);
  });
  it('two drivers: Nd 2, the volume is the total, the port keeps the one-driver length', () => {
    const one = write(design({ type: 'ported', volumeL: 34.3694815920479, tuneHz: 27.180053565989, portShape: 'round', portDiameterCm: 10.2 }));
    const two = write(design({ type: 'ported', volumeL: 34.3694815920479, tuneHz: 27.180053565989, portShape: 'round', portDiameterCm: 10.2 }), 2);
    expect(n(two, 'Box', 'Nd')).toBe(2);
    close(n(two, 'Box', 'Vr'), 2 * n(one, 'Box', 'Vr'), 1e-9);
    close(n(two, 'VentRear', 'carea'), 2 * n(one, 'VentRear', 'carea'), 1e-9);
    // a port twice as big in a box twice as big: the same first term; only the end correction (0.732 of the equivalent diameter) grows by sqrt 2
    close(n(one, 'VentRear', 'len') - n(two, 'VentRear', 'len'), 0.732 * 0.102 * (Math.SQRT2 - 1), 1e-3);
  });
  it('an isobaric pair: the single driver with Isobarik 1', () => {
    const w = write(design({ type: 'ported', volumeL: 45, tuneHz: 22, iso: { on: true, mount: 'clamshell', series: false } }));
    expect(n(w, 'Box', 'Isobarik')).toBe(1);
    close(n(w, 'Driver', 'Vas'), DRIVER_A.vasL / 1000, 1e-3);
  });
  it('other box types are refused with a reason', () => {
    for (const type of ['horn', 'tline', 'tqwt'] as const) {
      const r = winisdProjectFile(design({ type }));
      expect(r.ok).toBe(false);
    }
  });
});

describe('writing (1.57)', () => {
  it('port length: the formula reproduces the lengths WinISD stored, with its own speed of sound', () => {
    close(portLengthWinisd(0.121487664510661, 22.783122630077, 0.00817128249198705), 0.313031485333148, 1e-4);
    close(portLengthWinisd(0.0864802974109397 / 2, 40, 0.01), portLengthWinisd(0.0432401487054699, 40, 0.01), 1e-12);
  });
  it('lines end in CR LF, no exponent notation, sections in WinISD order', () => {
    const r = winisdProjectFile(design({ type: 'ported' }));
    if (!r.ok) throw new Error(r.error);
    expect(r.text.endsWith('\r\n') || r.text.endsWith('SimulatorOptions]\r\nVCInd=0\r\nFlatResponse=0\r\nTLPorts=0\r\n')).toBe(true);
    expect(r.text.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
    expect(r.text).not.toMatch(/\de-\d/i);
    expect(Object.keys(parse(r.text))).toEqual(['ProjectInfo', 'Driver', 'Box', 'VentFront', 'VentRear', 'VentIntra', 'PlotSettings', 'SignalSource', 'Filters', 'SimulatorOptions']);
    expect(num(2.598e-4)).toBe('0.0002598');
    expect(num(1.5e-9)).not.toMatch(/e/);
  });
  it('every key WinISD wrote in its own box and driver sections is written too', () => {
    const w = write(design({ type: 'ported', volumeL: 100, tuneHz: 25 }));
    const f = fixture('Vented.wpr');
    for (const s of ['Driver', 'Box', 'VentRear', 'PlotSettings', 'SignalSource', 'Filters', 'SimulatorOptions', 'ProjectInfo'])
      expect(Object.keys(f[s]!).filter((k) => !(k in w[s]!))).toEqual([]);
  });
});

describe('values that came from the app (1.57)', () => {
  it('lossless losses are written as 100, a set QL as itself', () => {
    expect(n(write(design({ type: 'ported', qL: 0 })), 'Box', 'Qlr')).toBe(100);
    expect(n(write(design({ type: 'ported', qL: 7 })), 'Box', 'Qlr')).toBe(7);
  });
  it('sealed Fr is the closed-box resonance, passive Fr the box tuning, the radiator Fs its free resonance', () => {
    const s = design({ type: 'sealed', volumeL: 100 });
    close(n(write(s), 'Box', 'Fr'), 24.75 * Math.sqrt(1 + 0.09112 / 0.1), 1e-3);
    const p = design({ type: 'passive', volumeL: 50, tuneHz: 30, pr: { sdpCm2: 500, vapL: 80, massG: 3000, xmaxMm: 15 } });
    const w = write(p);
    const b = prOf(p);
    close(n(w, 'Box', 'Fr'), b.fbHz, 1e-9);
    close(n(w, 'PassiveRadiator', 'Fs'), P.prResonance(b.radiator), 1e-9);
    expect(n(w, 'PassiveRadiator', 'Qms')).toBe(100);
  });
  it('project files carry alfaVC 0.0039 and 49 E states; a nominal impedance is the nearest standard one', () => {
    const w = write(design({ type: 'sealed' }));
    expect(n(w, 'Driver', 'alfaVC')).toBe(0.0039);
    expect(w.Driver!.ParState).toBe('E'.repeat(49));
    expect(n(w, 'Driver', 'Znom')).toBe(4);
    expect(w.Driver!.VCCon).toBe('1');
  });
  it('numbers keep 12 significant digits', () => {
    expect(num(1.23456789012345)).toBe('1.23456789012');
    expect(num(Number.NaN)).toBe('0');
  });
  it('a port that cannot fit is written with length 0, never negative', () => {
    const w = write(design({ type: 'ported', volumeL: 500, tuneHz: 90, portShape: 'round', portDiameterCm: 30 }));
    expect(n(w, 'VentRear', 'len')).toBe(0);
  });
  it('the SPL line is 10 log of the efficiency above 112.155 dB', () => {
    const w = parse(winisdDriverFile(P.customDriver(DRIVER_A))).Driver!;
    close(Number(w.SPL), 112.155 + 10 * Math.log10(Number(w.no)), 1e-3);
  });
});

describe('several drivers on a 6th-order band-pass (1.57)', () => {
  it('both ports are scaled with the count, as the front one is', () => {
    const d = design({ type: 'bandpass6', frontVolumeL: 20, tuneHz: 25, volumeL: 30, portShape: 'round', portDiameterCm: 10.2, bp6: { ...DEFAULT_DESIGN.bp6, rearTuneHz: 35, rearPortDiameterCm: 10.2 } });
    const one = write(d);
    const two = write(d, 2);
    close(n(two, 'Box', 'Sdrport'), 2 * n(one, 'Box', 'Sdrport'), 1e-9);
    close(n(two, 'VentRear', 'carea'), 2 * n(one, 'VentRear', 'carea'), 1e-9);
    close(n(two, 'Box', 'Sdfport'), 2 * n(one, 'Box', 'Sdfport'), 1e-9);
  });
});
