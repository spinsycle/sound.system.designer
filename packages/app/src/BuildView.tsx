// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Build page: wall material and sheets, box shape and bracing per band, the cut list, baffle drawings, sheet layouts
// and the bill of materials.
import { useMemo, useState } from 'react';
import { Field } from './BoxDesigner';
import { BOX_SHAPES, BRACES, BUILD_RANGES, DEFAULT_TAPER, MATERIALS, SHOP_RANGES, TAPER_RANGE } from './build';
import type { Range } from './model';
import { BOOK_PROPORTIONS, type Cabinet, type BuildView as Build, computeBuild, holePositions, outerCabinet, usesProportions } from './buildlist';
import { DoubleBaffleControls } from './LayoutControls';
import { saveText } from './desktop';
import { baffleHeight, baffleSvg, foldSvg, panelSvg, ringSvg, sheetDxf, sheetSvg, slug } from './export';
import { type FrontRing, RING_SCREW_CM, ringScrews } from './carfront';
import { clashWarnings, clearances, layout3d } from './layout3d';
import { Scene3D } from './Scene3D';
import type { Band, Project } from './system';
import { sanitizeProject } from './system';
import { MATERIALS_IN, type Units, UNITS, formatDecimal, formatLength, fromMm, parseLength, swapShopDefaults, toMm } from './units';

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
  const holes = rear ? (c.rearHoles ?? []) : c.cutouts;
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
        {holes.map((h, i) => (h.shape === 'rect' ? `${c.fold ? (i === 0 ? 'Throat opening' : 'Mouth') : 'Port opening'} ${mm(h.wM!, u)} x ${mm(h.hM!, u)} ${u}` : `${h.kind === 'port' ? 'Port' : 'Driver'} hole ${mm(h.diameterM, u)} ${u}`)).join(', ')}.
        {c.magnetOut && !rear ? ' Motors stick out through the baffle: leave room for them outside.' : ''}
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
        Sheet {sheet + 1} of {v.sheets}: {here.length} pieces, {formatLength(p.shop.sheetLmm, p.units)} x {formatLength(p.shop.sheetWmm, p.units)} {p.units}.
      </figcaption>
    </figure>
  );
}

/** The box already has these proportions (scaled alike: 3.2 : 5.2 : 2 is Thiele too), so its button shows as the current one. */
const sameRatio = (b: { rw: number; rh: number; rd: number }, r: { rw: number; rh: number; rd: number }): boolean => Math.abs(b.rw / b.rd - r.rw / r.rd) < 0.005 && Math.abs(b.rh / b.rd - r.rh / r.rd) < 0.005;

