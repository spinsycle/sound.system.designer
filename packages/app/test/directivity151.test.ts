import { describe, expect, it } from 'vitest';
import * as L from '../src/buildlist';
import * as D from '../src/directivity';
import * as LS from '../src/loudspeaker';
import * as S from '../src/system';

const project = (sp: LS.Loudspeaker): S.Project => S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
const geoOf = (sp: LS.Loudspeaker): LS.BaffleGeo => L.speakerBaffle(project(sp))!;
const idx = (d: D.SpeakerDirectivity, hz: number): number => d.freqs.findIndex((f) => f >= hz);
const row = (d: D.SpeakerDirectivity, plane: 'hor' | 'ver', deg: number): number[] => d[plane][[-170, -160, -150, -140, -130, -120, -110, -100, -90, -80, -70, -60, -50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180].indexOf(deg)]!;

describe('1.51 speaker directivity', () => {
  it('on axis it is the 1.50 diffraction response, and in a wall the 1.50 Off response', () => {
    for (const i of [1, 4, 6]) {
      const sp = LS.applySpeakerTemplate(LS.defaultSpeaker(), i);
      const geo = geoOf(sp);
      // every 8th of the on-axis plot's frequencies: the same check at a fortieth of the work
      const pick = LS.SPEAKER_FREQS.map((_, j) => j).filter((j) => j % 8 === 0);
      const fs = pick.map((j) => LS.SPEAKER_FREQS[j]!);
      const d = D.speakerDirectivity(sp, geo, fs);
      const c = LS.computeLoudspeaker(sp, geo);
      d.on.forEach((v, i) => expect(v).toBeCloseTo(c.levelDb[pick[i]!]!, 9));
      const off = LS.withBaffleModel(sp, 'off');
      const dw = D.speakerDirectivity(off, geo, fs);
      const cw = LS.computeLoudspeaker(off, geo);
      dw.on.forEach((v, i) => expect(v).toBeCloseTo(cw.levelDb[pick[i]!]!, 9));
    }
  });

  it('is blocked on the simple step and without a layout, with the reason', () => {
    const sp = LS.defaultSpeaker();
    expect(D.directivityBlocked(LS.withBaffleModel(sp, 'step'), geoOf(sp))).toMatch(/Diffraction/);
    expect(D.directivityBlocked(sp, null)).toMatch(/laid out/);
    expect(D.directivityBlocked(sp, geoOf(sp))).toBeNull();
    expect(D.directivityBlocked(LS.withBaffleModel(sp, 'off'), geoOf(sp))).toBeNull();
  });

  it('a free-standing speaker is omni in the deep bass: DI near 0, and behind equals in front', () => {
    const sp = LS.applySpeakerTemplate(LS.defaultSpeaker(), 1);
    const d = D.speakerDirectivity(sp, geoOf(sp));
    const j = idx(d, 30);
    expect(Math.abs(d.di[j]!)).toBeLessThan(0.5);
    expect(Math.abs(row(d, 'hor', 180)[j]! - d.on[j]!)).toBeLessThan(0.5);
  });

  it('in a wall the bass radiates into half space: DI near 3 dB and nothing behind', () => {
    const sp = LS.withBaffleModel(LS.applySpeakerTemplate(LS.defaultSpeaker(), 1), 'off');
    const d = D.speakerDirectivity(sp, geoOf(sp));
    const j = idx(d, 30);
    expect(d.di[j]!).toBeGreaterThan(2.5);
    expect(d.di[j]!).toBeLessThan(3.5);
    expect(row(d, 'hor', 180)[j]!).toBeLessThan(d.on[j]! - 60);
  });

  it('the treble narrows: DI rises from the midrange to 15 kHz, and 60 degrees off falls below on axis', () => {
    const sp = LS.applySpeakerTemplate(LS.defaultSpeaker(), 4);
    const d = D.speakerDirectivity(sp, geoOf(sp));
    expect(d.di[idx(d, 15000)]!).toBeGreaterThan(d.di[idx(d, 500)]! + 3);
    const j = idx(d, 12000);
    expect(row(d, 'hor', 60)[j]!).toBeLessThan(d.on[j]! - 3);
    for (const k of ['lw', 'er', 'sp', 'pir', 'di', 'erdi'] as const) expect(d[k].every(Number.isFinite)).toBe(true);
  });

  it('a centred column is symmetric left to right; an MTM lobes up and down alike, a 2-way does not', () => {
    const mtm = LS.applySpeakerTemplate(LS.defaultSpeaker(), 5);
    expect(mtm.arrangement).toBe('mtm');
    const d = D.speakerDirectivity(mtm, geoOf(mtm));
    const j = idx(d, 2500);
    expect(row(d, 'hor', 30)[j]!).toBeCloseTo(row(d, 'hor', -30)[j]!, 6);
    // the baffle's edges are not symmetric about the tweeter (the column sits high), so the lobing is checked in a wall
    const wm = LS.withBaffleModel(mtm, 'off');
    const dw = D.speakerDirectivity(wm, geoOf(wm));
    expect(row(dw, 'ver', 30)[j]!).toBeCloseTo(row(dw, 'ver', -30)[j]!, 6);
    const two = LS.withBaffleModel(LS.applySpeakerTemplate(LS.defaultSpeaker(), 1), 'off');
    const t = D.speakerDirectivity(two, geoOf(two));
    expect(Math.abs(row(t, 'ver', 30)[j]! - row(t, 'ver', -30)[j]!)).toBeGreaterThan(0.5);
  });

  it('a driver alone has index listening window over sound power: about 3 dB for a small piston in a wall', () => {
    const sp = LS.withBaffleModel({ ...LS.applySpeakerTemplate(LS.defaultSpeaker(), 1), xover: [300, 400, 3000] }, 'off');
    const s = D.speakerDirectivity(sp, geoOf(sp), [300]).steps[0]!;
    expect(s.lowerDi).toBeGreaterThan(2.6);
    expect(s.lowerDi).toBeLessThan(3.4);
    expect(s.upperDi).toBeGreaterThan(2.6);
  });

  it('a big woofer crossed high to a small tweeter is warned; the same pair crossed low is not', () => {
    const base = LS.applySpeakerTemplate(LS.defaultSpeaker(), 4);
    const high = { ...base, xover: [4500, ...base.xover.slice(1)] };
    const dh = D.speakerDirectivity(high, geoOf(high));
    expect(dh.steps[0]!.lowerDi).toBeGreaterThan(dh.steps[0]!.upperDi);
    expect(dh.warnings.some((w) => w.includes('beams more'))).toBe(true);
    const low = { ...base, xover: [1200, ...base.xover.slice(1)] };
    expect(D.speakerDirectivity(low, geoOf(low)).warnings).toEqual([]);
  });
});

