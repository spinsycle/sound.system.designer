// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The price list and the Estimate / Invoice (1.21). The price list is global (kept in the browser or webview, exported and
// imported as a file like the driver library); the invoice belongs to the project. Every bill-of-materials line carries a
// price key, so its price comes from the list (a driver's from its database entry). All money is whole cents.
import type { BomLine } from './buildlist';

/** What a bill-of-materials line is priced by. `per` on the line is how many of the key's units one unit of its quantity is. */
export type PriceKey =
  | 'sheet' | 'sheetArea' | 'portTubeM' | 'terminal' | 'wireM' | 'screws100' | 'glue' | 'dampingM2' | 'stuffingKg' | 'gasketM' | 'feltM2'
  | 'cableM' | 'fuse' | 'capacitor' | 'inductor' | 'resistor' | 'opamp' | 'board';

/** The keys with one price each, in the order the price list shows them, with their label and unit. */
export const UNIT_PRICES: readonly { key: Exclude<PriceKey, 'sheet' | 'sheetArea'>; label: string; unit: string }[] = [
  { key: 'portTubeM', label: 'Round port tube', unit: 'per m' },
  { key: 'terminal', label: 'Speaker terminal cup', unit: 'each' },
  { key: 'wireM', label: 'Speaker wire', unit: 'per m' },
  { key: 'screws100', label: 'Wood screws', unit: 'per 100' },
  { key: 'glue', label: 'Wood glue', unit: 'per bottle' },
  { key: 'dampingM2', label: 'Damping material', unit: 'per m2' },
  { key: 'stuffingKg', label: 'Line stuffing', unit: 'per kg' },
  { key: 'gasketM', label: 'Driver gasket', unit: 'per m' },
  { key: 'feltM2', label: 'Wall damping sheet (felt)', unit: 'per m2' },
  { key: 'cableM', label: 'Car power and ground cable', unit: 'per m' },
  { key: 'fuse', label: 'Fuse and holder', unit: 'each' },
  { key: 'capacitor', label: 'Crossover capacitor', unit: 'each' },
  { key: 'inductor', label: 'Crossover inductor', unit: 'each' },
  { key: 'resistor', label: 'Crossover resistor', unit: 'each' },
  { key: 'opamp', label: 'Op-amp', unit: 'each' },
  { key: 'board', label: 'Crossover board', unit: 'each' },
];
type UnitKey = (typeof UNIT_PRICES)[number]['key'];

/** A sheet good, priced per sheet; thinner stock bought by area is priced from the sheet of its thickness. */
export interface SheetPrice {
  label: string;
  thicknessMm: number;
  lengthMm: number;
  widthMm: number;
  /** Per sheet, cents. */
  cents: number;
}

export interface Business {
  name: string;
  address: string;
  contact: string;
}

export interface Catalog {
  /** Shown before every amount, e.g. "$". */
  currency: string;
  /** Sales tax on taxable lines, %. */
  taxPct: number;
  sheets: SheetPrice[];
  /** Cents per unit; null means no price set. */
  prices: Record<UnitKey, number | null>;
  business: Business;
  /** An image as a data URL, or empty. */
  logo: string;
}

export const MAX_LOGO_BYTES = 500_000;
export const MAX_SHEETS = 50;
const MAX_CENTS = 100_000_000_00;

export const DEFAULT_CATALOG: Catalog = {
  currency: '$',
  taxPct: 0,
  sheets: [],
  prices: Object.fromEntries(UNIT_PRICES.map((u) => [u.key, null])) as Record<UnitKey, null>,
  business: { name: '', address: '', contact: '' },
  logo: '',
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '');
const cents = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MAX_CENTS ? Math.round(x) : null);
const finite = (x: unknown, lo: number, hi: number): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);

/** A logo is a data URL of a raster or SVG image, under the size limit; anything else is dropped. */
export const validLogo = (x: unknown): string => (typeof x === 'string' && x.length <= MAX_LOGO_BYTES * 1.4 && /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(x) ? x : '');

