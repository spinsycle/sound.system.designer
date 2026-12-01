// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Build page: wall material and sheets, box shape and bracing per band, the cut list, baffle drawings, sheet layouts
// and the bill of materials.
import { useMemo, useState } from 'react';
import { Field } from './BoxDesigner';
import { MATERIALS, SHOP_RANGES } from './build';
import type { Range } from './model';
import { type Cabinet, type BuildView as Build, type HolePos, computeBuild, holePositions, outerCabinet, wallsWithHoles } from './buildlist';
import { type WallFrame, wallFrames } from './walls';
import { saveText } from './desktop';
import { baffleHeight, baffleSvg, foldSvg, panelSvg, ringSvg, sheetDxf, sheetSvg, slug, wallSvg } from './export';
import { type FrontRing, RING_SCREW_CM, ringScrews } from './carfront';
import { clashWarnings, clearances, layout3d } from './layout3d';
import type { Project } from './system';
import { sanitizeProject } from './system';
import { MATERIALS_IN, type Units, formatDecimal, formatLength, fromMm, parseLength, toMm } from './units';
import { Choice, DesignPage, Notes, type StripItem, useLocalize, usePrinting, useTab } from './ui';

/** A length in metres, as text in the chosen unit. */
const mm = (m: number, u: Units): string => formatLength(m * 1000, u);

/** A wall or sheet size: stored in millimetres, shown and typed in the chosen unit (fractions work in inches). */
function LengthField(p: { id: string; range: Range; valueMm: number; units: Units; onChangeMm: (mm: number) => void }) {
  const r = { ...p.range, min: fromMm(p.range.min, p.units), max: fromMm(p.range.max, p.units), unit: p.units };
  return (
    <Field
      id={p.id}
      range={r}
      value={fromMm(p.valueMm, p.units)}
      onChange={(v) => p.onChangeMm(Math.round(toMm(v, p.units) * 1000) / 1000)}
      parse={(t) => {
        const m = parseLength(t, p.units);
        return m === null ? null : fromMm(m, p.units);
      }}
    />
  );
}

function csv(v: Build, u: Units): string {
  const q = (s: string): string => `"${s.replace(/"/g, '""')}"`;
  const lines = ['Cut list', `Band,Part,Length ${u},Width ${u},Qty,Note`, ...v.cutList.map((r) => [q(r.band), q(r.part), formatDecimal(r.l, u), formatDecimal(r.w, u), r.qty, q(r.note)].join(',')), '', 'Bill of materials', 'Item,Qty,Unit,Note', ...v.bom.map((b) => [q(b.item), b.qty, b.unit, q(b.note)].join(','))];
  return lines.join('\n');
}

/** Baffle to scale: the driver holes and port holes where the layout puts them. A push-pull box also gets its back wall. */
function Baffle({ c, u, rear = false }: { c: Cabinet; u: Units; rear?: boolean }) {
  const g = c.geometry;
  const h0 = baffleHeight(c);
  const holes = holePositions(c, rear);
  // the back wall of a plan trapezoid is its narrow end; every other back is as wide as the baffle
  const w0 = rear && c.taper?.axis === 'plan' ? c.taper.narrowO : g.wO;
  const pad = 0.03;
  const what = rear ? 'back wall (push-pull drivers or a rear port)' : c.facing === 'down' ? 'bottom baffle (drivers fire down)' : 'front baffle';
  return (
    <figure className="baffle">
      <svg viewBox={`${-pad} ${-pad} ${w0 + 2 * pad} ${h0 + 2 * pad}`} role="img" aria-label={`${c.title} ${what}, ${mm(w0, u)} by ${mm(h0, u)} ${u === 'in' ? 'inches' : 'millimetres'}`}>
        {c.taper?.axis === 'height' ? (
          <polygon points={`${(c.taper.wideO - c.taper.narrowO) / 2},0 ${(c.taper.wideO + c.taper.narrowO) / 2},0 ${g.wO},${h0} 0,${h0}`} className="piece" />
        ) : (
          <rect x={0} y={0} width={w0} height={h0} className="piece" />
        )}
        {holePositions(c, rear).map((h, i) =>
          h.shape === 'rect' ? (
            <rect key={i} x={h.cx - h.w / 2} y={h.cy - h.h / 2} width={h.w} height={h.h} className="hole port-hole" />
          ) : (
            <circle key={i} cx={h.cx} cy={h.cy} r={h.r} className={h.kind === 'port' ? 'hole port-hole' : 'hole'} />
          ),
        )}
      </svg>
      <figcaption>
        {c.title}, {what}: {mm(c.outside?.[0] ?? g.wO, u)} x {mm(c.outside?.[1] ?? g.hO, u)} x {mm(c.outside?.[2] ?? g.dO, u)} {u} outside{c.wedge ? ` (baffle ${mm(g.wO, u)} x ${mm(g.hO, u)})` : ''}.{' '}
        {holes.map((h, i) => (h.shape === 'rect' ? `${c.fold ? (i === 0 ? 'Throat opening' : 'Mouth') : 'Port opening'} ${mm(h.w, u)} x ${mm(h.h, u)} ${u}` : `${h.kind === 'port' ? 'Port' : 'Driver'} hole ${mm(2 * h.r, u)} ${u}`)).join(', ')}.
        {c.magnetOut && !rear ? ' Motors stick out through the baffle: leave room for them outside.' : ''}
      </figcaption>
    </figure>
  );
}

