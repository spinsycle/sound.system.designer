// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The controls for how drivers sit in a cabinet (columns, motor in or out, push-pull, facing) and for the port's shape.
// Shared by the PA box page, the home speaker page and the car page: each passes the Design (or layout) it edits.
import { Field } from './BoxDesigner';
import * as P from '@soundsystemdesigner/physics';
import { BOX_RANGES, type Design, type DriverLayout, ISO_MOUNTS, type IsoMount, LAYOUT_RANGES, isoAllowed, sanitizeLayout } from './model';
import { MATERIALS, OUTER_RANGE, WALL_KEYS, type WallMm } from './build';
import { Choice, Notes } from './ui';
import { MATERIALS_IN, type Units, formatLength } from './units';

/**
 * Port: round (diameter), a rectangular tube or a slot along a wall (width, height, horizontal or vertical), and for a ported box the
 * switch that sizes it for air speed. Typing a size turns that switch off. `idp` keeps element ids unique per page.
 */
export function PortControls({ design, onChange, idp }: { design: Design; onChange: (patch: Partial<Design>) => void; idp: string }) {
  const shape = design.portShape === 'round' ? 'round' : design.portOnWall ? 'slot' : 'rect';
  const auto = design.type === 'ported' && design.portAuto;
  const byHand = (patch: Partial<Design>): void => onChange({ ...patch, portAuto: false });
  return (
    <div className="port-controls">
      <Choice
        label="Port shape"
        value={shape}
        options={[{ id: 'round', label: 'Round port' }, { id: 'rect', label: 'Rectangular tube' }, { id: 'slot', label: 'Slot along a wall' }]}
        onPick={(v) => onChange(v === 'round' ? { portShape: 'round', portOnWall: false } : { portShape: 'rect', portOnWall: v === 'slot' })}
      />
      {design.type === 'ported' && (
        <label className="check">
          <input type="checkbox" checked={design.portAuto} onChange={(e) => onChange({ portAuto: e.target.checked })} /> Size the port for air speed ({P.PORT_SPEED_TARGET} m/s, up to {P.PORT_SPEED_MAX} m/s where it would not fit)
        </label>
      )}
      {auto ? (
        <p className="hint">The size is chosen for the air speed (see the port readouts); the shape and direction are kept. Type a size to set it by hand.</p>
      ) : null}
      {design.portShape === 'round' ? (
        <Field id={`${idp}-pd`} slider range={BOX_RANGES.portDiameterCm} value={design.portDiameterCm} onChange={(v) => byHand({ portDiameterCm: v })} />
      ) : (
        <>
          <Field id={`${idp}-pw`} range={BOX_RANGES.portWidthCm} value={design.portWidthCm} onChange={(v) => byHand({ portWidthCm: v })} />
          <Field id={`${idp}-ph`} range={BOX_RANGES.portHeightCm} value={design.portHeightCm} onChange={(v) => byHand({ portHeightCm: v })} />
          <Choice label="Port direction" value={design.portOrient} options={[{ id: 'horizontal', label: 'Horizontal' }, { id: 'vertical', label: 'Vertical' }]} onPick={(portOrient) => onChange({ portOrient })} />
          {design.portOnWall && <p className="hint">A slot is built against the bottom wall (a side wall when vertical): the wall is one of its sides, so the cut list has three panels for it, not four.</p>}
        </>
      )}
    </div>
  );
}

/**
 * A double baffle (1.20): a second front baffle glued over the first, with holes the drivers' frames sit in so they look flush. Its
 * thickness starts at the wall's; a thinner sheet about as thick as the flanges makes them truly flush.
 */
/**
 * Isobaric (1.32): every driver becomes a pair working as one (half the Vas, so about half the box), how the pair is mounted and how
 * its two coils are wired. Shown only for the box types that take it.
 */
