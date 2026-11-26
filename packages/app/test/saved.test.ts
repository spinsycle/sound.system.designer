// 1.35 pass condition: every saved-item type round-trips through a file and the library, damaged or foreign files are refused
// in plain words, and using an item copies it into the design through the sanitiser.
import { describe, expect, it } from 'vitest';
import * as V from '../src/saved';
import * as S from '../src/system';
import { serializeProject } from '../src/projectfile';
import { applyToDesign } from '../src/crossoverapply';

const NOW = '2026-11-26';
let n = 0;
const mint = (): string => `id-${++n}`;
const roots = S.applyTemplate(S.DEFAULT_PROJECT, S.TEMPLATES.findIndex((t) => t.label.includes('roots dub')));
const p: S.Project = { ...roots, selected: 1, xo: { ...roots.xo, ways: 3, mode: 'passive', order: 2 } };

describe('saved items', () => {
  for (const type of V.ITEM_TYPES) {
    it(`a ${type} round-trips through its own file`, () => {
      const it0 = V.makeItem(p, type, `My ${type}`, NOW, mint);
      const text = V.serializeItem(it0);
      expect(JSON.parse(text).kind).toBe(V.ITEM_KIND);
      expect(V.itemFileName(it0).endsWith(V.TYPE_EXT[type])).toBe(true);
      const r = V.parseSavedFile(text, NOW, mint);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.items).toHaveLength(1);
      expect({ ...r.items[0]!, id: '' }).toEqual({ ...it0, id: '' });
    });
  }

  it('the payload is the design itself, unchanged by the sanitiser', () => {
    expect(V.makeItem(p, 'box', 'b', NOW, mint).item).toEqual({ design: p.bands[1]!.design, build: p.bands[1]!.build, perBox: p.bands[1]!.perBox });
    expect(V.makeItem(p, 'crossover', 'x', NOW, mint).item).toEqual(p.xo);
    expect(V.makeItem(p, 'speaker', 's', NOW, mint).item).toEqual(p.speaker);
  });

  it('files that are not saved items are refused in plain words', () => {
    const bad = (t: string): string => {
      const r = V.parseSavedFile(t, NOW, mint);
      return r.ok ? 'opened' : r.error;
    };
    expect(bad('not json')).toMatch(/not valid JSON/);
    expect(bad('[]')).toMatch(/is not a saved/);
    expect(bad(JSON.stringify({ kind: 'other', version: 1 }))).toMatch(/is not a saved/);
    expect(bad(serializeProject(p))).toMatch(/Open project/);
    expect(bad(JSON.stringify({ kind: V.ITEM_KIND, version: 0, type: 'box', item: {} }))).toMatch(/no valid version/);
    expect(bad(JSON.stringify({ kind: V.ITEM_KIND, version: 99, type: 'box', item: {} }))).toMatch(/newer version/);
    expect(bad(JSON.stringify({ kind: V.ITEM_KIND, version: 1, type: 'boat', item: {} }))).toMatch(/no box, system or crossover/);
    expect(bad(JSON.stringify({ kind: V.ITEM_KIND, version: 1, type: 'box', item: 7 }))).toMatch(/no box, system or crossover/);
    expect(bad(' '.repeat(V.MAX_ITEM_BYTES + 1))).toMatch(/too large/);
  });

  it('a hand-edited item is made valid, never trusted', () => {
    const j = JSON.parse(V.serializeItem(V.makeItem(p, 'system', 'sys', NOW, mint)));
    j.item.nBands = 99;
    j.item.distanceM = 1e9;
    j.name = '';
    const r = V.parseSavedFile(JSON.stringify(j), NOW, mint);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const it0 = r.items[0]!;
    expect(it0.name).toBe('PA system');
    if (it0.type !== 'system') throw new Error('type');
    expect(it0.item.nBands).toBe(S.MAX_BANDS);
    expect(it0.item.distanceM).toBe(S.DISTANCE_RANGE.max);
  });
});

describe('the library', () => {
  const mem = (): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  };

  it('saves and loads, and a corrupted entry does not lose the good ones', () => {
    const store = mem();
    const items = [V.makeItem(p, 'box', 'A', NOW, mint), V.makeItem(p, 'crossover', 'B', NOW, mint)];
    expect(V.saveLibrary(items, store)).toBe(true);
    expect(V.loadLibrary(store, NOW)).toEqual(items);
    store.setItem(V.LIBRARY_KEY, JSON.stringify([items[0], { type: 'nope' }, 5, items[1], items[1]]));
    expect(V.loadLibrary(store, NOW)).toEqual(items);
    store.setItem(V.LIBRARY_KEY, '{broken');
    expect(V.loadLibrary(store, NOW)).toEqual([]);
    expect(V.saveLibrary(items, null)).toBe(false);
  });

  it('export and import: same type and name replaces and keeps the id, others are added', () => {
    const a = V.makeItem(p, 'box', 'Sub bin', NOW, mint);
    const b = V.makeItem(p, 'crossover', 'Sub bin', NOW, mint);
    const r = V.parseSavedFile(V.exportLibrary([a, b]), NOW, mint);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const changed = { ...r.items[0]!, id: 'other', notes: 'new' } as V.SavedItem;
    const m = V.mergeItems([a], [changed, b, V.makeItem(p, 'car', 'Car', NOW, mint)]);
    expect([m.added, m.replaced]).toEqual([2, 1]);
    expect(m.items[0]!.id).toBe(a.id);
    expect(m.items[0]!.notes).toBe('new');
  });

  it('rename, notes and remove', () => {
    const a = V.makeItem(p, 'box', 'A', NOW, mint);
    expect(V.editItem([a], a.id, { name: '  ' })[0]!.name).toBe('A');
    expect(V.editItem([a], a.id, { name: 'B', notes: 'n' })[0]).toMatchObject({ name: 'B', notes: 'n' });
    expect(V.removeItem([a], a.id)).toEqual([]);
  });
});

describe('using an item', () => {
  it('a box goes into the chosen band and nothing else changes', () => {
    const box = V.makeItem(p, 'box', 'Mid', NOW, mint);
    const q = V.applyItem(roots, box, 3);
    expect(q.bands[3]!.design).toEqual(p.bands[1]!.design);
    expect(q.bands[3]!.trimDb).toBe(roots.bands[3]!.trimDb);
    expect(q.bands[0]).toEqual(roots.bands[0]);
    expect([q.view, q.selected]).toEqual(['box', 3]);
  });

  it('a system keeps the project name, shop, invoice and other kinds', () => {
    const sys = V.makeItem(p, 'system', 'Rig', NOW, mint);
    const other = { ...S.DEFAULT_PROJECT, name: 'mine' };
    const q = V.applyItem(other, sys);
    expect([q.nBands, q.xover, q.bands]).toEqual([p.nBands, p.xover, p.bands]);
    expect([q.name, q.shop, q.speaker, q.xo]).toEqual([other.name, other.shop, other.speaker, other.xo]);
  });

  it('a saved crossover applies to a design through the Crossover page rules', () => {
    const xo = V.makeItem(p, 'crossover', 'X', NOW, mint);
    const q = V.applyItem(S.DEFAULT_PROJECT, xo);
    expect(q.xo).toEqual(p.xo);
    expect(applyToDesign(q, 'system').ok).toBe(false); // 1 band against 3 ways
    expect(applyToDesign({ ...q, nBands: 3 }, 'system').ok).toBe(true);
  });
});
