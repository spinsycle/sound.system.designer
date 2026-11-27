// 1.21: the price list, the bill of materials priced from it, and the Estimate / Invoice.
import { describe, expect, it } from 'vitest';
import * as B from '../src/build';
import type { BomLine } from '../src/buildlist';
import * as L from '../src/buildlist';
import * as F from '../src/projectfile';
import { invoiceBom } from '../src/InvoiceView';
import * as M from '../src/model';
import * as Pr from '../src/pricing';
import * as S from '../src/system';
import type { DriverSnapshot } from '../src/drivers/entry';

const cat = (more: Partial<Pr.Catalog> = {}): Pr.Catalog =>
  Pr.sanitizeCatalog({
    ...Pr.DEFAULT_CATALOG,
    taxPct: 8.25,
    sheets: [{ label: 'Birch ply', thicknessMm: 18, lengthMm: 2440, widthMm: 1220, cents: 8999 }],
    prices: { ...Pr.DEFAULT_CATALOG.prices, portTubeM: 1250, screws100: 799, glue: 650, terminal: 425, wireM: 110, dampingM2: 1500, gasketM: 90, cableM: 300, fuse: 1800, capacitor: 350, inductor: 900, resistor: 120, opamp: 150, board: 500 },
    ...more,
  });
const line = (more: Partial<BomLine>): BomLine => ({ item: 'x', qty: 1, unit: 'pcs', note: '', ...more });
const inv = (more: Partial<Pr.Invoice> = {}): Pr.Invoice => Pr.sanitizeInvoice({ ...Pr.DEFAULT_INVOICE, ...more });

describe('totals to the cent', () => {
  it('subtotal of the shown lines, tax only on taxable ones and rounded once, fees after tax', () => {
    const bom = [line({ item: 'a', qty: 3, key: 'terminal' }), line({ item: 'b', qty: 2.5, unit: 'm', key: 'wireM' }), line({ item: 'c', qty: 1, key: 'fuse' }), line({ item: 'gone', qty: 9, key: 'fuse' })];
    const i = inv({ edits: { c: { taxable: false }, gone: { hidden: true } }, extra: [{ id: 'lab', kind: 'labour', desc: 'Labour', qty: 2.5, unitCents: 4500, taxable: false }], fees: [{ id: 'f', desc: 'Delivery', cents: 2500 }] });
    const lines = Pr.invoiceLines(bom, cat(), i);
    expect(lines.map((l) => l.amountCents)).toEqual([1275, 275, 1800, 16200, 11250]);
    expect(lines[4]!.unit).toBe('h');
    const t = Pr.totals(lines, i.fees, 8.25);
    // shown: 1275 + 275 + 1800 + 11250 = 14600; taxable 1275 + 275 = 1550; tax 8.25 % = 127.875 -> 128
    expect(t).toEqual({ subtotal: 14600, taxableBase: 1550, taxPct: 8.25, tax: 128, fees: 2500, total: 14600 + 128 + 2500 });
  });
  it('a fractional unit price is rounded per line, not per unit', () => {
    const l = Pr.invoiceLines([line({ item: 's', qty: 37, key: 'screws100', per: 0.01 })], cat(), inv());
    expect(l[0]!.unitCents).toBeCloseTo(7.99, 12);
    expect(l[0]!.amountCents).toBe(296); // 37 x 7.99 = 295.63
    expect(Pr.invoiceLines([line({ item: 's', qty: 100, key: 'screws100', per: 0.01 })], cat(), inv())[0]!.amountCents).toBe(799); // not 100 x 8
  });
  it('an unpriced line counts zero and says so', () => {
    const l = Pr.invoiceLines([line({ item: 'n', qty: 4, key: 'stuffingKg' })], cat(), inv());
    expect(l[0]!.unitCents).toBeNull();
    expect(l[0]!.amountCents).toBe(0);
  });
});