export function sanitizeCatalog(input: unknown): Catalog {
  const i = isObj(input) ? input : {};
  const p = isObj(i.prices) ? i.prices : {};
  const b = isObj(i.business) ? i.business : {};
  const sheets: SheetPrice[] = [];
  for (const s of Array.isArray(i.sheets) ? i.sheets.slice(0, MAX_SHEETS) : []) {
    if (!isObj(s)) continue;
    const t = finite(s.thicknessMm, 1, 100);
    const l = finite(s.lengthMm, 100, 10000);
    const w = finite(s.widthMm, 100, 10000);
    const c = cents(s.cents);
    if (t !== null && l !== null && w !== null && c !== null) sheets.push({ label: text(s.label, 60), thicknessMm: t, lengthMm: l, widthMm: w, cents: c });
  }
  return {
    currency: typeof i.currency === 'string' ? i.currency.slice(0, 4) : DEFAULT_CATALOG.currency,
    taxPct: finite(i.taxPct, 0, 100) ?? 0,
    sheets,
    prices: Object.fromEntries(UNIT_PRICES.map((u) => [u.key, cents(p[u.key])])) as Record<UnitKey, number | null>,
    business: { name: text(b.name, 120), address: text(b.address, 400), contact: text(b.contact, 400) },
    logo: validLogo(i.logo),
  };
}

// -- storage and files -------------------------------------------------------------------------------------------------------

export const PRICES_KEY = 'soundsystemdesigner.prices.v1';
export const PRICES_FILE_KIND = 'sound-system-designer-prices';
export const PRICES_FILE_VERSION = 1;
interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
const defaultStore = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function loadCatalog(store: Store | null = defaultStore()): Catalog {
  try {
    const raw = store?.getItem(PRICES_KEY);
    return raw ? sanitizeCatalog(JSON.parse(raw)) : DEFAULT_CATALOG;
  } catch {
    return DEFAULT_CATALOG;
  }
}

/** False if storage refused (full or unavailable). */
/** True once a price list has been saved here; before that the app fills in its own logo once (1.43). */
export function hasStoredCatalog(store: Store | null = defaultStore()): boolean {
  try {
    return !!store?.getItem(PRICES_KEY);
  } catch {
    return false;
  }
}