describe('1.51 VituixCAD export', () => {
  it('writes every driver at both orbits with ARTA-style names, the impedances and a readme, in a valid zip', async () => {
    const { zipFiles, crc32 } = await import('../src/zip');
    const sp = LS.applySpeakerTemplate(LS.defaultSpeaker(), 5); // MTM: two mids and a tweeter
    const files = D.vituixFiles(sp, geoOf(sp), 'My MTM', [100, 1000, 10000]);
    const frd = files.filter((f) => f.name.endsWith('.frd'));
    expect(frd.length).toBe(3 * (36 + 35));
    expect(files.filter((f) => f.name.endsWith('.zma')).length).toBe(2);
    expect(files.some((f) => f.name === 'My-MTM_readme.txt')).toBe(true);
    expect(frd.some((f) => f.name === 'My-MTM_2-Midranges-1_hor_deg+30.frd')).toBe(true);
    expect(frd.some((f) => f.name === 'My-MTM_Tweeter_ver_deg-170.frd')).toBe(true);
    expect(frd.some((f) => f.name.includes('_ver_deg+0'))).toBe(false);
    const rows = frd[0]!.text.split(/\r?\n/).filter((l) => l && !l.startsWith('*'));
    expect(rows.length).toBe(3);
    for (const r of rows) expect(r.split(/\t/).map(Number).every(Number.isFinite)).toBe(true);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const z = zipFiles(files);
    const dv = new DataView(z.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const end = z.length - 22;
    expect(dv.getUint32(end, true)).toBe(0x06054b50);
    expect(dv.getUint16(end + 10, true)).toBe(files.length);
  });
});