describe('prices from the list', () => {
  const c = cat();
  it('a sheet matches thickness and size either way round; thinner stock by area from its own sheet', () => {
    expect(Pr.priceOf(line({ key: 'sheet', sheet: { thicknessMm: 18, lengthMm: 1220, widthMm: 2440 } }), c)).toBe(8999);
    expect(Pr.priceOf(line({ key: 'sheet', sheet: { thicknessMm: 18, lengthMm: 2500, widthMm: 1250 } }), c)).toBeNull();
    expect(Pr.priceOf(line({ key: 'sheet', sheet: { thicknessMm: 12, lengthMm: 2440, widthMm: 1220 } }), c)).toBeNull();
    expect(Pr.priceOf(line({ key: 'sheetArea', sheet: { thicknessMm: 18 } }), c)).toBeCloseTo(8999 / (2.44 * 1.22), 9);
    expect(Pr.priceOf(line({ key: 'sheetArea', sheet: { thicknessMm: 9 } }), c)).toBeNull();
    expect(Pr.priceOf(line({ key: 'sheet' }), c)).toBeNull();
  });
  it('per scales a unit price; a line priced itself (a driver) ignores the list; no key, no price', () => {
    expect(Pr.priceOf(line({ key: 'portTubeM', per: 0.32 }), c)).toBeCloseTo(400, 9);
    expect(Pr.priceOf(line({ key: 'glue' }), c)).toBe(650);
    expect(Pr.priceOf(line({ unitPrice: 129.99, key: 'glue' }), c)).toBe(12999);
    expect(Pr.priceOf(line({}), c)).toBeNull();
  });
  it('a line edit replaces the description, quantity, price and taxable flag', () => {
    const l = Pr.invoiceLines([line({ item: 'g', qty: 2, key: 'glue' })], c, inv({ edits: { g: { desc: 'Glue, PVA', qty: 3, unitCents: 700, taxable: false } } }))[0]!;
    expect([l.desc, l.qty, l.unitCents, l.amountCents, l.taxable]).toEqual(['Glue, PVA', 3, 700, 2100, false]);
  });
});

describe('the bill of materials carries its price keys', () => {
  it('every line of every starting point is priced by a key or its own price, except class drivers', () => {
    for (let k = 0; k < S.TEMPLATES.length; k++) {
      const bom = L.computeBuild(S.applyTemplate(S.DEFAULT_PROJECT, k)).bom;
      for (const b of bom) if (!/driver$|Passive radiator/.test(b.item)) expect(b.key, b.item).toBeDefined();
    }
    const bom = L.computeBuild(S.applyTemplate(S.DEFAULT_PROJECT, 4)).bom;
    const sheet = bom.find((b) => b.key === 'sheet')!;
    expect(sheet.sheet).toEqual({ thicknessMm: S.DEFAULT_PROJECT.shop.thicknessMm, lengthMm: S.DEFAULT_PROJECT.shop.sheetLmm, widthMm: S.DEFAULT_PROJECT.shop.sheetWmm });
  });
  it('a port tube is priced by its length, screws by the hundred', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ ...S.DEFAULT_PROJECT.bands[0]!, design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, type: 'ported', volumeL: 100, tuneHz: 40, portAuto: false, portDiameterCm: 10 }) }] });
    const v = L.computeBuild(p);
    const tube = v.bom.find((b) => b.key === 'portTubeM')!;
    expect(tube.per).toBeCloseTo(v.bands[0]!.port!.lengthM, 12);
    expect(v.bom.find((b) => b.item === 'Wood screws')!.per).toBe(0.01);
  });
  it('the wire inside: one run per driver, the box height plus its depth, rounded up to 0.1 m', () => {
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ ...S.DEFAULT_PROJECT.bands[0]!, count: 2, series: 1, perBox: 1, design: M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: 2, type: 'sealed', volumeL: 100 }) }] });
    const v = L.computeBuild(p);
    const g = v.bands[0]!.cabinets[0]!.geometry;
    const runs = v.bands[0]!.count * v.bands[0]!.cabinets[0]!.cutouts.filter((x) => x.kind === 'driver').length;
    expect(runs).toBe(2);
    expect(v.bom.find((b) => b.key === 'wireM')!.qty).toBe(Math.ceil(runs * (g.hO + g.dO) * 10 - 1e-9) / 10);
  });
  it("a database driver's price reaches its line; a class driver has none", () => {
    const snap: DriverSnapshot = { id: 'w', name: 'Test 12', fs: 30, re: 5.4, qes: 0.4, qms: 4.5, vasM3: 0.09, sd: 0.052, xmax: 0.008, pe: 400, cutoutWM: 0.282, outsideDiaM: 0.31, depthM: 0.14, flangeM: 0.01, price: 189.5 };
    const d = M.sanitize({ ...M.DEFAULT_DESIGN, driverClass: M.CUSTOM_CLASS, libDriver: snap, type: 'sealed', volumeL: 60 });
    const p = S.sanitizeProject({ ...S.DEFAULT_PROJECT, nBands: 1, bands: [{ ...S.DEFAULT_PROJECT.bands[0]!, count: 2, series: 1, perBox: 1, design: d, build: B.DEFAULT_BUILD }] });
    const drv = L.computeBuild(p).bom.find((b) => b.item === 'Test 12')!;
    expect([drv.qty, drv.unitPrice]).toEqual([2, 189.5]);
    expect(Pr.invoiceLines([drv], cat(), inv())[0]!.amountCents).toBe(37900);
    expect(L.computeBuild(S.DEFAULT_PROJECT).bom.find((b) => / driver$/.test(b.item))!.unitPrice).toBeUndefined();
  });
});

