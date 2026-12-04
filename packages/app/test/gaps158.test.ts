// Gaps the full mutation pass after 1.58.0 found: each test fails on one mutation that every other test let through.
import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as Br from '../src/brief';
import * as L from '../src/buildlist';
import * as Lo from '../src/loudspeaker';
import * as D from '../src/layout3d';
import * as M from '../src/model';
import { sanitizePlacement } from '../src/placement';
import { DEFAULT_ROOM, type RoomSource, flatness, seatTransfers } from '../src/roomplan';
import * as S from '../src/system';
import * as W from '../src/walls';

const proj = (design: Partial<M.Design>, build: Partial<S.Band['build']> = {}): S.Project =>
  S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, portAuto: false, ...design }), build }] });
const d8 = (more: Partial<M.Design> = {}): M.Design =>
  M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, portAuto: false, type: 'bandpass8', volumeL: 120, frontVolumeL: 90, tuneHz: 45, bp8: { innerVolumeL: 70, innerTuneHz: 70, innerPortDiameterCm: 15, layout: 'vented' }, ...more });

describe('band-pass ports', () => {
  it("the 8th order's rear port is built at the rear port's diameter, not the front one's", () => {
    const d = d8({ volumeL: 40, portDiameterCm: 12, bp6: { ...M.DEFAULT_DESIGN.bp6, rearTuneHz: 35, rearPortDiameterCm: 10 } });
    const diameters = L.computeBuild(proj(d)).bands[0]!.ports.map((x) => Math.round(x.diameterM * 100));
    expect(diameters).toContain(10);
  });
  it("the 8th order's front port length does not follow the rear chamber", () => {
    const len = (volumeL: number): string => M.compute(d8({ volumeL })).readouts.find((r) => r.label.startsWith('Port length'))!.value;
    expect(len(200)).toBe(len(120));
  });
});

describe('3D positions', () => {
  it("a TQWT column's driver marker sits at the driver's height", () => {
    const driver = M.driverOf({ ...M.DEFAULT_DESIGN, driverClass: 1 });
    const p = proj({ driverClass: 1, type: 'tqwt', tl: M.tqwtSettingsFor(driver) });
    const lay = D.layout3d(L.computeBuild(p), p);
    expect(lay.discs.find((x) => x.kind === 'driver')!.center[1]).toBeCloseTo(lay.drivers[0]!.flange[1], 12);
  });
  it("a back-wall port's tube has the port's radius", () => {
    const s = Lo.defaultSpeaker('two-way');
    Object.assign(s.slots[0]!.design, { type: 'ported', tuneHz: 50, portDiameterCm: 4, portAuto: false });
    s.portPos = { place: 'rear', dxCm: 0, dyCm: 0 };
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: Lo.sanitizeLoudspeaker(s) });
    expect(D.layout3d(L.computeBuild(p), p).tubes.find((t) => t.port?.wall === 'back')!.radius).toBeCloseTo(0.02, 9);
  });
  it("a tower brace's window is centred on the brace", () => {
    const p = proj({ type: 'sealed', volumeL: 100 }, { ...B.DEFAULT_BUILD, shape: 'tower', taper: 0.5, brace: 'single' });
    const v = L.computeBuild(p);
    const brace = D.layout3d(v, p).prisms.find((x) => x.kind === 'brace')!;
    expect(brace.holes![0]!.u).toBeCloseTo(v.bands[0]!.cabinets[0]!.taper!.wideI / 2, 12);
  });
  it('a rectangular duct on another wall is solid out to its panels', () => {
    const tube: D.Tube3 = { band: 0, center: [0, 0, 0], radius: 0.05, length: 0.2, dir: [1, 0, 0], across: [0, 0, 1], rect: { w: 0.1, h: 0.06, t: 0.018 } };
    expect(D.inTube(tube, [0.1, 0, 0.059])).toBe(true);
    expect(D.inTube(tube, [0.1, 0.039, 0])).toBe(true);
    expect(D.inTube(tube, [0.1, 0, 0.07])).toBe(false);
  });
});

describe('cabinet geometry', () => {
  it("a tower brace whose bars would meet at the narrow end is solid", () => {
    const g = P.solveTaper(0.02, 0, 1, 4, 1, 0.2, 'height', 0.018, 'single');
    expect(g.narrowI).toBeLessThan(0.1);
    expect(g.hI).toBeGreaterThan(0.1);
    expect(g.braceM3).toBeCloseTo(((g.wideI + g.narrowI) / 2) * g.hI * 0.018, 9);
  });
  it('two right trapezoids pair into a unit no wider than the pair', () => {
    const piece: P.NestPiece = { l: 0.5, w: 0.4, poly: [[0, 0], [0.5, 0], [0.3, 0.4], [0, 0.4]] };
    expect(P.packNested([piece, piece], 0.9, 0.45, 0.003).sheets).toBe(1);
  });
  it('a hole pushed past a sloping edge stops against it, not in the middle of the wall', () => {
    const poly: [number, number][] = [[0, 0], [1, 0], [0.6, 1], [0, 1]];
    const hole = { w: 0.1, h: 0.1, round: true };
    const at = W.holdIn({ poly, w: 1, h: 1 } as unknown as W.WallFrame, 0.02, 0.9, 0.8, hole);
    expect(at.fits).toBe(true);
    expect(W.edgeRoom(poly, at.cx, at.cy, hole)).toBeCloseTo(0.02, 6);
  });
  it("the outer baffle's fit check is for its driver holes only", () => {
    const libDriver = { id: 'w', name: 'Test 12', fs: 30, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400, cutoutWM: 0.282, outsideDiaM: 0.31, depthM: 0.14, flangeM: 0.01 };
    const p = proj({ driverClass: M.CUSTOM_CLASS, libDriver, type: 'ported', volumeL: 60, tuneHz: 35, portDiameterCm: 10 }, { ...B.DEFAULT_BUILD, doubleBaffle: true, portAt: [{ dxCm: 500, dyCm: 0 }] });
    const w = L.computeBuild(p).bands[0]!.warnings;
    // the port is dragged to the edge, closer than the margin a fit check asks for: only the driver holes are checked on the outer baffle
    expect(w.filter((x) => x.includes('(outer baffle)'))).toEqual([]);
  });
});

describe('placement, room and brief', () => {
  it('a corner (3 boundaries) is kept', () => {
    expect(sanitizePlacement({ boundary: 3, distM: 1 }).boundary).toBe(3);
  });
  it('a delayed sub lags: 5 ms at 50 Hz is a quarter turn behind', () => {
    const flat: RoomSource = { id: 'band:0', label: 'flat', p: () => P.cx(1) };
    const at = (delayMs: number) => seatTransfers({ ...DEFAULT_ROOM, subs: [{ ...DEFAULT_ROOM.subs[0]!, delayMs }] }, [flat])(50)[0]!;
    const now = at(0);
    const late = at(5);
    expect(late.re).toBeCloseTo(now.im, 9);
    expect(late.im).toBeCloseTo(-now.re, 9);
  });
  it('flatness is the standard deviation: 0 and 2 dB give 1 dB', () => {
    expect(flatness([[0, 2]], [50, 60])).toBeCloseTo(1, 12);
  });
  it('the prompt insists on all three fields both times it asks for three', () => {
    expect(Br.systemPrompt('box').match(/ALWAYS include all three/g)).toHaveLength(2);
  });
});
