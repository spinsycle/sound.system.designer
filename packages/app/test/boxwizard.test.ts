// 1.36 pass condition: each wizard step shows only its parts (no step = the whole page), a draft never touches the design until
// it is used, a fresh draft resets only what is being built, and Finish needs a name.
import { describe, expect, it } from 'vitest';
import * as W from '../src/boxwizard';
import * as S from '../src/system';

const roots = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label.includes('roots dub')));
const NOW = '2026-11-26';

describe('steps', () => {
  it('every kind starts with What and ends with Finish, ids unique', () => {
    for (const kind of ['box', 'speaker', 'car', 'crossover'] as const) {
      const ids = W.BOX_STEPS[kind].map((s) => s.id);
      expect(ids[0]).toBe('start');
      expect(ids.at(-1)).toBe('finish');
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('outside the wizard every part shows; in a step only its own', () => {
    expect(W.shows('box', undefined, 'anything')).toBe(true);
    expect(W.shows('box', 'driver', 'driver')).toBe(true);
    expect(W.shows('box', 'driver', 'cookbook')).toBe(false);
    expect(W.shows('box', 'tune', 'cookbook')).toBe(true);
    expect(W.shows('box', 'build', 'cabinet')).toBe(true);
    expect(W.shows('box', 'check', 'result')).toBe(true);
    expect(W.shows('car', 'install', 'sub')).toBe(false);
    expect(W.shows('speaker', 'drivers', 'slots')).toBe(true);
    expect(W.shows('box', 'finish', 'response')).toBe(false);
  });

  it('every middle step of every kind shows something', () => {
    for (const kind of ['box', 'speaker', 'car', 'crossover'] as const)
      for (const s of W.BOX_STEPS[kind].slice(1, -1)) {
        const any = ['driver', 'boxtype', 'boxfields', 'cabinet', 'result', 'speaker', 'slots', 'readouts', 'install', 'sub', 'enclosure', 'loud', 'ways', 'drivers', 'points', 'align', 'circuit', 'parts'].some((part) => W.shows(kind, s.id, part));
        expect(any, `${kind}/${s.id}`).toBe(true);
      }
  });
});

describe('drafts', () => {
  it('from what is there: the draft is the band as it stands, on a copy', () => {
    const d = W.startDraft(roots, 'box', 2, false);
    expect([d.band, d.name]).toEqual([2, 'Mid box']);
    expect(d.project.bands[2]).toEqual(roots.bands[2]);
    expect(d.project).not.toBe(roots);
  });

  it('fresh resets only the band being built', () => {
    const d = W.startDraft(roots, 'box', 0, true);
    expect(d.project.bands[0]!.design).toEqual(S.DEFAULT_PROJECT.bands[0]!.design);
    expect(d.project.bands[1]).toEqual(roots.bands[1]);
    expect(d.project.bands[0]!.trimDb).toBe(roots.bands[0]!.trimDb);
    const sp = W.startDraft({ ...roots, speaker: { ...roots.speaker, baffleWidthCm: 50 } }, 'speaker', 0, true);
    expect(sp.project.speaker).toEqual(S.DEFAULT_PROJECT.speaker);
    expect(sp.project.kind).toBe('speaker');
  });

  it('a band beyond the system is clamped', () => {
    expect(W.startDraft({ ...roots, nBands: 2 }, 'box', 3, false).band).toBe(1);
  });

  it('finish needs a name', () => {
    const d = W.startDraft(roots, 'car', 0, false);
    expect(W.blocker(d, 'finish')).toBe('');
    expect(W.blocker({ ...d, name: '  ' }, 'finish')).toMatch(/name/);
    expect(W.blocker({ ...d, name: '' }, 'check')).toBe('');
  });

  it('using a draft puts the edited box into its band and nothing else', () => {
    const d = W.startDraft(roots, 'box', 1, false);
    const edited = { ...d, project: { ...d.project, bands: d.project.bands.map((b, k) => (k === 1 ? { ...b, design: { ...b.design, volumeL: 33 } } : b)) } };
    const q = W.applyDraft(roots, edited, NOW);
    expect(q.bands[1]!.design.volumeL).toBe(33);
    expect(q.bands[0]).toEqual(roots.bands[0]);
    expect(q.bands[1]!.trimDb).toBe(roots.bands[1]!.trimDb);
    const it0 = W.draftItem(edited, NOW, () => 'x');
    expect([it0.type, it0.name]).toEqual(['box', 'Low-mid box']);
  });

  it('a speaker or car draft lands on its own page', () => {
    expect(W.applyDraft(roots, W.startDraft(roots, 'speaker', 0, false), NOW).kind).toBe('speaker');
    expect(W.applyDraft(roots, W.startDraft(roots, 'car', 0, false), NOW).kind).toBe('car');
  });
});

describe('crossover wizard (1.37)', () => {
  const p = { ...roots, xo: { ...roots.xo, ways: 3, order: 2 } };

  it('the Apply to the design section never shows in a step, only outside the wizard', () => {
    for (const s of W.BOX_STEPS.crossover) expect(W.shows('crossover', s.id, 'apply')).toBe(false);
    expect(W.shows('crossover', undefined, 'apply')).toBe(true);
  });

  it('a draft keeps the crossover, or starts fresh, and nothing else changes', () => {
    expect(W.startDraft(p, 'crossover', 0, false).project.xo).toEqual(p.xo);
    const f = W.startDraft(p, 'crossover', 0, true);
    expect(f.project.xo).toEqual(S.DEFAULT_PROJECT.xo);
    expect([f.project.bands, f.project.speaker, f.name]).toEqual([p.bands, p.speaker, 'Crossover']);
  });

  it('using it puts the crossover on the Crossover page; the item is a crossover', () => {
    const d = W.startDraft(p, 'crossover', 0, false);
    const q = W.applyDraft(S.DEFAULT_PROJECT, d, NOW);
    expect([q.kind, q.xo]).toEqual(['crossover', p.xo]);
    expect(W.draftItem(d, NOW, () => 'x').type).toBe('crossover');
  });
});

describe('system wizard (1.38)', () => {
  const p = { ...roots, name: 'mine', nBands: 2 };

  it('starts with What, ends with Finish, every middle step shows the system level', () => {
    const ids = W.SYSTEM_STEPS.map((s) => s.id);
    expect([ids[0], ids.at(-1), new Set(ids).size]).toEqual(['start', 'finish', ids.length]);
    for (const s of W.SYSTEM_STEPS.slice(1, -1)) expect(W.shows('system', s.id, 'chart'), s.id).toBe(true);
  });

  it('the page\'s own starting-point picker never shows in a step (the What step has its own)', () => {
    for (const s of W.SYSTEM_STEPS) expect(W.shows('system', s.id, 'template')).toBe(false);
    expect(W.shows('system', undefined, 'template')).toBe(true);
  });

  it('from the system as it is: the same bands, on the System page', () => {
    const d = W.startSystemDraft({ ...p, kind: 'speaker', view: 'build' }, { from: 'current' });
    expect([d.nBands, d.bands, d.kind, d.view]).toEqual([2, p.bands, 'system', 'system']);
  });

  it('from a starting point: that template, keeping the project name, shop and speaker', () => {
    const k = S.TEMPLATES.findIndex((t) => t.label === '3-way PA');
    const d = W.startSystemDraft(p, { from: 'template', index: k });
    expect(d).toEqual(S.sanitizeProject({ ...S.applyTemplate(p, k), kind: 'system', view: 'system', selected: 0 }));
    expect([d.nBands, d.name, d.shop, d.speaker]).toEqual([3, 'mine', p.shop, p.speaker]);
  });

  it('fresh: the default system, keeping everything else', () => {
    const d = W.startSystemDraft(p, { from: 'fresh' });
    expect([d.nBands, d.xover, d.bands]).toEqual([S.DEFAULT_PROJECT.nBands, S.DEFAULT_PROJECT.xover, S.DEFAULT_PROJECT.bands]);
    expect([d.name, d.xo, d.car]).toEqual(['mine', p.xo, p.car]);
  });
});
