// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The 3D viewer with its controls: which view (the whole system or one cabinet), which walls to leave out, explode,
// see-through and the drivers.
import { useMemo, useState } from 'react';
import { type BuildView, computeBuild } from './buildlist';
import { type Wall, WALLS, clearances, layout3d, views3d } from './layout3d';
import { type PickedBrace, Scene3D } from './Scene3D';
import { Section } from './ui';
import type { Project } from './system';
import { Field } from './BoxDesigner';
import { moveBrace, placeBrace, withBraceAt } from './braceedit';
import { fromMm, parseLength, toMm } from './units';

/**
 * `focusBand`: open on that band's cabinet instead of the whole system. Without `build`, it is worked out from the project. With
 * `onChange`, braces can be picked and moved (1.25).
 */
export function Viewer3D({ project, build: given, focusBand, onChange }: { project: Project; build?: BuildView; focusBand?: number; onChange?: (p: Project) => void }) {
  const build = useMemo(() => given ?? computeBuild(project), [given, project]);
  const views = useMemo(() => views3d(build), [build]);
  const [viewId, setViewId] = useState(() => (focusBand === undefined ? 'system' : (views.find((x) => x.band === focusBand)?.id ?? 'system')));
  const view = views.find((x) => x.id === viewId) ?? views[0]!;
  const [explode, setExplode] = useState(0);
  const [transparent, setTransparent] = useState(false);
  const [speakers, setSpeakers] = useState(true);
  const [hidden, setHidden] = useState<ReadonlySet<Wall>>(new Set());
  const layout = useMemo(() => layout3d(build, project, view.id === 'system' ? undefined : view), [build, project, view]);
  const clashes = useMemo(() => clearances(layout), [layout]);
  // only the walls this view has (an outer baffle only with a double baffle)
  const present = useMemo(() => {
    const has = new Set<Wall>();
    for (const x of [...layout.boxes, ...layout.prisms]) if (x.part) has.add(x.part);
    return WALLS.filter((w) => has.has(w.id));
  }, [layout]);
  const [picked, setPicked] = useState<PickedBrace | null>(null);
  // the picked brace as the layout has it now (it is gone when bracing is turned off or the view changes)
  const ref = useMemo(() => {
    if (!picked) return null;
    for (const x of [...layout.boxes, ...layout.prisms]) if (x.band === picked.band && x.brace?.k === picked.k) return x.brace;
    return null;
  }, [layout, picked]);
  const hasBraces = layout.boxes.some((b) => b.brace) || layout.prisms.some((q) => q.brace);
  const u = project.units;
  const putBraces = (band: number, at: number[] | undefined): void => onChange?.(withBraceAt(project, band, at));
  // from the latest set, so clicks in quick succession all count
  const toggle = (w: Wall): void =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(w)) next.delete(w);
      else next.add(w);
      return next;
    });

  return (
    <>
      <div className="actions">
        <label htmlFor="view3d">View</label>
        <select id="view3d" value={view.id} onChange={(e) => setViewId(e.target.value)}>
          {views.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        <label htmlFor="explode">Explode</label>
        <input id="explode" type="range" min={0} max={1} step={0.05} value={explode} onChange={(e) => setExplode(Number(e.target.value))} />
        <button type="button" aria-pressed={transparent} className={transparent ? 'on' : ''} onClick={() => setTransparent(!transparent)}>
          See through
        </button>
        <button type="button" aria-pressed={speakers} className={speakers ? 'on' : ''} onClick={() => setSpeakers(!speakers)}>
          Show speakers
        </button>
      </div>
      <div className="actions walls" role="group" aria-label="Walls shown">
        <span>Walls</span>
        {present.map((w) => (
          <button key={w.id} type="button" aria-pressed={!hidden.has(w.id)} className={hidden.has(w.id) ? '' : 'on'} onClick={() => toggle(w.id)}>
            {w.label}
          </button>
        ))}
        <button type="button" disabled={hidden.size === 0} onClick={() => setHidden(new Set())}>
          Show all
        </button>
      </div>
      {onChange && ref && picked && (
        <div className="brace-edit" role="group" aria-label="Picked brace">
          <Field
            id="brace-at"
            range={{ label: `Brace ${ref.k + 1} of ${ref.at.length}, behind the inside of the front`, unit: u, min: 0, max: fromMm(ref.dI * 1000, u) }}
            value={Math.round(fromMm(ref.at[ref.k]! * ref.dI * 1000, u) * 100) / 100}
            onChange={(v) => putBraces(picked.band, placeBrace(ref, ref.k, toMm(v, u) / 1000))}
            parse={(t) => {
              const m = parseLength(t, u);
              return m === null ? null : fromMm(m, u);
            }}
          />
          <div className="actions">
            <button type="button" onClick={() => putBraces(picked.band, undefined)}>
              Reset braces
            </button>
            <button type="button" onClick={() => setPicked(null)}>
              Done
            </button>
          </div>
        </div>
      )}
      <Scene3D
        layout={layout}
        explode={explode}
        transparent={transparent}
        speakers={speakers}
        clashes={clashes}
        hidden={hidden}
        frameKey={view.id}
        onPickWall={toggle}
        picked={ref ? picked : null}
        {...(onChange ? { onPickBrace: setPicked, onMoveBrace: (b: PickedBrace, dz: number) => ref && putBraces(b.band, moveBrace(ref, b.k, dz)) } : {})}
      />
      {onChange && hasBraces && !ref && <p className="hint keep">Click a brace to move it: drag its arrow along the depth or type the distance. Hide a wall first to reach it, or turn on See through.</p>}
      <p className="hint">
        Drag to orbit, scroll or pinch to zoom. Click a wall to hide it, or use the Walls buttons; Show all puts them back. Pick one cabinet from View to see it on its own: identical cabinets are shown once, with how many the system has. Braces (window frames) are drawn whenever bracing is on; open a wall to see them. Dividers and horn flares show when see-through, exploded or a wall is hidden. With Show speakers off the driver hole is amber and the port blue; with it on the drivers are drawn installed, to the outside diameter, cut-out and depth from the driver database (silver frame) or to an estimate from the cone (grey frame). A driver that hits a wall, brace, divider, port or another driver, and what it hits, are drawn red and listed in the warnings.
      </p>
    </>
  );
}

/** The viewer docked at the top of a design page's right column: it follows every change made on the page. Folds away. */
export function ViewerDock({ project, focusBand, onChange }: { project: Project; focusBand?: number; onChange?: (p: Project) => void }) {
  return (
    <Section title="3D view" className="viewer-dock no-print">
      <Viewer3D key={focusBand ?? -1} project={project} focusBand={focusBand} onChange={onChange} />
    </Section>
  );
}
