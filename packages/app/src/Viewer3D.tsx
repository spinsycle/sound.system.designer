// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The 3D viewer with its controls: which view (the whole system or one cabinet), which walls to leave out, explode,
// see-through and the drivers.
import { useMemo, useState } from 'react';
import type { BuildView } from './buildlist';
import { type Wall, WALLS, clearances, layout3d, views3d } from './layout3d';
import { Scene3D } from './Scene3D';
import type { Project } from './system';

export function Viewer3D({ project, build }: { project: Project; build: BuildView }) {
  const views = useMemo(() => views3d(build), [build]);
  const [viewId, setViewId] = useState('system');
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
  const toggle = (w: Wall): void => {
    const next = new Set(hidden);
    if (next.has(w)) next.delete(w);
    else next.add(w);
    setHidden(next);
  };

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
      <Scene3D layout={layout} explode={explode} transparent={transparent} speakers={speakers} clashes={clashes} hidden={hidden} frameKey={view.id} onPickWall={toggle} />
      <p className="hint">
        Drag to orbit, scroll or pinch to zoom. Click a wall to hide it, or use the Walls buttons; Show all puts them back. Pick one cabinet from View to see it on its own: identical cabinets are shown once, with how many the system has. Braces (window frames) are drawn whenever bracing is on; open a wall to see them. Dividers and horn flares show when see-through, exploded or a wall is hidden. With Show speakers off the driver hole is amber and the port blue; with it on the drivers are drawn installed, to the outside diameter, cut-out and depth from the driver database (silver frame) or to an estimate from the cone (grey frame). A driver that hits a wall, brace, divider, port or another driver, and what it hits, are drawn red and listed in the warnings.
      </p>
    </>
  );
}