/** A wall drivers were put on by hand (1.46), to scale as seen from outside it. */
function WallDrawing({ f, holes, title, u }: { f: WallFrame; holes: readonly HolePos[]; title: string; u: Units }) {
  const pad = 0.03;
  return (
    <figure className="baffle">
      <svg viewBox={`${-pad} ${-pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`} role="img" aria-label={`${title}, ${mm(f.w, u)} by ${mm(f.h, u)} ${u === 'in' ? 'inches' : 'millimetres'}`}>
        <polygon points={f.poly.map(([x, y]) => `${x},${y}`).join(' ')} className="piece" />
        {holes.map((h, i) => (h.shape === 'rect' ? <rect key={i} x={h.cx - h.w / 2} y={h.cy - h.h / 2} width={h.w} height={h.h} className="hole port-hole" /> : <circle key={i} cx={h.cx} cy={h.cy} r={h.r} className={h.kind === 'port' ? 'hole port-hole' : 'hole'} />))}
      </svg>
      <figcaption>
        {title}, as seen from outside: {mm(f.w, u)} x {mm(f.h, u)} {u}. {holes.map((h) => `${h.kind === 'port' ? 'Port' : h.mount ? 'Driver' : 'Passive radiator'} hole ${h.shape === 'rect' ? `${mm(h.w, u)} x ${mm(h.h, u)}` : mm(2 * h.r, u)} ${u}`).join(', ')}.
      </figcaption>
    </figure>
  );
}

/** An adapter ring to scale: outside, the driver's cut-out and four screw holes. */
function Ring({ r, u }: { r: FrontRing; u: Units }) {
  const w = r.outer.wCm / 100;
  const h = r.outer.hCm / 100;
  const pad = 0.01;
  const shape = (k: 'round' | 'oval', ww: number, hh: number, cls: string) => (k === 'round' ? <circle cx={w / 2} cy={h / 2} r={ww / 2} className={cls} /> : <ellipse cx={w / 2} cy={h / 2} rx={ww / 2} ry={hh / 2} className={cls} />);
  return (
    <figure className="baffle">
      <svg viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} role="img" aria-label={`${r.title}, ${mm(w, u)} by ${mm(h, u)} ${u === 'in' ? 'inches' : 'millimetres'}`}>
        {shape(r.outer.kind, w, h, 'piece')}
        {shape(r.inner.kind, r.inner.wCm / 100, r.inner.hCm / 100, 'hole')}
        {ringScrews(r).map((s, i) => (
          <circle key={i} cx={w / 2 + s.x / 100} cy={h / 2 + s.y / 100} r={RING_SCREW_CM / 200} className="hole port-hole" />
        ))}
      </svg>
      <figcaption>
        {r.title}: outside {mm(w, u)} x {mm(h, u)} {u}, cut-out {mm(r.inner.wCm / 100, u)}
        {r.inner.kind === 'oval' ? ` x ${mm(r.inner.hCm / 100, u)}` : ''} {u}, {r.thicknessCm > 0 ? `${mm(r.thicknessCm / 100, u)} ${u} thick` : 'no thickness'}, four screw holes.
      </figcaption>
    </figure>
  );
}