export function saveCatalog(c: Catalog, store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(PRICES_KEY, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}

export const serializeCatalog = (c: Catalog): string => JSON.stringify({ kind: PRICES_FILE_KIND, version: PRICES_FILE_VERSION, prices: c }, null, 2) + '\n';

export function parseCatalogFile(t: string): { ok: true; catalog: Catalog } | { ok: false; error: string } {
  if (t.length > 2_000_000) return { ok: false, error: 'That file is too large to be a price list.' };
  let raw: unknown;
  try {
    raw = JSON.parse(t);
  } catch {
    return { ok: false, error: 'That file is not valid JSON, so it is not a price list.' };
  }
  if (!isObj(raw) || raw.kind !== PRICES_FILE_KIND) return { ok: false, error: 'That file is not a Sound System Designer price list.' };
  if (typeof raw.version !== 'number' || raw.version > PRICES_FILE_VERSION) return { ok: false, error: 'That price list was saved by a newer version of the app.' };
  return { ok: true, catalog: sanitizeCatalog(raw.prices) };
}

// -- the invoice ---------------------------------------------------------------------------------------------------------------

/** A line the user adds: anything (custom), or hours at a rate (labour, where qty is the hours). */
export interface ExtraLine {
  id: string;
  kind: 'custom' | 'labour';
  desc: string;
  qty: number;
  unitCents: number;
  taxable: boolean;
}
export interface Fee {
  id: string;
  desc: string;
  cents: number;
}
/** The user's changes to a line made from the bill of materials, keyed by the line's item. */
export interface LineEdit {
  desc?: string;
  qty?: number;
  unitCents?: number;
  hidden?: boolean;
  taxable?: boolean;
}
export interface Invoice {
  kind: 'estimate' | 'invoice';
  number: string;
  /** ISO dates; empty is today (the date) and 30 days on (the due date). */
  date: string;
  due: string;
  customer: string;
  notes: string;
  terms: string;
  /** Tax % for this invoice; null takes the price list's. */
  taxPct: number | null;
  /** Add the Crossover page's parts (always on for a crossover project). */
  withCrossover: boolean;
  edits: Record<string, LineEdit>;
  extra: ExtraLine[];
  fees: Fee[];
}

export const DEFAULT_INVOICE: Invoice = { kind: 'estimate', number: '1', date: '', due: '', customer: '', notes: '', terms: '', taxPct: null, withCrossover: false, edits: {}, extra: [], fees: [] };
const MAX_LINES = 200;
const QTY_MAX = 1e6;
const isoDate = (x: unknown): string => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
const id = (x: unknown, k: number): string => (typeof x === 'string' && x ? x.slice(0, 40) : `l${k}`);

export function sanitizeInvoice(input: unknown): Invoice {
  const i = isObj(input) ? input : {};
  const edits: Record<string, LineEdit> = {};
  for (const [k, v] of Object.entries(isObj(i.edits) ? i.edits : {}).slice(0, MAX_LINES)) {
    if (!isObj(v)) continue;
    const e: LineEdit = {};
    if (typeof v.desc === 'string') e.desc = v.desc.slice(0, 200);
    const q = finite(v.qty, 0, QTY_MAX);
    if (q !== null) e.qty = q;
    const c = cents(v.unitCents);
    if (c !== null) e.unitCents = c;
    if (typeof v.hidden === 'boolean') e.hidden = v.hidden;
    if (typeof v.taxable === 'boolean') e.taxable = v.taxable;
    edits[k.slice(0, 200)] = e;
  }
  const extra: ExtraLine[] = (Array.isArray(i.extra) ? i.extra.slice(0, MAX_LINES) : []).filter(isObj).map((x, k) => ({
    id: id(x.id, k),
    kind: x.kind === 'labour' ? 'labour' : 'custom',
    desc: text(x.desc, 200),
    qty: finite(x.qty, 0, QTY_MAX) ?? 1,
    unitCents: cents(x.unitCents) ?? 0,
    taxable: x.taxable === true,
  }));
  const fees: Fee[] = (Array.isArray(i.fees) ? i.fees.slice(0, 20) : []).filter(isObj).map((x, k) => ({ id: id(x.id, k), desc: text(x.desc, 200), cents: cents(x.cents) ?? 0 }));
  return {
    kind: i.kind === 'invoice' ? 'invoice' : 'estimate',
    number: typeof i.number === 'string' ? i.number.slice(0, 30) : DEFAULT_INVOICE.number,
    date: isoDate(i.date),
    due: isoDate(i.due),
    customer: text(i.customer, 400),
    notes: text(i.notes, 2000),
    terms: text(i.terms, 2000),
    taxPct: finite(i.taxPct, 0, 100),
    withCrossover: i.withCrossover === true,
    edits,
    extra,
    fees,
  };
}

export interface InvoiceLine {
  /** The bill-of-materials item it came from, or the extra line's id. */
  id: string;
  source: 'bom' | 'custom' | 'labour';
  desc: string;
  qty: number;
  unit: string;
  /** Per unit of qty, cents (may be fractional: screws priced per 100); null when the price list has no price for it. */
  unitCents: number | null;
  amountCents: number;
  taxable: boolean;
  hidden: boolean;
}

/** The sheet in the price list a line's sheet matches: the same thickness (to 0.5 mm) and size either way round (to 1 mm). */
export function sheetFor(c: Catalog, t: number, l?: number, w?: number): SheetPrice | undefined {
  // The nearest thickness within 0.5 mm, so 3 mm and 1/8 in (3.175 mm) sheets on one price list each get their own price.
  const fits = c.sheets.filter((s) => Math.abs(s.thicknessMm - t) <= 0.5 && (l === undefined || w === undefined || (Math.abs(s.lengthMm - l) <= 1 && Math.abs(s.widthMm - w) <= 1) || (Math.abs(s.lengthMm - w) <= 1 && Math.abs(s.widthMm - l) <= 1)));
  return fits.reduce<SheetPrice | undefined>((best, s) => (best === undefined || Math.abs(s.thicknessMm - t) < Math.abs(best.thicknessMm - t) ? s : best), undefined);
}

/** Cents for one unit of a line's quantity, from the price list (or the driver's own price); null when there is none. */
export function priceOf(line: BomLine, c: Catalog): number | null {
  const per = line.per ?? 1;
  if (line.unitPrice !== undefined) return Math.round(line.unitPrice * 100);
  if (!line.key) return null;
  if (line.key === 'sheet' || line.key === 'sheetArea') {
    const sh = line.sheet;
    if (!sh) return null;
    const s = line.key === 'sheet' ? sheetFor(c, sh.thicknessMm, sh.lengthMm, sh.widthMm) : sheetFor(c, sh.thicknessMm);
    if (!s) return null;
    return line.key === 'sheet' ? s.cents : s.cents / ((s.lengthMm / 1000) * (s.widthMm / 1000));
  }
  const p = c.prices[line.key];
  return p === null ? null : p * per;
}

const amount = (qty: number, unitCents: number | null): number => (unitCents === null ? 0 : Math.round(qty * unitCents));

/** The invoice's lines: the bill of materials priced and edited, then the custom and labour lines. */
export function invoiceLines(bom: readonly BomLine[], c: Catalog, inv: Invoice): InvoiceLine[] {
  const out: InvoiceLine[] = bom.map((b) => {
    const e = inv.edits[b.item] ?? {};
    const qty = e.qty ?? b.qty;
    const unitCents = e.unitCents ?? priceOf(b, c);
    return { id: b.item, source: 'bom', desc: e.desc ?? b.item, qty, unit: b.unit, unitCents, amountCents: amount(qty, unitCents), taxable: e.taxable ?? true, hidden: e.hidden ?? false };
  });
  for (const x of inv.extra) out.push({ id: x.id, source: x.kind, desc: x.desc, qty: x.qty, unit: x.kind === 'labour' ? 'h' : 'pcs', unitCents: x.unitCents, amountCents: amount(x.qty, x.unitCents), taxable: x.taxable, hidden: false });
  return out;
}

export interface Totals {
  subtotal: number;
  taxableBase: number;
  taxPct: number;
  tax: number;
  fees: number;
  total: number;
}

/** Subtotal of the shown lines, tax on the taxable ones (rounded once, to the cent), then the fees, which are not taxed. */
export function totals(lines: readonly InvoiceLine[], fees: readonly Fee[], taxPct: number): Totals {
  const shown = lines.filter((l) => !l.hidden);
  const subtotal = shown.reduce((a, l) => a + l.amountCents, 0);
  const taxableBase = shown.filter((l) => l.taxable).reduce((a, l) => a + l.amountCents, 0);
  const tax = Math.round((taxableBase * taxPct) / 100);
  const fee = fees.reduce((a, f) => a + f.cents, 0);
  return { subtotal, taxableBase, taxPct, tax, fees: fee, total: subtotal + tax + fee };
}

/** Cents as money: the currency, thousands separated, two decimals (four for a price in fractions of a cent, so it multiplies out). */
export function money(cents: number, currency: string): string {
  const dp = Number.isInteger(Math.round(cents * 1e6) / 1e6) ? 2 : 4;
  const s = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: dp });
  return `${cents < 0 ? '-' : ''}${currency}${s}`;
}

