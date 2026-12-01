// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Saved designs (1.35): a PA band box, a home speaker, a car sub, a PA system or a crossover kept on its own, in the app's library
// and as a file of its own to share. Every item is read back through the design's own sanitiser, so a damaged or hand-edited file
// can never produce an invalid design. Using an item copies it into the design; nothing links back to the library.
import { hasMeasuredSnapshot } from './curves';
import type { Band, Project } from './system';
import { sanitizeProject } from './system';
import type { Loudspeaker } from './loudspeaker';
import type { CarSub } from './carsub';
import type { XoState } from './crossover';
import { slug } from './export';
import { type Store } from './probe/library';
import { newId } from './drivers/library';
import { isObj } from './units';

export const ITEM_KIND = 'sound-system-designer-item';
/** The newest versions this app reads (2: a driver snapshot with measured curves, 1.53) and the ones it writes when there are none. */
export const ITEM_VERSION = 2;
export const LIBRARY_KIND = 'sound-system-designer-library';
export const LIBRARY_VERSION = 2;
export const LIBRARY_KEY = 'soundsystemdesigner.library.v1';
/** One item is a few kilobytes; a whole library a few hundred at most. */
export const MAX_ITEM_BYTES = 2_000_000;
export const MAX_LIBRARY_BYTES = 5_000_000;
export const MAX_ITEMS = 2000;

export type ItemType = 'box' | 'speaker' | 'car' | 'system' | 'crossover';
export const ITEM_TYPES: readonly ItemType[] = ['box', 'speaker', 'car', 'system', 'crossover'];
export const TYPE_LABEL: Record<ItemType, string> = { box: 'PA box', speaker: 'Home speaker', car: 'Car sub', system: 'PA system', crossover: 'Crossover' };
/** In a sentence: "Save PA box to library", "No saved PA boxes yet". */
export const TYPE_WORD: Record<ItemType, string> = { box: 'PA box', speaker: 'home speaker', car: 'car sub', system: 'PA system', crossover: 'crossover' };
export const TYPE_PLURAL: Record<ItemType, string> = { box: 'PA boxes', speaker: 'home speakers', car: 'car subs', system: 'PA systems', crossover: 'crossovers' };
export const TYPE_EXT: Record<ItemType, string> = { box: '.ssd-box.json', speaker: '.ssd-speaker.json', car: '.ssd-car.json', system: '.ssd-system.json', crossover: '.ssd-xo.json' };

/** A PA band's box: the design and its cabinet build, without the system's amp, trim and driver count. */
export type BoxItem = Pick<Band, 'design' | 'build' | 'perBox'>;
/** A PA system: the bands and crossover, without the shop, units, invoice or the other design kinds. */
export type SystemItem = Pick<Project, 'nBands' | 'xover' | 'xoShape' | 'bands' | 'lowestHz' | 'distanceM'>;
export interface Payloads {
  box: BoxItem;
  speaker: Loudspeaker;
  car: CarSub;
  system: SystemItem;
  crossover: XoState;
}

export type SavedItem = { [T in ItemType]: { id: string; type: T; name: string; notes: string; savedAt: string; item: Payloads[T] } }[ItemType];

const text = (x: unknown, max: number, fallback: string): string => (typeof x === 'string' ? x.slice(0, max) : fallback);

/** The payload taken from a project: what "Save to library" stores for each type. */
export function payloadOf<T extends ItemType>(p: Project, type: T): Payloads[T] {
  const b = p.bands[p.selected]!;
  const all: Payloads = {
    box: { design: b.design, build: b.build, perBox: b.perBox },
    speaker: p.speaker,
    car: p.car,
    system: { nBands: p.nBands, xover: p.xover, xoShape: p.xoShape, bands: p.bands, lowestHz: p.lowestHz, distanceM: p.distanceM },
    crossover: p.xo,
  };
  return all[type];
}

