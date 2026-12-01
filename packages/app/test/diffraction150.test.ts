import * as P from '@soundsystemdesigner/physics';
import { describe, expect, it } from 'vitest';
import { withDriverAt } from '../src/braceedit';
import * as L from '../src/buildlist';
import * as LS from '../src/loudspeaker';
import * as S from '../src/system';

const speakerProject = (sp: LS.Loudspeaker): S.Project => S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'speaker', speaker: sp });
const at = (v: LS.LoudspeakerView, hz: number): number => v.levelDb[v.freqs.findIndex((f) => f >= hz)]!;

describe('1.50 baffle diffraction', () => {
  it('a speaker saved before 1.50 keeps the simple step; new speakers and junk get diffraction', () => {
    const old = { ...LS.defaultSpeaker('mtm'), diffraction: undefined } as Record<string, unknown>;
    delete old.diffraction;
    expect(LS.baffleModelOf(LS.sanitizeLoudspeaker(old))).toBe('step');
    expect(LS.baffleModelOf(LS.sanitizeLoudspeaker({ ...old, baffleStep: false }))).toBe('off');
    expect(LS.baffleModelOf(LS.defaultSpeaker())).toBe('diffraction');
    expect(LS.baffleModelOf(LS.sanitizeLoudspeaker(null))).toBe('diffraction');
    expect(LS.baffleModelOf(LS.sanitizeLoudspeaker(LS.defaultSpeaker('wtw')))).toBe('diffraction');
    for (const m of ['diffraction', 'step', 'off'] as const) expect(LS.baffleModelOf(LS.sanitizeLoudspeaker(LS.withBaffleModel(LS.defaultSpeaker(), m)))).toBe(m);
  });

  it('the simple step and Off give the 1.49 result even with the baffle laid out', () => {
    for (const id of LS.ARRANGEMENTS.map((a) => a.id)) {
      for (const m of ['step', 'off'] as const) {
        const sp = LS.withBaffleModel(LS.defaultSpeaker(id), m);
        const geo = L.speakerBaffle(speakerProject(sp));
        expect(LS.computeLoudspeaker(sp, geo)).toEqual(LS.computeLoudspeaker(sp));
      }
    }
  });

  it('without a layout, diffraction falls back to the simple step and says so', () => {
    const sp = LS.defaultSpeaker();
    const v = LS.computeLoudspeaker(sp);
    expect(v.diffraction).toBe(false);
    expect(v.levelDb).toEqual(LS.computeLoudspeaker(LS.withBaffleModel(sp, 'step')).levelDb);
    expect(v.notes.some((n) => n.startsWith('Diffraction needs the cabinet'))).toBe(true);
  });

  it('every starting point lays out a baffle with each slot on it, and keeps the old -6 dB in the bass', () => {
    for (const [i, t] of LS.SPEAKER_TEMPLATES.entries()) {
      const sp = LS.applySpeakerTemplate(LS.defaultSpeaker(), i);
      expect(LS.baffleModelOf(sp), t.label).toBe('diffraction');
      const geo = L.speakerBaffle(speakerProject(sp))!;
      const arr = LS.arrangementOf(sp.arrangement);
      expect(geo.spots.length, t.label).toBe(arr.layout.length);
      for (const k of arr.slots.keys()) expect(geo.spots.some((s) => s.slot === k), `${t.label} slot ${k}`).toBe(true);
      const d = LS.computeLoudspeaker(sp, geo);
      const s = LS.computeLoudspeaker(LS.withBaffleModel(sp, 'step'), geo);
      expect(d.diffraction).toBe(true);
      // far below the baffle's size both models are the same 6 dB down
      expect(Math.abs(at(d, 25) - at(s, 25)), t.label).toBeLessThan(0.15);
      expect(d.levelDb.every(Number.isFinite)).toBe(true);
    }
  });

  it('a tweeter near the top of a narrow baffle gets ripple the simple step has not', () => {
    const sp = LS.defaultSpeaker('two-way');
    const geo = L.speakerBaffle(speakerProject(sp))!;
    const d = LS.computeLoudspeaker(sp, geo);
    const s = LS.computeLoudspeaker(LS.withBaffleModel(sp, 'step'));
    const diff = d.levelDb.map((x, i) => x - s.levelDb[i]!).filter((_, i) => d.freqs[i]! > 1000);
    expect(Math.max(...diff) - Math.min(...diff)).toBeGreaterThan(1.5);
  });

  it('the baffle follows the cut list: a rectangle at the outside size, a tower narrowing to the top', () => {
    const sp = LS.defaultSpeaker('two-way');
    const geo = L.speakerBaffle(speakerProject(sp))!;
    const xs = geo.outline.map((p) => p[0]);
    const ys = geo.outline.map((p) => p[1]);
    expect(Math.max(...xs)).toBeCloseTo(sp.baffleWidthCm / 100, 9);
    expect(Math.max(...ys)).toBeCloseTo(sp.baffleHeightCm / 100, 9);
    const tower = L.speakerBaffle(speakerProject({ ...sp, boxShape: 'tower', taper: 0.7 }))!;
    const top = tower.outline.filter((p) => p[1] === 0).map((p) => p[0]);
    const bottom = tower.outline.filter((p) => p[1] > 0).map((p) => p[0]);
    expect(Math.abs(top[1]! - top[0]!)).toBeLessThan(Math.abs(bottom[1]! - bottom[0]!));
    // centred on the wide bottom, as narrow as the cut list's tower
    expect(top[0]! + top[1]!).toBeCloseTo(bottom[0]! + bottom[1]!, 9);
    const tg = L.computeBuild(speakerProject({ ...sp, boxShape: 'tower', taper: 0.7 })).bands[0]!.cabinets[0]!.taper!;
    expect(Math.abs(top[1]! - top[0]!)).toBeCloseTo(tg.narrowO, 9);
    for (const s of tower.spots) expect(P.edgeSources(tower.outline, s.x, s.y)).not.toBeNull();
  });

  it('a round-over pulls the response towards the simple step above the baffle size', () => {
    const sp = LS.defaultSpeaker('two-way');
    const geo = L.speakerBaffle(speakerProject(sp))!;
    const s = LS.computeLoudspeaker(LS.withBaffleModel(sp, 'step'));
    const dev = (v: LS.LoudspeakerView): number => v.levelDb.reduce((a, x, i) => (v.freqs[i]! > 2000 ? a + Math.abs(x - s.levelDb[i]!) : a), 0);
    expect(dev(LS.computeLoudspeaker({ ...sp, edgeRadiusMm: 25 }, geo))).toBeLessThan(dev(LS.computeLoudspeaker(sp, geo)));
  });

  it('a driver moved off the front baffle takes the simple step, and is named', () => {
    const p = withDriverAt(speakerProject(LS.defaultSpeaker('two-way')), 0, { k: 0, n: 2, at: { wall: 'top', dxCm: 0, dyCm: 0 } });
    const geo = L.speakerBaffle(p)!;
    const v = LS.computeLoudspeaker(p.speaker, geo);
    expect(geo.spots.length).toBe(1);
    expect(v.notes.some((n) => n.includes('not on the front baffle'))).toBe(true);
    // the moved tweeter (driver 1 is the top hole) takes the simple step: 6 dB down far below the baffle's size, against its level before any step
    const before = LS.computeLoudspeaker(LS.withBaffleModel(p.speaker, 'step')).slots[1]!.levelDb;
    const i = v.freqs.findIndex((f) => f >= 40);
    expect(v.slots[1]!.levelDb[i]! - before[i]!).toBeCloseTo(-6, 0);
  });

  it('the round-over is kept and clamped; none is not stored', () => {
    expect(LS.sanitizeLoudspeaker({ ...LS.defaultSpeaker(), edgeRadiusMm: 25 }).edgeRadiusMm).toBe(25);
    expect(LS.sanitizeLoudspeaker({ ...LS.defaultSpeaker(), edgeRadiusMm: 999 }).edgeRadiusMm).toBe(LS.EDGE_RADIUS_RANGE.max);
    expect('edgeRadiusMm' in LS.sanitizeLoudspeaker({ ...LS.defaultSpeaker(), edgeRadiusMm: 0 })).toBe(false);
  });

  it('a stored speaker with the step off but the diffraction flag set is Off', () => {
    const sp = LS.sanitizeLoudspeaker({ ...LS.defaultSpeaker(), baffleStep: false, diffraction: true });
    const geo = L.speakerBaffle(speakerProject(sp));
    expect(LS.computeLoudspeaker(sp, geo).levelDb).toEqual(LS.computeLoudspeaker(LS.withBaffleModel(sp, 'off')).levelDb);
  });

  it('a baffle firing at the floor has no layout', () => {
    const sp = LS.defaultSpeaker('two-way');
    const down = { ...sp, slots: sp.slots.map((s) => ({ ...s, design: { ...s.design, layout: { ...s.design.layout, facing: 'down' as const } } })) };
    expect(L.speakerBaffle(speakerProject(down))).toBeNull();
  });
});

describe('1.50 round-over field', () => {
  it('is a linear slider (it starts at 0, so a log slider cannot place 0)', () => {
    expect(LS.EDGE_RADIUS_RANGE.linear).toBe(true);
  });
});
