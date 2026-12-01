import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import * as L from '../src/buildlist';
import * as S from '../src/system';

const withBaffle = (p: S.Project, k: number, baffle: B.BuildOpts['baffle']): S.Project =>
  S.sanitizeProject({ ...p, bands: p.bands.map((b, i) => (i === k ? { ...b, build: { ...b.build, baffle } } : b)) });
const at = (v: S.SystemView, k: number, hz: number): number => v.bands[k]!.levelDb[v.freqs.findIndex((f) => f >= hz)]!;

describe('1.51 PA band baffle', () => {
  it('every band is in half space unless it asks: every starting point is unchanged, with or without layouts', () => {
    for (const t of S.TEMPLATES.keys()) {
      const p = S.applyTemplate(S.DEFAULT_PROJECT, t);
      expect(p.bands.every((b) => b.build.baffle === undefined)).toBe(true);
      expect(S.computeSystem(p, L.bandBaffles(p))).toEqual(S.computeSystem(p));
    }
  });

  it('the setting is kept and cleaned', () => {
    expect(B.sanitizeBuild({ ...B.DEFAULT_BUILD, baffle: 'diffraction' }).baffle).toBe('diffraction');
    expect(B.sanitizeBuild({ ...B.DEFAULT_BUILD, baffle: 'step' }).baffle).toBe('step');
    expect('baffle' in B.sanitizeBuild({ ...B.DEFAULT_BUILD, baffle: 'nonsense' })).toBe(false);
  });

  it('a free-standing top loses 6 dB far below its baffle size, with ripple above it under diffraction', () => {
    const base = S.applyTemplate(S.DEFAULT_PROJECT, 1);
    const top = base.nBands - 1;
    const off = S.computeSystem(base);
    for (const m of ['diffraction', 'step'] as const) {
      const p = withBaffle(base, top, m);
      const geos = L.bandBaffles(p);
      expect(geos[top]).not.toBeNull();
      const v = S.computeSystem(p, geos);
      const dropDb = at(v, top, 20) - at(off, top, 20);
      expect(dropDb).toBeLessThan(-5.5);
      expect(dropDb).toBeGreaterThan(-6.2);
      expect(v.notes.some((n) => n.includes(m === 'diffraction' ? 'edge diffraction' : 'simple baffle step'))).toBe(true);
      // the other bands do not move
      for (let k = 0; k < top; k++) expect(v.bands[k]!.levelDb).toEqual(off.bands[k]!.levelDb);
    }
  });

  it('without its layout (the Brief, the wizard) a band asking for a baffle stays in half space and says so', () => {
    const p = withBaffle(S.applyTemplate(S.DEFAULT_PROJECT, 1), 0, 'diffraction');
    const v = S.computeSystem(p);
    expect(v.bands[0]!.levelDb).toEqual(S.computeSystem(S.applyTemplate(S.DEFAULT_PROJECT, 1)).bands[0]!.levelDb);
    expect(v.notes.some((n) => n.includes('taken on the ground'))).toBe(true);
  });

  it('a transmission-line band has no flat baffle either (its driver sits on a column)', () => {
    const p0 = S.applyTemplate(S.DEFAULT_PROJECT, 1);
    const p = S.sanitizeProject({ ...p0, bands: p0.bands.map((b, i) => (i === 0 ? { ...b, design: { ...b.design, type: 'tqwt' as const }, build: { ...b.build, baffle: 'diffraction' as const } } : b)) });
    expect(L.bandBaffles(p)[0]).toBeNull();
  });

  it('no horn band takes a baffle, even a folded scoop whose driver sits on its front', () => {
    let horns = 0;
    for (const t of S.TEMPLATES.keys()) {
      const p0 = S.applyTemplate(S.DEFAULT_PROJECT, t);
      p0.bands.slice(0, p0.nBands).forEach((b, k) => {
        if (b.design.type !== 'horn') return;
        horns++;
        expect(L.bandBaffles(withBaffle(p0, k, 'diffraction'))[k], `template ${t} band ${k}`).toBeNull();
      });
    }
    expect(horns).toBeGreaterThan(10);
  });
});