/** Any stored payload to a valid one, through the project sanitiser. Null when it is not an object at all. */
export function sanitizePayload<T extends ItemType>(type: T, raw: unknown): Payloads[T] | null {
  if (!isObj(raw)) return null;
  const wrap: Record<ItemType, () => unknown> = {
    // the box's drivers are one cabinet's worth, so the count is perBox for the sanitiser's divisor check
    box: () => sanitizeProject({ bands: [{ design: raw.design, build: raw.build, count: raw.perBox, perBox: raw.perBox }] }).bands[0]!,
    speaker: () => sanitizeProject({ speaker: raw }).speaker,
    car: () => sanitizeProject({ car: raw }).car,
    system: () => sanitizeProject(raw),
    crossover: () => sanitizeProject({ xo: raw }).xo,
  };
  const s = wrap[type]() as Record<string, unknown>;
  if (type === 'box') return { design: s.design, build: s.build, perBox: s.perBox } as Payloads[T];
  if (type === 'system') {
    const p = s as unknown as Project;
    return { nBands: p.nBands, xover: p.xover, xoShape: p.xoShape, bands: p.bands, lowestHz: p.lowestHz, distanceM: p.distanceM } as Payloads[T];
  }
  return s as Payloads[T];
}

/** One stored item to a valid one, or null if it cannot be one. */
export function parseItem(raw: unknown, now: string, mint: () => string = newId): SavedItem | null {
  if (!isObj(raw) || !ITEM_TYPES.includes(raw.type as ItemType)) return null;
  const type = raw.type as ItemType;
  const item = sanitizePayload(type, raw.item);
  if (!item) return null;
  const id = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 80 ? raw.id : mint();
  return { id, type, name: text(raw.name, 80, TYPE_LABEL[type]).trim() || TYPE_LABEL[type], notes: text(raw.notes, 2000, ''), savedAt: text(raw.savedAt, 30, now), item } as SavedItem;
}

/** A new library item from the current design. */
export const makeItem = <T extends ItemType>(p: Project, type: T, name: string, now: string, mint: () => string = newId): SavedItem =>
  parseItem({ id: mint(), type, name, notes: '', savedAt: now, item: payloadOf(p, type) }, now, mint)!;

// -- one item as a file ------------------------------------------------------------------------------------------------

export function serializeItem(it: SavedItem): string {
  const { id: _id, ...rest } = it;
  return JSON.stringify({ kind: ITEM_KIND, version: hasMeasuredSnapshot(rest) ? ITEM_VERSION : 1, ...rest }, null, 2) + '\n';
}
export const itemFileName = (it: SavedItem): string => `${slug(it.name)}${TYPE_EXT[it.type]}`;

export type ParsedFile = { ok: true; items: SavedItem[] } | { ok: false; error: string };

/** Shared envelope checks for an item file and a library file: size, JSON, kind, version. */
function envelope(textIn: string, kind: string, version: number, maxBytes: number, what: string): { ok: true; f: Record<string, unknown> } | { ok: false; error: string } {
  if (textIn.length > maxBytes) return { ok: false, error: `That file is too large to be ${what}.` };
  let raw: unknown;
  try {
    raw = JSON.parse(textIn);
  } catch {
    return { ok: false, error: `That file is not valid JSON, so it is not ${what}.` };
  }
  if (!isObj(raw)) return { ok: false, error: `That file is not ${what}.` };
  if (raw.kind === 'sound-system-designer-project') return { ok: false, error: 'That is a whole project file: open it with Open project.' };
  if (raw.kind !== kind) return { ok: false, error: `That file is not ${what}.` };
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) return { ok: false, error: 'That file has no valid version.' };
  if (raw.version > version) return { ok: false, error: `That file was saved by a newer version of the app (file version ${raw.version}, this app reads up to ${version}). Update the app to open it.` };
  return { ok: true, f: raw };
}