export function IsoControls({ design, onChange, idp }: { design: Design; onChange: (patch: Partial<Design>) => void; idp: string }) {
  if (!isoAllowed(design.type)) return null;
  const iso = design.iso;
  const set = (patch: Partial<Design['iso']>): void => onChange({ iso: { ...iso, ...patch } });
  return (
    <>
      <div className="checks">
        <label>
          <input id={`${idp}-iso`} type="checkbox" checked={iso.on} onChange={(e) => set({ on: e.target.checked })} />
          Isobaric (two drivers as one: half the Vas, about half the box)
        </label>
      </div>
      {iso.on && (
        <>
          <div className="field">
            <label htmlFor={`${idp}-iso-mount`}>Isobaric mounting</label>
            <select id={`${idp}-iso-mount`} value={iso.mount} onChange={(e) => set({ mount: e.target.value as IsoMount })}>
              {ISO_MOUNTS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${idp}-iso-wire`}>Pair's coils</label>
            <select id={`${idp}-iso-wire`} value={iso.series ? 'series' : 'parallel'} onChange={(e) => set({ series: e.target.value === 'series' })}>
              <option value="parallel">In parallel (half the resistance)</option>
              <option value="series">In series (twice the resistance, 6 dB down)</option>
            </select>
          </div>
        </>
      )}
    </>
  );
}

/**
 * More brace types (1.33): a count for each kind, mixed freely with the window braces above. Folded under "More brace types" and opened
 * when any is set. Rectangular boxes only; the build warns for any other shape.
 */
export function ExtraBraceControls({ items, onChange, idp }: { items: readonly P.BraceItem[] | undefined; onChange: (patch: { extraBraces: P.BraceItem[] }) => void; idp: string }) {
  const list = items ?? [];
  const itemOf = (k: P.ExtraBrace): P.BraceItem => list.find((b) => b.kind === k) ?? { kind: k, count: 0 };
  const put = (k: P.ExtraBrace, patch: Partial<P.BraceItem>): void => {
    const next = { ...itemOf(k), ...patch };
    const rest = list.filter((b) => b.kind !== k);
    onChange({ extraBraces: next.count > 0 ? [...rest, { ...next, count: Math.round(next.count) }] : rest });
  };
  const total = list.reduce((a, b) => a + b.count, 0);
  return (
    <Notes summary={total ? `More brace types (${total})` : 'More brace types'}>
      {P.EXTRA_BRACES.map((b) => {
        const it = itemOf(b.id);
        const r = P.BRACE_SIZES[b.id];
        // the size in mm (a shelf: the share cut out, in %)
        const pct = b.id === 'shelf';
        const k = pct ? 100 : 1000;
        return (
          <div key={b.id}>
            <Field id={`${idp}-xb-${b.id}`} range={{ label: b.label, unit: '', min: 0, max: P.EXTRA_BRACE_MAX, linear: true }} value={it.count} onChange={(n) => put(b.id, { count: n })} />
            {it.count > 0 && (
              <Field id={`${idp}-xb-${b.id}-size`} range={{ label: `${b.label}: ${r.label}`, unit: pct ? '%' : 'mm', min: r.min * k, max: r.max * k, linear: true }} value={Math.round(P.braceSize(it) * k * 10) / 10} onChange={(v) => put(b.id, { size: v / k })} />
            )}
            <p className="hint">{b.hint[0]!.toUpperCase() + b.hint.slice(1)}.</p>
          </div>
        );
      })}
    </Notes>
  );
}

/**
 * A board per panel (1.48): off, every panel is the wall material; on, each of the front, back, top, bottom, sides and the inner panels
 * picks its stock. `why` says why a shape cannot take it (it is then shown off and greyed).
 */
export function BoardControls({ wallMm, shopMm, units, why, onChange, idp }: { wallMm?: WallMm; shopMm: number; units: Units; why?: string; onChange: (patch: { wallMm?: WallMm }) => void; idp: string }) {
  const on = wallMm !== undefined && !why;
  const stock = units === 'in' ? MATERIALS_IN : MATERIALS;
  const options = [{ id: 0, label: `Wall material (${formatLength(shopMm, units)} ${units})` }, ...stock.map((m) => ({ id: m.thicknessMm, label: m.label }))];
  const set = (k: keyof WallMm, mm: number): void => {
    const next: WallMm = { ...wallMm };
    if (mm > 0) next[k] = mm;
    else delete next[k];
    onChange({ wallMm: Object.keys(next).length ? next : { front: shopMm } });
  };
  return (
    <div className="boards">
      <label className="check">
        <input type="checkbox" id={`${idp}-boards`} checked={on} disabled={!!why} onChange={(e) => onChange({ wallMm: e.target.checked ? { front: shopMm } : undefined })} /> A board per panel
      </label>
      {why && <p className="hint">{why}</p>}
      {on && WALL_KEYS.map((k) => <Choice key={k.id} id={`${idp}-board-${k.id}`} label={k.label} value={wallMm[k.id] === undefined || wallMm[k.id] === shopMm ? 0 : wallMm[k.id]!} options={options} onPick={(mm) => set(k.id, mm)} other="Other thickness" />)}
    </div>
  );
}

export function DoubleBaffleControls({ on, outerMm, wallMm, onChange, idp }: { on: boolean; outerMm: number; wallMm: number; onChange: (patch: { doubleBaffle?: boolean; outerMm?: number }) => void; idp: string }) {
  return (
    <div className="double-baffle">
      <label className="check">
        <input type="checkbox" id={`${idp}-double`} checked={on} onChange={(e) => onChange({ doubleBaffle: e.target.checked })} /> Double baffle (the drivers sit flush)
      </label>
      {on && <Field id={`${idp}-outer`} range={OUTER_RANGE} value={outerMm || wallMm} onChange={(v) => onChange({ outerMm: v === wallMm ? 0 : v })} />}
    </div>
  );
}

/**
 * How the cabinet's drivers are placed. `count` is how many drivers share the cabinet (set elsewhere); with push-pull they split over
 * the front and back walls. `pushPullOk` hides push-pull where it is not offered.
 */
export function LayoutControls({ layout, count, onChange, idp, pushPullOk = true, colsOk = true }: { layout: DriverLayout; count: number; onChange: (l: DriverLayout) => void; idp: string; pushPullOk?: boolean; colsOk?: boolean }) {
  const set = (patch: Partial<DriverLayout>): void => onChange(sanitizeLayout({ ...layout, ...patch }));
  const split = layout.pushPull && layout.pushPullStyle === 'walls' && count >= 2;
  const face = split ? Math.ceil(count / 2) : count;
  const cols = layout.cols > 0 ? Math.min(layout.cols, Math.max(face, 1)) : face;
  const rows = Math.ceil(face / Math.max(cols, 1));
  return (
    <div className="layout-controls">
      {colsOk && (
        <>
          <Field id={`${idp}-cols`} range={{ ...LAYOUT_RANGES.cols, label: 'Columns (0 = automatic)' }} value={layout.cols} onChange={(v) => set({ cols: Math.round(v) })} />
          <p className="hint">
            {face} driver{face === 1 ? '' : 's'} on the {layout.facing === 'down' ? 'bottom' : 'front'}: {layout.cols === 0 ? 'automatic layout' : `${cols} column${cols === 1 ? '' : 's'} x ${rows} row${rows === 1 ? '' : 's'}`}
            {split ? `, and ${count - face} on the back wall` : ''}.
          </p>
        </>
      )}
      <Choice label="Magnet" value={layout.mount} options={[{ id: 'in', label: 'Magnet inside' }, { id: 'out', label: 'Magnet outside' }]} onPick={(mount) => set({ mount })} />
      <Choice label="Facing" value={layout.facing} options={[{ id: 'front', label: 'Facing front' }, { id: 'down', label: 'Facing down' }]} onPick={(facing) => set({ facing })} />
      {layout.facing === 'down' && <Field id={`${idp}-clr`} range={LAYOUT_RANGES.clearanceCm} value={layout.clearanceCm} onChange={(v) => set({ clearanceCm: v })} />}
      {pushPullOk && (
        <div className="field">
          <label htmlFor={`${idp}-pp`}>Push-pull</label>
          <input id={`${idp}-pp`} type="checkbox" checked={layout.pushPull} onChange={(e) => set({ pushPull: e.target.checked })} />
          <span className="unit">{layout.pushPull ? (count >= 2 ? (layout.pushPullStyle === 'side' ? 'side by side, one magnet in and one out, opposite polarity' : 'pairs on opposite walls, opposite polarity') : 'needs two or more drivers') : 'off'}</span>
        </div>
      )}
      {pushPullOk && layout.pushPull && <Choice label="Push-pull style" value={layout.pushPullStyle} options={[{ id: 'walls', label: 'Opposite walls' }, { id: 'side', label: 'Side by side, magnet in and out' }]} onPick={(pushPullStyle) => set({ pushPullStyle })} />}
    </div>
  );
}