describe('crossover parts', () => {
  it('capacitors, inductors, resistors and op-amps by kind, plus one board; none without parts', () => {
    const out = Pr.crossoverPriced([line({ item: 'Capacitor 10 uF' }), line({ item: 'Inductor 1.5 mH' }), line({ item: 'Resistor 4.7 Ω' }), line({ item: 'Op-amp, audio grade', qty: 2 })]);
    expect(out.map((l) => [l.item, l.key])).toEqual([['Crossover: Capacitor 10 uF', 'capacitor'], ['Crossover: Inductor 1.5 mH', 'inductor'], ['Crossover: Resistor 4.7 Ω', 'resistor'], ['Crossover: Op-amp, audio grade', 'opamp'], ['Crossover board', 'board']]);
    expect(Pr.crossoverPriced([])).toEqual([]);
  });
  it('a crossover project invoices its parts only; another project adds them when asked', () => {
    const xo = S.sanitizeProject({ ...S.DEFAULT_PROJECT, kind: 'crossover' });
    const lines = invoiceBom(xo);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.item.startsWith('Crossover'))).toBe(true);
    const sys = invoiceBom(S.DEFAULT_PROJECT);
    expect(sys.some((l) => l.item.startsWith('Crossover'))).toBe(false);
    const both = invoiceBom({ ...S.DEFAULT_PROJECT, invoice: { ...S.DEFAULT_PROJECT.invoice, withCrossover: true } });
    expect(both.length).toBe(sys.length + lines.length);
  });
});

