// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Price list page and the Estimate / Invoice page (1.21). The price list is global; the invoice is the project's.
import { useMemo, useState } from 'react';
import type { BomLine } from './buildlist';
import { computeBuild } from './buildlist';
import { computeCrossover } from './crossover';
import { bomLines as xoBomLines, partsList } from './crossoveroutput';
import appLogoUrl from './assets/ssd-wordmark-on-white.png';
import { openText, saveText } from './desktop';
import { slug } from './export';
import {
  type Catalog, type ExtraLine, type Invoice, type InvoiceLine, type LineEdit, MAX_SHEETS, UNIT_PRICES,
  addDays, crossoverPriced, invoiceCsv, invoiceLines, money, parseCatalogFile, parseMoney, sanitizeCatalog, serializeCatalog, totals, validLogo,
} from './pricing';
import { type Project, sanitizeProject } from './system';
import { Choice, Notes } from './ui';

const today = (): string => new Date().toISOString().slice(0, 10);
const newId = (): string => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** A money box: shows the amount, takes any typed form, commits on blur or Enter; empty means no price where that is allowed. */
function MoneyInput(p: { cents: number | null; onChange: (c: number | null) => void; allowEmpty?: boolean; label: string }) {
  const shown = p.cents === null ? '' : (p.cents / 100).toFixed(2);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (): void => {
    if (draft === null) return;
    const t = draft.trim();
    if (t === '' && p.allowEmpty) p.onChange(null);
    else {
      const c = parseMoney(t);
      if (c !== null) p.onChange(c);
    }
    setDraft(null);
  };
  return <input type="text" size={9} inputMode="decimal" aria-label={p.label} value={draft ?? shown} placeholder={p.allowEmpty ? 'no price' : '0.00'} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

/** A number box that commits on blur or Enter, within bounds. */
function NumInput(p: { value: number | null; onChange: (v: number | null) => void; min: number; max: number; label: string; size?: number; allowEmpty?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (): void => {
    if (draft === null) return;
    const t = draft.trim();
    if (t === '' && p.allowEmpty) p.onChange(null);
    else {
      const v = Number(t);
      if (t !== '' && Number.isFinite(v) && v >= p.min && v <= p.max) p.onChange(v);
    }
    setDraft(null);
  };
  return <input type="text" size={p.size ?? 6} inputMode="decimal" aria-label={p.label} value={draft ?? (p.value === null ? '' : String(p.value))} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

/** The largest logo kept, in pixels: it prints at most 240 x 80, so this is room enough for a sharp print. */
const LOGO_BOX = { w: 600, h: 240 };

/**
 * Any image the browser can open, made into the stored logo (1.42.1): decoded from the file itself (so a file the system gives no
 * image type still works), scaled down to fit LOGO_BOX and saved as a PNG. Before 1.42.1 a logo over 500 KB, or a file with no
 * image type, was turned away with a one-line message that was easy to miss.
 */
async function logoFrom(f: Blob): Promise<string> {
  const src = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, LOGO_BOX.w / img.naturalWidth, LOGO_BOX.h / img.naturalHeight);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return validLogo(cv.toDataURL('image/png'));
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** The Sound System Designer wordmark (for white paper) as a stored logo: the default before a price list is saved, and a button (1.43). */
export async function appLogo(): Promise<string> {
  try {
    return await logoFrom(await (await fetch(appLogoUrl)).blob());
  } catch {
    return '';
  }
}

function LogoPicker(p: { logo: string; onChange: (logo: string) => void; onMsg: (m: string) => void }) {
  const useApp = (): void => {
    void appLogo().then((url) => {
      if (!url) return p.onMsg('The Sound System Designer logo could not be loaded.');
      p.onChange(url);
      p.onMsg('Logo set to the Sound System Designer logo.');
    });
  };
  const pick = (f: File | undefined): void => {
    if (!f) return;
    if (f.size > 50_000_000) return p.onMsg(`That file is ${Math.round(f.size / 1e6)} MB: too large to be a logo.`);
    void logoFrom(f).then((url) => {
      if (!url) return p.onMsg(`${f.name} could not be opened as an image. Use a PNG, JPEG, WebP, GIF or SVG.`);
      p.onChange(url);
      p.onMsg(`Logo set from ${f.name}.`);
    });
  };
  return (
    <div className="logo-picker">
      {p.logo && <img src={p.logo} alt="Logo" className="logo-preview" />}
      <label>
        {p.logo ? 'Change logo' : 'Add a logo'} <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <button type="button" onClick={useApp}>
        Use the app logo
      </button>
      {p.logo && (
        <button type="button" onClick={() => p.onChange('')}>
          Remove logo
        </button>
      )}
    </div>
  );
}

export function PriceListView(p: { catalog: Catalog; onCatalog: (c: Catalog) => void; project: Project; onClose: () => void }) {
  const c = p.catalog;
  const [msg, setMsg] = useState('');
  const set = (patch: Partial<Catalog>): void => p.onCatalog(sanitizeCatalog({ ...c, ...patch }));
  const setSheet = (k: number, patch: Partial<Catalog['sheets'][number]>): void => set({ sheets: c.sheets.map((s, j) => (j === k ? { ...s, ...patch } : s)) });
  const shop = p.project.shop;
  const exportList = async (): Promise<void> => {
    const r = await saveText('prices.ssd-prices.json', serializeCatalog(c), 'application/json');
    setMsg(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error);
  };
  const importList = async (): Promise<void> => {
    const f = await openText(['json']);
    if (!f.ok) return setMsg(f.cancelled ? '' : f.error);
    const r = parseCatalogFile(f.text);
    if (!r.ok) return setMsg(r.error);
    p.onCatalog(r.catalog);
    setMsg(`Price list read from ${f.name}: it replaces the one you had.`);
  };
  return (
    <section aria-label="Price list" className="pricelist">
      <div className="actions">
        <h2>Price list</h2>
        <button type="button" onClick={p.onClose}>
          Back to the design
        </button>
        <button type="button" onClick={() => void exportList()}>
          Export price list
        </button>
        <button type="button" onClick={() => void importList()}>
          Import price list
        </button>
        {msg && (
          <span className="hint" role="status">
            {msg}
          </span>
        )}
      </div>
      <Notes>
        <p>One price list for every project, kept on this computer. A database driver is priced from its own Price field on the Drivers page. Leave a price empty and the invoice line shows no price. Prices are yours: the app ships none.</p>
      </Notes>

      <div className="pricegrid">
      <div>
      <h3>Money</h3>
      <div className="actions">
        <label>
          Currency symbol <input type="text" size={3} value={c.currency} onChange={(e) => set({ currency: e.target.value })} />
        </label>
        <label>
          Sales tax % <NumInput label="Sales tax %" value={c.taxPct} min={0} max={100} onChange={(v) => set({ taxPct: v ?? 0 })} />
        </label>
      </div>

      <h3>Your business</h3>
      <div className="business-fields">
        <label>
          Name <input type="text" className="left" size={40} value={c.business.name} onChange={(e) => set({ business: { ...c.business, name: e.target.value } })} />
        </label>
        <label>
          Address <textarea rows={3} cols={40} value={c.business.address} onChange={(e) => set({ business: { ...c.business, address: e.target.value } })} />
        </label>
        <label>
          Contact (phone, email, web) <textarea rows={3} cols={40} value={c.business.contact} onChange={(e) => set({ business: { ...c.business, contact: e.target.value } })} />
        </label>
        <LogoPicker logo={c.logo} onChange={(logo) => set({ logo })} onMsg={setMsg} />
      </div>
      </div>

      <div>
      <h3>Sheet goods</h3>
      <Notes>
        <p>Priced per sheet. A sheet line on the invoice takes the sheet of the same thickness and size; thinner stock bought by area (an outer baffle) is priced from the sheet of its thickness.</p>
      </Notes>
      <table className="pricetable">
        <thead>
          <tr>
            <th>Material</th>
            <th>Thickness (mm)</th>
            <th>Length (mm)</th>
            <th>Width (mm)</th>
            <th>Per sheet</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {c.sheets.map((s, k) => (
            <tr key={k}>
              <td>
                <input type="text" className="left" size={16} aria-label="Material" value={s.label} onChange={(e) => setSheet(k, { label: e.target.value })} />
              </td>
              <td>
                <NumInput label="Thickness" value={s.thicknessMm} min={1} max={100} onChange={(v) => v !== null && setSheet(k, { thicknessMm: v })} />
              </td>
              <td>
                <NumInput label="Length" value={s.lengthMm} min={100} max={10000} onChange={(v) => v !== null && setSheet(k, { lengthMm: v })} />
              </td>
              <td>
                <NumInput label="Width" value={s.widthMm} min={100} max={10000} onChange={(v) => v !== null && setSheet(k, { widthMm: v })} />
              </td>
              <td>
                <MoneyInput label="Price per sheet" cents={s.cents} onChange={(v) => v !== null && setSheet(k, { cents: v })} />
              </td>
              <td>
                <button type="button" onClick={() => set({ sheets: c.sheets.filter((_, j) => j !== k) })}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.sheets.length < MAX_SHEETS && (
        <button type="button" onClick={() => set({ sheets: [...c.sheets, { label: 'Plywood', thicknessMm: shop.thicknessMm, lengthMm: shop.sheetLmm, widthMm: shop.sheetWmm, cents: 0 }] })}>
          Add the Build page's sheet ({shop.thicknessMm} mm, {shop.sheetLmm} x {shop.sheetWmm} mm)
        </button>
      )}
      </div>

      <div>
      <h3>Parts and supplies</h3>
      <table className="pricetable">
        <tbody>
          {UNIT_PRICES.map((u) => (
            <tr key={u.key}>
              <td>{u.label}</td>
              <td>
                <MoneyInput label={`${u.label} ${u.unit}`} allowEmpty cents={c.prices[u.key]} onChange={(v) => set({ prices: { ...c.prices, [u.key]: v } })} />
              </td>
              <td className="dim">{u.unit}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      </div>
    </section>
  );
}

/** The bill of materials the invoice is made from: the Build page's (not for a crossover project) and the crossover's parts when asked. */
export function invoiceBom(project: Project): BomLine[] {
  const xoOnly = project.kind === 'crossover';
  const build = xoOnly ? [] : computeBuild(project).bom;
  if (!xoOnly && !project.invoice.withCrossover) return build;
  const c = computeCrossover(project.xo);
  return [...build, ...crossoverPriced(xoBomLines(partsList(c, project.xo), c, project.xo))];
}

export function InvoiceView(p: { project: Project; onChange: (p: Project) => void; catalog: Catalog; onClose: () => void; onPrices: () => void }) {
  const inv = p.project.invoice;
  const c = p.catalog;
  const [msg, setMsg] = useState('');
  const set = (patch: Partial<Invoice>): void => p.onChange(sanitizeProject({ ...p.project, invoice: { ...inv, ...patch } }));
  const edit = (item: string, patch: LineEdit): void => set({ edits: { ...inv.edits, [item]: { ...inv.edits[item], ...patch } } });
  const setExtra = (id: string, patch: Partial<ExtraLine>): void => set({ extra: inv.extra.map((x) => (x.id === id ? { ...x, ...patch } : x)) });

  const bom = useMemo(() => invoiceBom(p.project), [p.project]);
  const lines = useMemo(() => invoiceLines(bom, c, inv), [bom, c, inv]);
  const taxPct = inv.taxPct ?? c.taxPct;
  const t = totals(lines, inv.fees, taxPct);
  const date = inv.date || today();
  const due = inv.due || addDays(date, 30);
  const title = inv.kind === 'invoice' ? 'Invoice' : 'Estimate';
  const unpriced = lines.filter((l) => !l.hidden && l.unitCents === null).length;
  const fmt = (cents: number): string => money(cents, c.currency);

  const download = async (): Promise<void> => {
    const r = await saveText(`${slug(p.project.name)}-${title.toLowerCase()}-${slug(inv.number || '1')}.csv`, invoiceCsv(lines, inv.fees, t), 'text/csv');
    setMsg(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error);
  };

  const row = (l: InvoiceLine) => {
    const bomLine = l.source === 'bom';
    return (
      <tr key={l.id} className={l.hidden ? 'hidden-line' : ''}>
        <td>
          <input type="checkbox" aria-label="Show on the invoice" checked={!l.hidden} onChange={(e) => (bomLine ? edit(l.id, { hidden: !e.target.checked }) : set({ extra: inv.extra.filter((x) => x.id !== l.id) }))} disabled={!bomLine} />
        </td>
        <td>
          <input type="text" className="left" size={36} aria-label="Description" value={l.desc} onChange={(e) => (bomLine ? edit(l.id, { desc: e.target.value }) : setExtra(l.id, { desc: e.target.value }))} />
        </td>
        <td>
          <NumInput label="Quantity" value={l.qty} min={0} max={1e6} onChange={(v) => v !== null && (bomLine ? edit(l.id, { qty: v }) : setExtra(l.id, { qty: v }))} />
        </td>
        <td className="dim">{l.unit}</td>
        <td>
          <MoneyInput label="Unit price" allowEmpty={bomLine} cents={l.unitCents === null ? null : Math.round(l.unitCents)} onChange={(v) => (bomLine ? edit(l.id, v === null ? { unitCents: undefined } : { unitCents: v }) : setExtra(l.id, { unitCents: v ?? 0 }))} />
        </td>
        <td>
          <input type="checkbox" aria-label="Taxable" checked={l.taxable} onChange={(e) => (bomLine ? edit(l.id, { taxable: e.target.checked }) : setExtra(l.id, { taxable: e.target.checked }))} />
        </td>
        <td className="num">{l.unitCents === null ? 'no price' : fmt(l.amountCents)}</td>
        <td>
          {!bomLine && (
            <button type="button" onClick={() => set({ extra: inv.extra.filter((x) => x.id !== l.id) })}>
              Remove
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <section aria-label="Estimate or invoice" className="invoiceview">
      <div className="no-print">
        <div className="actions">
          <h2>Estimate / Invoice</h2>
          <button type="button" onClick={p.onClose}>
            Back to the design
          </button>
          <button type="button" onClick={p.onPrices}>
            Price list
          </button>
          <button type="button" onClick={() => window.print()}>
            Print or save as PDF
          </button>
          <button type="button" onClick={() => void download()}>
            Download CSV
          </button>
          {msg && (
            <span className="hint" role="status">
              {msg}
            </span>
          )}
        </div>
        <Notes>
          <p>
          Lines come from the bill of materials {p.project.kind === 'crossover' ? 'of the Crossover page' : 'on the Build page'}, priced from the price list. Change any line here: your change is kept with the project until the line leaves the bill of materials. Tax applies to taxable lines; fees are added after tax.
        </p>
        </Notes>
        {unpriced > 0 && <p className="hint">{unpriced} shown {unpriced === 1 ? 'line has' : 'lines have'} no price: add it to the price list (or a driver's Price on the Drivers page), or type one here.</p>}

        <Choice id="inv-kind" label="Estimate or invoice" value={inv.kind} options={[{ id: 'estimate', label: 'Estimate' }, { id: 'invoice', label: 'Invoice' }]} onPick={(kind) => set({ kind })} />
        <div className="actions">
          <label>
            Number <input type="text" size={10} value={inv.number} onChange={(e) => set({ number: e.target.value })} />
          </label>
          <label>
            Date <input type="date" value={date} onChange={(e) => set({ date: e.target.value })} />
          </label>
          <label>
            {inv.kind === 'invoice' ? 'Due' : 'Valid until'} <input type="date" value={due} onChange={(e) => set({ due: e.target.value })} />
          </label>
          <label>
            Tax % <NumInput label="Tax %" allowEmpty value={inv.taxPct} min={0} max={100} onChange={(v) => set({ taxPct: v })} />
          </label>
          <span className="hint">{inv.taxPct === null ? `the price list's ${c.taxPct} %` : ''}</span>
          {p.project.kind !== 'crossover' && (
            <label>
              <input type="checkbox" checked={inv.withCrossover} onChange={(e) => set({ withCrossover: e.target.checked })} /> Add the Crossover page's parts
            </label>
          )}
        </div>
        <label className="block">
          Bill to <textarea rows={3} cols={50} value={inv.customer} onChange={(e) => set({ customer: e.target.value })} />
        </label>

        <table className="invoice-lines">
          <thead>
            <tr>
              <th>Show</th>
              <th>Description</th>
              <th>Qty</th>
              <th>Unit</th>
              <th>Unit price</th>
              <th>Taxable</th>
              <th>Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>{lines.map(row)}</tbody>
        </table>
        <div className="actions">
          <button type="button" onClick={() => set({ extra: [...inv.extra, { id: newId(), kind: 'custom', desc: '', qty: 1, unitCents: 0, taxable: true }] })}>
            Add a line
          </button>
          <button type="button" onClick={() => set({ extra: [...inv.extra, { id: newId(), kind: 'labour', desc: 'Labour', qty: 1, unitCents: 0, taxable: false }] })}>
            Add labour (hours x rate)
          </button>
          <button type="button" disabled={Object.keys(inv.edits).length === 0} onClick={() => set({ edits: {} })}>
            Undo my changes to the material lines
          </button>
        </div>

        <h3>Fees (after tax)</h3>
        {inv.fees.map((f) => (
          <div className="actions" key={f.id}>
            <input type="text" className="left" size={30} aria-label="Fee" value={f.desc} placeholder="Delivery, card fee..." onChange={(e) => set({ fees: inv.fees.map((x) => (x.id === f.id ? { ...x, desc: e.target.value } : x)) })} />
            <MoneyInput label="Fee amount" cents={f.cents} onChange={(v) => set({ fees: inv.fees.map((x) => (x.id === f.id ? { ...x, cents: v ?? 0 } : x)) })} />
            <button type="button" onClick={() => set({ fees: inv.fees.filter((x) => x.id !== f.id) })}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" onClick={() => set({ fees: [...inv.fees, { id: newId(), desc: '', cents: 0 }] })}>
          Add a fee
        </button>

        <label className="block">
          Notes <textarea rows={3} cols={60} value={inv.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <label className="block">
          Terms <textarea rows={3} cols={60} value={inv.terms} onChange={(e) => set({ terms: e.target.value })} />
        </label>
        <h3>As printed</h3>
      </div>

      <article className="invoice-doc" aria-label={`${title} as printed`}>
        <div className="invoice-head">
          <div>
            {c.logo && <img src={c.logo} alt="" className="invoice-logo" />}
            <div className="block-text">
              <b>{c.business.name}</b>
              {'\n'}
              {c.business.address}
              {c.business.contact ? `\n${c.business.contact}` : ''}
            </div>
          </div>
          <div className="invoice-title">
            <h1>{title}</h1>
            <dl>
              <dt>Number</dt>
              <dd>{inv.number}</dd>
              <dt>Date</dt>
              <dd>{date}</dd>
              <dt>{inv.kind === 'invoice' ? 'Due' : 'Valid until'}</dt>
              <dd>{due}</dd>
            </dl>
          </div>
        </div>
        {inv.customer && (
          <div className="block-text bill-to">
            <b>Bill to</b>
            {'\n'}
            {inv.customer}
          </div>
        )}
        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th className="num">Qty</th>
              <th>Unit</th>
              <th className="num">Unit price</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines
              .filter((l) => !l.hidden)
              .map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.desc}
                    {!l.taxable && taxPct > 0 ? ' *' : ''}
                  </td>
                  <td className="num">{l.qty}</td>
                  <td>{l.unit}</td>
                  <td className="num">{l.unitCents === null ? '' : money(l.unitCents, c.currency)}</td>
                  <td className="num">{l.unitCents === null ? '' : fmt(l.amountCents)}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <dl className="invoice-totals">
          <dt>Subtotal</dt>
          <dd>{fmt(t.subtotal)}</dd>
          {taxPct > 0 && (
            <>
              <dt>
                Tax {taxPct} % on {fmt(t.taxableBase)}
              </dt>
              <dd>{fmt(t.tax)}</dd>
            </>
          )}
          {inv.fees.map((f) => (
            <span key={f.id} style={{ display: 'contents' }}>
              <dt>{f.desc || 'Fee'}</dt>
              <dd>{fmt(f.cents)}</dd>
            </span>
          ))}
          <dt className="total">Total</dt>
          <dd className="total">{fmt(t.total)}</dd>
        </dl>
        {taxPct > 0 && lines.some((l) => !l.hidden && !l.taxable) && <p className="dim">* not taxed</p>}
        {inv.notes && <div className="block-text">{inv.notes}</div>}
        {inv.terms && <div className="block-text dim">{inv.terms}</div>}
      </article>
    </section>
  );
}