function Sheet({ v, sheet, p }: { v: Build; sheet: number; p: Project }) {
  const L = p.shop.sheetLmm;
  const W = p.shop.sheetWmm;
  const here = v.pieces.filter((x) => x.placement.sheet === sheet);
  return (
    <figure className="sheet">
      <svg viewBox={`0 0 ${L} ${W}`} role="img" aria-label={`Sheet ${sheet + 1} layout, ${here.length} pieces`}>
        <rect x={0} y={0} width={L} height={W} className="stock" />
        {here.map((x, i) => (
          <g key={i} className={`band-${x.band}`}>
            {x.placement.poly ? (
              <polygon points={x.placement.poly.map(([a, b]) => `${a * 1000},${b * 1000}`).join(' ')} className="cut" />
            ) : (
              <rect x={x.placement.x * 1000} y={x.placement.y * 1000} width={x.placement.w * 1000} height={x.placement.h * 1000} className="cut" />
            )}
            <text x={x.placement.x * 1000 + 12} y={x.placement.y * 1000 + 40} className="cut-label">
              {mm(x.placement.w, p.units)} x {mm(x.placement.h, p.units)}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        Sheet {sheet + 1} of {v.sheets}: {here.length} pieces, {formatLength(p.shop.sheetLmm, p.units)} x {formatLength(p.shop.sheetWmm, p.units)} {p.units}, {formatLength((v.sheetT[sheet] ?? p.shop.thicknessMm / 1000) * 1000, p.units)} {p.units} board.
      </figcaption>
    </figure>
  );
}

const BUILD_TABS = [
  { id: 'cut', label: 'Cut list' },
  { id: 'baffles', label: 'Baffles' },
  { id: 'sheets', label: 'Sheets' },
  { id: 'bom', label: 'Bill of materials' },
];

export function BuildView({ project, onChange }: { project: Project; onChange: (p: Project) => void }) {
  const loc = useLocalize();
  const [tab, setTab] = useTab('build', BUILD_TABS);
  const printing = usePrinting();
  /** The open tab's sections (1.41); every section when printing. */
  const t = (id: string): boolean => printing || tab === id;
  const v = useMemo(() => computeBuild(project), [project]);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState('');
  /** Save a file, and say where it went (or why not). */
  const download = (name: string, text: string, mime: string): void => {
    void saveText(name, text, mime).then((r) => setSaved(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error));
  };
  const layout = useMemo(() => layout3d(v, project), [v, project]);
  const clashes = useMemo(() => clearances(layout), [layout]);
  const warnings = useMemo(() => [...new Set([...v.warnings, ...clashWarnings(clashes, layout, v.bands.map((b) => b.name), project.units)])], [v, clashes, layout, project.units]);
  const base = slug(project.name);
  const set = (patch: Partial<Project>): void => onChange(sanitizeProject({ ...project, ...patch }));
  const setShop = (patch: Partial<Project['shop']>): void => set({ shop: { ...project.shop, ...patch } });
  const copy = (): void => {
    navigator.clipboard.writeText(csv(v, project.units)).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  const strip: StripItem[] = [
    { label: 'Panels', value: String(v.pieces.length) },
    { label: 'Sheets', value: `${v.sheets}`, title: `${formatLength(project.shop.sheetLmm, project.units)} x ${formatLength(project.shop.sheetWmm, project.units)} ${project.units}` },
    { label: 'Waste', value: `${(v.waste * 100).toFixed(0)} %` },
    { label: 'Warnings', value: warnings.length ? `${warnings.length} to check` : 'none', state: warnings.length ? 'fault' : 'pass', onClick: () => setTab('bom') },
  ];
  return (
    <DesignPage
      tabs={BUILD_TABS}
      tab={tab}
      onTab={setTab}
      strip={strip}
      left={
        <>
        <section>
          <h2>Walls and sheets</h2>
          <Choice id="material" label="Wall material" value={project.shop.thicknessMm} options={(project.units === 'in' ? MATERIALS_IN : MATERIALS).map((m) => ({ id: m.thicknessMm, label: m.label }))} onPick={(thicknessMm) => setShop({ thicknessMm })} other="Other thickness" />
          <LengthField id="shop-t" range={SHOP_RANGES.thicknessMm} valueMm={project.shop.thicknessMm} units={project.units} onChangeMm={(x) => setShop({ thicknessMm: x })} />
          <LengthField id="shop-l" range={SHOP_RANGES.sheetLmm} valueMm={project.shop.sheetLmm} units={project.units} onChangeMm={(x) => setShop({ sheetLmm: x })} />
          <LengthField id="shop-w" range={SHOP_RANGES.sheetWmm} valueMm={project.shop.sheetWmm} units={project.units} onChangeMm={(x) => setShop({ sheetWmm: x })} />
          <LengthField id="shop-k" range={SHOP_RANGES.kerfMm} valueMm={project.shop.kerfMm} units={project.units} onChangeMm={(x) => setShop({ kerfMm: x })} />
          <div className="field">
            <label htmlFor="project-name">Project name</label>
            <input id="project-name" type="text" className="left" value={project.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <Notes>
            <p>Millimetres or inches (fractions such as 3/4 or 1 1/2 work in inches; the Build page and the exported files follow, the box pages stay metric). The project name is used in exported file names.</p>
          </Notes>
        </section>
        </>
      }
      body={
        <>
        {t('cut') && (
        <section>
          <h2>Cut list</h2>
          <table>
            <thead>
              <tr>
                <th scope="col" className="left">
                  Band
                </th>
                <th scope="col" className="left pad">
                  Part
                </th>
                <th scope="col">Length, {project.units}</th>
                <th scope="col">Width, {project.units}</th>
                <th scope="col">Qty</th>
                <th scope="col" className="left pad">
                  Note
                </th>
              </tr>
            </thead>
            <tbody>
              {v.cutList.map((r, i) => (
                <tr key={i}>
                  <th scope="row" className="left">
                    {r.band}
                  </th>
                  <td className="left pad">{r.part}</td>
                  <td>{formatLength(r.l, project.units)}</td>
                  <td>{formatLength(r.w, project.units)}</td>
                  <td>{r.qty}</td>
                  <td className="left pad">{loc(r.note)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="actions">
            <button type="button" onClick={copy}>
              Copy cut list and parts as CSV
            </button>
            <button type="button" onClick={() => download(`${base}-cut-list.csv`, csv(v, project.units), 'text/csv')}>
              Save as CSV file
            </button>
            <button type="button" onClick={() => window.print()}>
              Export PDF (print)
            </button>
            {copied && <span className="hint"> Copied.</span>}
          </div>
          {saved && <p className="hint" role="status">{saved}</p>}
        </section>
        )}

        {t('baffles') && (
        <section>
          <h2>Baffles</h2>
          <div className="drawings">
            {v.bands.flatMap((b) =>
              b.cabinets.map((c, i) => (
                <div key={`${b.name}-${i}`}>
                  <Baffle c={{ ...c, title: `${b.name}: ${c.title}` }} u={project.units} />
                  <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-${slug(c.title)}-baffle.svg`, baffleSvg(c, `${b.name}: ${c.title}`, project.units), 'image/svg+xml')}>
                    Download SVG
                  </button>
                  {c.outerM ? (
                    <>
                      <Baffle c={{ ...outerCabinet(c), title: `${b.name}: ${c.title}, outer baffle` }} u={project.units} />
                      <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-${slug(c.title)}-outer-baffle.svg`, baffleSvg(outerCabinet(c), `${b.name}: ${c.title}, outer baffle`, project.units), 'image/svg+xml')}>
                        Download SVG (outer baffle)
                      </button>
                    </>
                  ) : null}
                  {wallsWithHoles(c)
                    .filter((x) => c.wallHoles?.[x.wall])
                    .map((x) => {
                      const f = wallFrames(c, (c.geometry.wO - c.geometry.wI) / 2)[x.wall];
                      if (!f) return null;
                      const title = `${b.name}: ${c.title}, ${x.wall} wall`;
                      return (
                        <div key={x.wall}>
                          <WallDrawing f={f} holes={x.holes} title={title} u={project.units} />
                          <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-${slug(c.title)}-${x.wall}.svg`, wallSvg(f, x.holes, title, project.units), 'image/svg+xml')}>
                            Download SVG ({x.wall} wall)
                          </button>
                        </div>
                      );
                    })}
                  {c.rearHoles && (
                    <>
                      <Baffle c={{ ...c, title: `${b.name}: ${c.title}` }} u={project.units} rear />
                      <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-${slug(c.title)}-back.svg`, baffleSvg(c, `${b.name}: ${c.title} back`, project.units, true), 'image/svg+xml')}>
                        Download SVG (back wall)
                      </button>
                    </>
                  )}
                </div>
              )),
            )}
            {v.bands.flatMap((b) =>
              b.cabinets
                .filter((c) => c.fold)
                .map((c, i) => (
                  <div key={`${b.name}-fold-${i}`}>
                    <figure className="baffle">
                      <div className="fold-drawing" aria-label={`${b.name} fold drawing, side view`} dangerouslySetInnerHTML={{ __html: foldSvg(c.fold!, project.shop.thicknessMm / 1000, `${b.name}: folded horn`, project.units, c.chamber) }} />
                      <figcaption>
                        {b.name}: folded horn, side view, front on the right. {c.fold!.septaLength.length} septa; each runs the width of the box and stops short of one end for the turn.
                      </figcaption>
                    </figure>
                    <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-fold.svg`, foldSvg(c.fold!, project.shop.thicknessMm / 1000, `${b.name}: folded horn`, project.units, c.chamber), 'image/svg+xml')}>
                      Download SVG
                    </button>
                  </div>
                )),
            )}
            {v.bands.flatMap((b) =>
              b.cabinets.flatMap((c, ci) =>
                c.panels
                  .filter((pn) => pn.poly)
                  .map((pn) => (
                    <div key={`${b.name}-${ci}-${pn.name}`}>
                      <figure className="baffle">
                        <div className="fold-drawing" aria-label={`${b.name} ${pn.name}`} dangerouslySetInnerHTML={{ __html: panelSvg(pn, `${b.name}: ${pn.name}`, project.units) ?? '' }} />
                        <figcaption>
                          {b.name}: {pn.name}, {pn.qty * b.count} to cut, drawn to scale with the length of every edge.
                        </figcaption>
                      </figure>
                      <button type="button" className="no-print" onClick={() => download(`${base}-${slug(b.name)}-${slug(pn.name)}.svg`, panelSvg(pn, `${b.name}: ${pn.name}`, project.units) ?? '', 'image/svg+xml')}>
                        Download SVG
                      </button>
                    </div>
                  )),
              ),
            )}
            {v.bands.flatMap((b) =>
              (b.rings ?? []).map((r, i) => (
                <div key={`${b.name}-ring-${i}`}>
                  <Ring r={r} u={project.units} />
                  <button type="button" className="no-print" onClick={() => download(`${base}-${slug(r.title)}.svg`, ringSvg(r, project.units), 'image/svg+xml')}>
                    Download SVG
                  </button>
                </div>
              )),
            )}
          </div>
        </section>
        )}

        {t('sheets') && (
        <section>
          <h2>Sheets</h2>
          <p className="hint">
            {v.sheets} {v.sheets === 1 ? 'sheet' : 'sheets'}, {(v.waste * 100).toFixed(0)} % waste. Pieces lie long side along the sheet; each board has its sheets of its own.
          </p>
          <div className="drawings sheets">
            {Array.from({ length: v.sheets }, (_, s) => (
              <div key={s} className="sheet-block">
                <Sheet v={v} sheet={s} p={project} />
                <div className="actions no-print">
                  <button type="button" onClick={() => download(`${base}-sheet-${s + 1}.svg`, sheetSvg(v, project, s), 'image/svg+xml')}>
                    Download SVG
                  </button>
                  <button type="button" onClick={() => download(`${base}-sheet-${s + 1}.dxf`, sheetDxf(v, project, s), 'application/dxf')}>
                    Download DXF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
        )}

        {t('bom') && (
        <section>
          <h2>Bill of materials</h2>
          <table>
            <thead>
              <tr>
                <th scope="col" className="left">
                  Item
                </th>
                <th scope="col">Qty</th>
                <th scope="col" className="left pad">
                  Unit
                </th>
                <th scope="col" className="left pad">
                  Note
                </th>
              </tr>
            </thead>
            <tbody>
              {v.bom.map((b, i) => (
                <tr key={i}>
                  <th scope="row" className="left">
                    {loc(b.item)}
                  </th>
                  <td>{b.qty}</td>
                  <td className="left pad">{b.unit}</td>
                  <td className="left pad">{loc(b.note)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {warnings.length > 0 && (
            <ul className="warnings">
              {warnings.map((w) => (
                <li key={w}>{loc(w)}</li>
              ))}
            </ul>
          )}
          <Notes>
            <ul>
              {v.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Notes>
        </section>
        )}
        </>
      }
    />
  );
}