describe('stored data', () => {
  it('a version 4 project file opens with an empty estimate; version 5 keeps the invoice', () => {
    const v4 = JSON.stringify({ kind: F.FILE_KIND, version: 4, project: { ...S.DEFAULT_PROJECT, invoice: undefined } });
    const o = F.parseProjectFile(v4);
    expect(o.ok).toBe(true);
    expect(o.project!.invoice).toEqual(Pr.DEFAULT_INVOICE);
    const p = { ...S.DEFAULT_PROJECT, invoice: inv({ kind: 'invoice', number: 'A-7', date: '2026-11-25', customer: 'Someone\nSomewhere', extra: [{ id: 'q', kind: 'custom', desc: 'Grille cloth', qty: 2, unitCents: 1999, taxable: true }], fees: [{ id: 'f', desc: 'Delivery', cents: 2500 }], edits: { 'Wood glue': { qty: 3 } }, taxPct: 0 }) };
    expect(F.parseProjectFile(F.serializeProject(p)).project!.invoice).toEqual(p.invoice);
  });
  it('the invoice sanitiser keeps sane values and drops the rest', () => {
    const i = Pr.sanitizeInvoice({ kind: 'bill', date: '25/11/2026', due: '2026-12-25', taxPct: 120, edits: { a: { qty: -1, unitCents: 1.4, hidden: 'yes', desc: 7 }, b: 'x' }, extra: [{ kind: 'labour', qty: 'two', unitCents: -5 }, 'x'], fees: [{ cents: 2e20 }] });
    expect(i.kind).toBe('estimate');
    expect(Pr.sanitizeInvoice({ kind: 'invoice', withCrossover: true, taxPct: null })).toMatchObject({ kind: 'invoice', withCrossover: true, taxPct: null });
    expect([i.date, i.due, i.taxPct]).toEqual(['', '2026-12-25', null]);
    expect(i.edits).toEqual({ a: { unitCents: 1 } });
    expect(i.extra).toEqual([{ id: 'l0', kind: 'labour', desc: '', qty: 1, unitCents: 0, taxable: false }]);
    expect(i.fees).toEqual([{ id: 'l0', desc: '', cents: 0 }]);
  });
  it('the price list sanitiser keeps sane values; a logo must be an image data URL', () => {
    const c = Pr.sanitizeCatalog({ currency: 'EUR €', taxPct: -1, sheets: [{ thicknessMm: 18, lengthMm: 2440, widthMm: 1220, cents: 5000 }, { thicknessMm: 0, lengthMm: 1, widthMm: 1, cents: 1 }], prices: { glue: 650.4, fuse: -1, nope: 3 }, logo: 'javascript:alert(1)' });
    expect([c.currency, c.taxPct, c.sheets.length, c.prices.glue, c.prices.fuse, c.logo]).toEqual(['EUR ', 0, 1, 650, null, '']);
    expect('nope' in c.prices).toBe(false);
    expect(Pr.validLogo('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(Pr.validLogo('data:text/html;base64,PGI+')).toBe('');
    expect(Pr.validLogo(`data:image/png;base64,${'A'.repeat(Pr.MAX_LOGO_BYTES * 2)}`)).toBe('');
  });
  it('the price list round-trips through its file and storage; anything else is refused', () => {
    const c = cat({ business: { name: 'Shop', address: '1 Road', contact: 'a@b' } });
    const r = Pr.parseCatalogFile(Pr.serializeCatalog(c));
    expect(r.ok && r.catalog).toEqual(c);
    expect(Pr.parseCatalogFile('{').ok).toBe(false);
    expect(Pr.parseCatalogFile(JSON.stringify({ kind: 'sound-system-designer-drivers', version: 1, prices: {} })).ok).toBe(false);
    expect(Pr.parseCatalogFile(JSON.stringify({ kind: Pr.PRICES_FILE_KIND, version: 2, prices: {} })).ok).toBe(false);
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(Pr.loadCatalog(store)).toEqual(Pr.DEFAULT_CATALOG);
    expect(Pr.hasStoredCatalog(store)).toBe(false);
    expect(Pr.saveCatalog(c, store)).toBe(true);
    expect(Pr.hasStoredCatalog(store)).toBe(true);
    expect(Pr.hasStoredCatalog(null)).toBe(false);
    expect(Pr.hasStoredCatalog({ getItem: () => { throw new Error('blocked'); }, setItem: () => {} })).toBe(false);
    expect(Pr.loadCatalog(store)).toEqual(c);
    expect(Pr.saveCatalog(c, { getItem: () => null, setItem: () => { throw new Error('full'); } })).toBe(false);
    expect(Pr.saveCatalog(c, null)).toBe(false);
  });
});

describe('formatting', () => {
  it('money, typed amounts, dates and the CSV', () => {
    expect(Pr.money(123456789, '$')).toBe('$1,234,567.89');
    expect(Pr.money(-50, '€')).toBe('-€0.50');
    expect([Pr.money(7.99, '$'), Pr.money(1250, '$'), Pr.money(216.25, '$')]).toEqual(['$0.0799', '$12.50', '$2.1625']);
    expect([Pr.parseMoney('12.5'), Pr.parseMoney('$1,200'), Pr.parseMoney('.99'), Pr.parseMoney('abc'), Pr.parseMoney('1.2.3'), Pr.parseMoney('19.999')]).toEqual([1250, 120000, 99, null, null, 2000]);
    expect(Pr.addDays('2026-12-15', 30)).toBe('2027-01-14');
    const lines = Pr.invoiceLines([line({ item: 'Glue, "PVA"', qty: 2, key: 'glue' }), line({ item: 'off', key: 'glue' })], cat(), inv({ edits: { off: { hidden: true } } }));
    const t = Pr.totals(lines, [{ id: 'f', desc: 'Delivery', cents: 500 }], 10);
    expect(Pr.invoiceCsv(lines, [{ id: 'f', desc: 'Delivery', cents: 500 }], t)).toBe('Description,Qty,Unit,Unit price,Taxable,Amount\r\n"Glue, ""PVA""",2,pcs,6.50,yes,13.00\r\nSubtotal,,,,,13.00\r\nTax 10 % on 13.00,,,,,1.30\r\nDelivery,,,,no,5.00\r\nTotal,,,,,19.30\r\n');
  });
});