/** A typed amount ("12.50", "$1,200") as cents; null when it is not one. */
export function parseMoney(t: string): number | null {
  const s = t.replace(/[^0-9.\-]/g, '');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null;
  const v = Math.round(Number(s) * 100);
  return v <= MAX_CENTS ? v : null;
}

const csvCell = (v: string | number): string => {
  const t = String(v);
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** The invoice as CSV: one row per shown line, then the totals; amounts in plain decimals. */
export function invoiceCsv(lines: readonly InvoiceLine[], fees: readonly Fee[], t: Totals): string {
  const d = (c: number): string => (c / 100).toFixed(2);
  const rows = [['Description', 'Qty', 'Unit', 'Unit price', 'Taxable', 'Amount']];
  for (const l of lines.filter((x) => !x.hidden)) rows.push([l.desc, String(l.qty), l.unit, l.unitCents === null ? '' : (l.unitCents / 100).toFixed(4).replace(/0{1,2}$/, ''), l.taxable ? 'yes' : 'no', d(l.amountCents)]);
  rows.push(['Subtotal', '', '', '', '', d(t.subtotal)]);
  rows.push([`Tax ${t.taxPct} % on ${d(t.taxableBase)}`, '', '', '', '', d(t.tax)]);
  for (const f of fees) rows.push([f.desc || 'Fee', '', '', '', 'no', d(f.cents)]);
  rows.push(['Total', '', '', '', '', d(t.total)]);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** An ISO date n days after another (UTC, so no time zone moves it). */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The crossover parts as priced lines: capacitors, inductors and resistors by kind, op-amps, and one board. */
export function crossoverPriced(lines: readonly BomLine[]): BomLine[] {
  const keyOf = (item: string): PriceKey | undefined => (/^Capacitor/.test(item) ? 'capacitor' : /^Inductor/.test(item) ? 'inductor' : /^Resistor/.test(item) ? 'resistor' : /^Op-amp/.test(item) ? 'opamp' : undefined);
  const out = lines.map((l) => ({ ...l, item: `Crossover: ${l.item}`, key: keyOf(l.item) }));
  if (out.length) out.push({ item: 'Crossover board', qty: 1, unit: 'pcs', note: 'board or terminal strip the parts are mounted on', key: 'board' });
  return out;
}