export function BuildView({ project, onChange }: { project: Project; onChange: (p: Project) => void }) {
  const v = useMemo(() => computeBuild(project), [project]);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState('');
  /** Save a file, and say where it went (or why not). */
  const download = (name: string, text: string, mime: string): void => {
    void saveText(name, text, mime).then((r) => setSaved(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error));
  };
  const [explode, setExplode] = useState(0);
  const [transparent, setTransparent] = useState(false);
  const [speakers, setSpeakers] = useState(true);
  const layout = useMemo(() => layout3d(v, project), [v, project]);
  const clashes = useMemo(() => clearances(layout), [layout]);
  const warnings = useMemo(() => [...v.warnings, ...clashWarnings(clashes, layout, v.bands.map((b) => b.name), project.units)], [v, clashes, layout, project.units]);
  const base = slug(project.name);
  const set = (patch: Partial<Project>): void => onChange(sanitizeProject({ ...project, ...patch }));
  const setShop = (patch: Partial<Project['shop']>): void => set({ shop: { ...project.shop, ...patch } });
  const setBuild = (k: number, patch: Partial<Band['build']>): void => set({ bands: project.bands.map((b, i) => (i === k ? { ...b, build: { ...b.build, ...patch } } : b)) });
  const copy = (): void => {
    navigator.clipboard.writeText(csv(v, project.units)).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <main>
      <div className="controls">
        <section>
          <h2>Walls and sheets</h2>
          <div className="segmented" role="radiogroup" aria-label="Units">
            {UNITS.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={project.units === x.id} className={project.units === x.id ? 'on' : ''} onClick={() => set({ units: x.id, shop: swapShopDefaults(project.shop, x.id) })}>
                {x.label}
              </button>
            ))}
          </div>
          <div className="segmented" role="radiogroup" aria-label="Wall material">
            {(project.units === 'in' ? MATERIALS_IN : MATERIALS).map((m) => (
              <button key={m.label} type="button" role="radio" aria-checked={project.shop.thicknessMm === m.thicknessMm} className={project.shop.thicknessMm === m.thicknessMm ? 'on' : ''} onClick={() => setShop({ thicknessMm: m.thicknessMm })}>
                {m.label}
              </button>
            ))}
          </div>
          <LengthField id="shop-t" range={SHOP_RANGES.thicknessMm} valueMm={project.shop.thicknessMm} units={project.units} onChangeMm={(x) => setShop({ thicknessMm: x })} />
          <LengthField id="shop-l" range={SHOP_RANGES.sheetLmm} valueMm={project.shop.sheetLmm} units={project.units} onChangeMm={(x) => setShop({ sheetLmm: x })} />
          <LengthField id="shop-w" range={SHOP_RANGES.sheetWmm} valueMm={project.shop.sheetWmm} units={project.units} onChangeMm={(x) => setShop({ sheetWmm: x })} />
          <LengthField id="shop-k" range={SHOP_RANGES.kerfMm} valueMm={project.shop.kerfMm} units={project.units} onChangeMm={(x) => setShop({ kerfMm: x })} />
          <div className="field">
            <label htmlFor="project-name">Project name</label>
            <input id="project-name" type="text" className="left" value={project.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <p className="hint">Millimetres or inches (fractions such as 3/4 or 1 1/2 work in inches; the Build page and the exported files follow, the box pages stay metric). The project name is used in exported file names.</p>
        </section>
        {project.kind === 'system' && project.bands.slice(0, project.nBands).map((band, k) => (
          <section key={k}>
            <h2>{v.bands[k]!.name}</h2>
            <p className="hint">{v.bands[k]!.summary}</p>
            <h3>Box shape and bracing</h3>
            <div className="field stacked">
              <label htmlFor={`shape-${k}`}>Shape</label>
              <select id={`shape-${k}`} value={band.build.shape ?? 'box'} onChange={(e) => setBuild(k, { shape: e.target.value as NonNullable<Band['build']['shape']> })}>
                {BOX_SHAPES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            {(band.build.shape ?? 'box') !== 'box' && <Field id={`taper-${k}`} range={TAPER_RANGE} value={band.build.taper ?? DEFAULT_TAPER} onChange={(x) => setBuild(k, { taper: x })} />}
            {usesProportions(band.design) ? (
              <>
                <Field id={`rw-${k}`} range={BUILD_RANGES.rw} value={band.build.rw} onChange={(x) => setBuild(k, { rw: x })} />
                <Field id={`rh-${k}`} range={BUILD_RANGES.rh} value={band.build.rh} onChange={(x) => setBuild(k, { rh: x })} />
                <Field id={`rd-${k}`} range={BUILD_RANGES.rd} value={band.build.rd} onChange={(x) => setBuild(k, { rd: x })} />
                <div className="segmented" aria-label="Cookbook proportions">
                  {BOOK_PROPORTIONS.map((r) => (
                    <button key={r.label} type="button" className={sameRatio(band.build, r) ? 'on' : ''} aria-pressed={sameRatio(band.build, r)} onClick={() => setBuild(k, { rw: r.rw, rh: r.rh, rd: r.rd })}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="hint">
                No proportions here: {band.design.type === 'horn' ? "a horn's box follows its flare (its width, the folds and the depth on the box page)" : "a line's box follows the line (its length and areas on the box page)"}.
              </p>
            )}
            <div className="field">
              <label htmlFor={`brace-${k}`}>Bracing</label>
              <select id={`brace-${k}`} value={band.build.brace} onChange={(e) => setBuild(k, { brace: e.target.value as Band['build']['brace'] })}>
                {BRACES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
            <DoubleBaffleControls idp={`band-${k}`} on={band.build.doubleBaffle === true} outerMm={band.build.outerMm ?? 0} wallMm={project.shop.thicknessMm} onChange={(patch) => setBuild(k, patch)} />
            <p className="hint">
              {usesProportions(band.design) ? 'Proportions of the inside, width : height : depth' : 'Inside size'}{(band.build.shape ?? 'box') !== 'box' ? ' (the width is the wide end; a tapered box is for sealed, ported and passive-radiator boxes with one driver)' : ''}. {v.bands[k]!.cabinets.map((c) => `${c.title}: ${mm(c.geometry.wI, project.units)} x ${mm(c.geometry.hI, project.units)} x ${mm(c.geometry.dI, project.units)} ${project.units} inside`).join('; ') || 'Horn sections only.'}
            </p>
          </section>
        ))}
      </div>

      <div className="charts one">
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
                  <td className="left pad">{r.note}</td>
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

        <section className="no-print">
          <h2>3D preview</h2>
          <div className="actions">
            <label htmlFor="explode">Explode</label>
            <input id="explode" type="range" min={0} max={1} step={0.05} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
            <button type="button" aria-pressed={transparent} className={transparent ? 'on' : ''} onClick={() => setTransparent(!transparent)}>
              See through
            </button>
            <button type="button" aria-pressed={speakers} className={speakers ? 'on' : ''} onClick={() => setSpeakers(!speakers)}>
              Show speakers
            </button>
          </div>
          <Scene3D layout={layout} explode={explode} transparent={transparent} speakers={speakers} clashes={clashes} />
          <p className="hint">Drag to orbit, scroll or pinch to zoom. One cabinet per band is drawn; braces (drawn as window frames) and dividers show when see-through or exploded; every driver and port hole is cut through its baffle. With Show speakers off the driver hole is amber and the port blue; with it on the drivers are drawn installed, motor inside or outside as set on the box page, to the outside diameter, cut-out and depth from the driver database (silver frame) or to an estimate from the cone (grey frame). A driver that hits a wall, brace, divider, port or another driver, and what it hits, are drawn red and listed in the warnings.</p>
        </section>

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

        <section>
          <h2>Sheets</h2>
          <p className="hint">
            {v.sheets} {v.sheets === 1 ? 'sheet' : 'sheets'}, {(v.waste * 100).toFixed(0)} % waste. Pieces lie long side along the sheet.
          </p>
          <div className="drawings">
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
                    {b.item}
                  </th>
                  <td>{b.qty}</td>
                  <td className="left pad">{b.unit}</td>
                  <td className="left pad">{b.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {warnings.length > 0 && (
            <ul className="warnings">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <ul className="notes">
            {v.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