/** Reads a saved-item file or a whole library file; either gives the items in it (with fresh ids for one item). */
export function parseSavedFile(textIn: string, now: string, mint: () => string = newId): ParsedFile {
  let kind = '';
  try {
    const j = JSON.parse(textIn) as { kind?: unknown };
    kind = typeof j?.kind === 'string' ? j.kind : '';
  } catch {
    // reported by envelope below
  }
  if (kind === LIBRARY_KIND) {
    const e = envelope(textIn, LIBRARY_KIND, LIBRARY_VERSION, MAX_LIBRARY_BYTES, 'a saved-designs library');
    if (!e.ok) return e;
    const items = (Array.isArray(e.f.items) ? e.f.items : []).slice(0, MAX_ITEMS).flatMap((x) => parseItem(x, now, mint) ?? []);
    return { ok: true, items };
  }
  const e = envelope(textIn, ITEM_KIND, ITEM_VERSION, MAX_ITEM_BYTES, 'a saved box, system or crossover');
  if (!e.ok) return e;
  const it = parseItem({ ...e.f, id: mint() }, now, mint);
  return it ? { ok: true, items: [it] } : { ok: false, error: 'That file has no box, system or crossover in it.' };
}

// -- the library -------------------------------------------------------------------------------------------------------

const defaultStore = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function loadLibrary(store: Store | null = defaultStore(), now = new Date().toISOString().slice(0, 10)): SavedItem[] {
  try {
    const raw = store?.getItem(LIBRARY_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    const seen = new Set<string>();
    return (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS).flatMap((x) => {
      const it = parseItem(x, now);
      if (!it || seen.has(it.id)) return [];
      seen.add(it.id);
      return [it];
    });
  } catch {
    return [];
  }
}

/** False if storage refused (full or unavailable), so the UI can say the change was not remembered. */
export function saveLibrary(items: readonly SavedItem[], store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(LIBRARY_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export const exportLibrary = (items: readonly SavedItem[]): string => JSON.stringify({ kind: LIBRARY_KIND, version: hasMeasuredSnapshot(items) ? LIBRARY_VERSION : 1, items }, null, 1) + '\n';

const sameKey = (a: SavedItem, b: SavedItem): boolean => a.type === b.type && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** Adds items: one with the same id, or the same type and name, replaces the existing one and keeps its id. */
export function mergeItems(lib: readonly SavedItem[], incoming: readonly SavedItem[]): { items: SavedItem[]; added: number; replaced: number } {
  let items = [...lib];
  let added = 0;
  let replaced = 0;
  for (const it of incoming) {
    const i = items.findIndex((x) => x.id === it.id || sameKey(x, it));
    if (i < 0) {
      items.push(it);
      added++;
    } else {
      items = items.map((x, k) => (k === i ? ({ ...it, id: x.id } as SavedItem) : x));
      replaced++;
    }
  }
  return { items: items.slice(0, MAX_ITEMS), added, replaced };
}

export const removeItem = (lib: readonly SavedItem[], id: string): SavedItem[] => lib.filter((x) => x.id !== id);
export const editItem = (lib: readonly SavedItem[], id: string, patch: { name?: string; notes?: string }): SavedItem[] =>
  lib.map((x) => (x.id === id ? ({ ...x, name: (patch.name ?? x.name).slice(0, 80).trim() || x.name, notes: (patch.notes ?? x.notes).slice(0, 2000) } as SavedItem) : x));

// -- using an item -----------------------------------------------------------------------------------------------------

/**
 * The project with the item copied in. A box goes into band `band`; its drivers-per-box is kept only if it divides that band's
 * driver count (the sanitiser falls back to one per box). A system keeps the project's name, shop, units, invoice and other kinds.
 * A crossover replaces the Crossover page's state; applying it to a design is the Crossover page's own Apply.
 */
export function applyItem(p: Project, it: SavedItem, band = p.selected): Project {
  switch (it.type) {
    case 'box':
      return sanitizeProject({ ...p, bands: p.bands.map((b, k) => (k === band ? { ...b, ...it.item } : b)), kind: 'system', view: 'box', selected: band });
    case 'speaker':
      return sanitizeProject({ ...p, speaker: it.item, kind: 'speaker', view: 'system' });
    case 'car':
      return sanitizeProject({ ...p, car: it.item, kind: 'car', view: 'system' });
    case 'system':
      return sanitizeProject({ ...p, ...it.item, kind: 'system', view: 'system', selected: 0 });
    case 'crossover':
      return sanitizeProject({ ...p, xo: it.item, kind: 'crossover', view: 'system' });
  }
}
