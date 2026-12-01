// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The 3D viewer with its controls: which view (the whole system or one cabinet), which walls to leave out, explode,
// see-through and the drivers.
import { useDeferredValue, useMemo, useState } from 'react';
import { type BuildView, computeBuild, portGapWarnings } from './buildlist';
import { type DriverRef, type PortRef, type Wall, WALLS, clashWarnings, clearances, layout3d, views3d } from './layout3d';
import type { DriverWall } from './walls';
import { FACES, type Picked, Scene3D, faceOut } from './Scene3D';
import { DIMS, type Dim, dimOfFace, resizeProject, resizeWhy, sizeOf } from './resize';
import { Notes, useLocalize } from './ui';
import type { Project } from './system';
import { Field } from './BoxDesigner';
import { moveBrace, parseOffset, placeBrace, withBraceAt, withDriverAt, withPortAt } from './braceedit';
import { formatLength, fromMm, toMm } from './units';

/**
 * `focusBand`: open on that band's cabinet instead of the whole system. Without `build`, it is worked out from the project. With
 * `onChange`, braces (1.25) and front ports (1.26) can be picked and moved.
 */
export function Viewer3D({ project, build: given, focusBand, onChange }: { project: Project; build?: BuildView; focusBand?: number; onChange?: (p: Project) => void }) {
  const loc = useLocalize();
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
  const [picked, setPicked] = useState<Picked | null>(null);
  // resizing by a face (1.49): on, a click on a wall picks it instead of hiding it; the locked dimensions never move; the project before
  // the first drag, so it can be put back; why the last resize was refused
  const [resize, setResize] = useState(false);
  const [lock, setLock] = useState<readonly Dim[]>([]);
  const [before, setBefore] = useState<Project | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const faceCab = picked?.what === 'face' ? build.bands[picked.band]?.cabinets[0] : undefined;
  const face = picked?.what === 'face' ? FACES[picked.k]! : undefined;
  // the picked brace or port as the layout has it now (gone when bracing is turned off, the port removed or the view changed)
  const ref = useMemo(() => {
    if (picked?.what !== 'brace') return null;
    for (const x of [...layout.boxes, ...layout.prisms]) if (x.band === picked.band && x.brace?.k === picked.k) return x.brace;
    return null;
  }, [layout, picked]);
  // every port of each cabinet shown, once per band (1.47), and the picked one
  const portRefs = useMemo(() => {
    const by = new Map<number, Map<number, PortRef>>();
    for (const t of layout.tubes) {
      if (!t.port) continue;
      if (!by.has(t.band)) by.set(t.band, new Map());
      by.get(t.band)!.set(t.port.k, t.port);
    }
    return by;
  }, [layout]);
  const port = picked?.what === 'port' ? (portRefs.get(picked.band)?.get(picked.k) ?? null) : null;
  // the picked driver (1.46), and every driver of each cabinet shown, once per band (identical cabinets share their placement)
  const driverRefs = useMemo(() => {
    const by = new Map<number, Map<number, DriverRef>>();
    for (const d of layout.discs) {
      if (!d.driver) continue;
      if (!by.has(d.band)) by.set(d.band, new Map());
      by.get(d.band)!.set(d.driver.k, d.driver);
    }
    return by;
  }, [layout]);
  const driver = picked?.what === 'driver' ? (driverRefs.get(picked.band)?.get(picked.k) ?? null) : null;
  // what moving a part can break, shown under the view as you move it: moved ports too close, and driver clashes
  const moveWarnings = useMemo(() => {
    const bands = build.bands.map((b, k) => ({ b, k })).filter(({ k }) => view.band === undefined || view.band === k);
    const ports = bands.flatMap(({ b }) => b.cabinets.filter((c) => c.portShift).flatMap((c) => portGapWarnings(b.name, c, project.units)));
    // a driver placed by hand (1.46) that does not fit its wall, or that the design keeps where it is
    const placed = bands.flatMap(({ b }) => b.warnings.filter((w) => / does not fit the \w+ wall | stay where the design puts them | is a slot built against | deep behind the /.test(w)));
    // one line each: a driver hitting two walls gives the same line twice
    return [...new Set([...placed, ...ports, ...clashWarnings(clashes, layout, build.bands.map((b) => b.name), project.units)])];
  }, [build, view, clashes, layout, project.units]);
  const hasBraces = layout.boxes.some((b) => b.brace) || layout.prisms.some((q) => q.brace);
  const hasPorts = layout.tubes.some((t) => t.port);
  const u = project.units;
  const fmt = (m: number): string => formatLength(m * 1000, u);
  const putBraces = (band: number, at: number[] | undefined): void => onChange?.(withBraceAt(project, band, at));
  const putDriver = (band: number, k: number, wall: DriverWall | undefined, dxM: number, dyM: number): void =>
    onChange?.(withDriverAt(project, band, { k, n: driverRefs.get(band)?.size ?? k + 1, at: { ...(wall ? { wall } : {}), dxCm: Math.round(dxM * 1000) / 10, dyCm: Math.round(dyM * 1000) / 10 } }));
  const wallLabel = (w: DriverWall): string => WALLS.find((x) => x.id === w)?.label ?? w;
  // the wall is stored only for a port that may change wall (a horn's or a slot's stays on its own)
  const putPort = (band: number, r: PortRef, wall: DriverWall, dxM: number, dyM: number): void =>
    onChange?.(withPortAt(project, band, { k: r.k, n: portRefs.get(band)?.size ?? r.k + 1, ...(r.walls.length ? { wall } : {}), dxCm: Math.round(dxM * 1000) / 10, dyCm: Math.round(dyM * 1000) / 10 }));
  /** A length typed in the project's units, as m. */
  const lengthField = (id: string, label: string, valueM: number, minM: number, maxM: number, set: (m: number) => void) => (
    <Field
      id={id}
      range={{ label, unit: u, min: fromMm(minM * 1000, u), max: fromMm(maxM * 1000, u) }}
      value={Math.round(fromMm(valueM * 1000, u) * 100) / 100}
      onChange={(v) => set(toMm(v, u) / 1000)}
      parse={(t) => parseOffset(t, u)}
    />
  );
  /** Sets the picked face's dimension to `toM` inside, holding the air with the locks; or says why not. */
  const resizeTo = (band: number, dim: Dim, toM: number): void => {
    const c = build.bands[band]?.cabinets[0];
    if (!c || !onChange) return;
    const r = resizeProject(project, band, c, dim, toM, lock);
    if ('why' in r) return setRefused(r.why);
    setRefused(null);
    setBefore((b) => b ?? project);
    onChange(r.project);
  };
  const pickWall = (w: Wall, band: number): void => {
    if (!resize) return toggle(w);
    const k = FACES.indexOf(w);
    if (k >= 0) setPicked({ band, k, what: 'face' });
  };
  // a drag in the scene: a brace moves along the depth, a port across its baffle (y up in the scene is up the baffle, so down is -y)
  const onMove = (pk: Picked, d: { x: number; y: number; z: number }): void => {
    if (pk.what === 'face' && faceCab) {
      const f = FACES[pk.k]!;
      const dim = dimOfFace(f);
      resizeTo(pk.band, dim, sizeOf(faceCab).inside[dim] + faceOut(f, d));
    }
    if (pk.what === 'brace' && ref) putBraces(pk.band, moveBrace(ref, pk.k, d.z));
    if (pk.what === 'port' && port) {
      const du = d.x * port.eu[0] + d.y * port.eu[1] + d.z * port.eu[2];
      const dv = d.x * port.ev[0] + d.y * port.ev[1] + d.z * port.ev[2];
      putPort(pk.band, port, port.wall, port.dx + (port.slide === 'y' ? 0 : du), port.dy + (port.slide === 'x' ? 0 : dv));
    }
    // across and down its own wall, whichever way the wall faces
    if (pk.what === 'driver' && driver) putDriver(pk.band, pk.k, driver.wall, driver.dx + d.x * driver.eu[0] + d.y * driver.eu[1] + d.z * driver.eu[2], driver.dy + d.x * driver.ev[0] + d.y * driver.ev[1] + d.z * driver.ev[2]);
  };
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
        {onChange && (
          <button
            type="button"
            aria-pressed={resize}
            className={resize ? 'on' : ''}
            onClick={() => {
              setResize(!resize);
              setPicked(null);
              setRefused(null);
            }}
          >
            Resize box
          </button>
        )}
      </div>
      {onChange && resize && (
        <div className="brace-edit" role="group" aria-label="Resize box">
          <div className="actions" role="group" aria-label="Locked dimensions">
            <span>Lock</span>
            {DIMS.map((x) => (
              <button key={x.id} type="button" aria-pressed={lock.includes(x.id)} className={lock.includes(x.id) ? 'on' : ''} onClick={() => setLock(lock.includes(x.id) ? lock.filter((k) => k !== x.id) : [...lock, x.id])}>
                {x.label}
              </button>
            ))}
          </div>
          {faceCab && face && picked ? (
            resizeWhy(faceCab) ? (
              <p className="resize-readout">{resizeWhy(faceCab)}</p>
            ) : (
              <>
                {(() => {
                  const dim = dimOfFace(face);
                  const s = sizeOf(faceCab);
                  const walls = s.outside[dim] - s.inside[dim];
                  const label = DIMS.find((x) => x.id === dim)!.label;
                  return lengthField('face-size', `${label} outside (the ${wallLabel(face as DriverWall).toLowerCase()} face moves)`, s.outside[dim], walls + 0.02, 5, (m) => resizeTo(picked.band, dim, m - walls));
                })()}
                <p className="resize-readout">
                  {`Outside ${DIMS.map((x) => fmt(sizeOf(faceCab).outside[x.id])).join(' x ')} ${u}, ${(faceCab.geometry.netM3 * 1000).toFixed(1)} L of air. `}
                  Drag the arrow or type: the {lock.length ? 'unlocked' : 'other'} dimensions change to hold the air.
                </p>
              </>
            )
          ) : (
            <p className="resize-readout">Click a wall to move it in or out. The box keeps its air: the dimensions you have not locked change to make up for it.</p>
          )}
          {refused && <p className="resize-readout refused">{refused}</p>}
          <div className="actions">
            <button type="button" disabled={!before} onClick={() => {
              if (before) onChange(before);
              setBefore(null);
              setRefused(null);
            }}>
              Put back
            </button>
            <button type="button" onClick={() => {
              setResize(false);
              setPicked(null);
              setBefore(null);
              setRefused(null);
            }}>
              Done
            </button>
          </div>
        </div>
      )}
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
      {onChange && (driverRefs.size > 0 || portRefs.size > 0) && (
        <div className="actions" role="group" aria-label="Driver and port walls">
          {[...driverRefs].flatMap(([band, refs]) =>
            [...refs.values()]
              .sort((a, b) => a.k - b.k)
              .map((r) => (
                <label key={`${band}-${r.k}`} className="inline">
                  {`${driverRefs.size > 1 ? `${build.bands[band]?.name ?? ''} ` : ''}${r.passive ? 'Passive radiator' : 'Driver'} ${r.k + 1}`}{' '}
                  <select
                    value={r.wall}
                    disabled={r.walls.length === 0}
                    title={r.walls.length === 0 ? 'The design fixes this driver: see the warnings.' : 'The wall this driver is mounted on'}
                    onChange={(e) => putDriver(band, r.k, e.target.value as DriverWall, 0, 0)}
                  >
                    {(r.walls.length ? r.walls : [r.wall]).map((w) => (
                      <option key={w} value={w}>
                        {wallLabel(w)}
                      </option>
                    ))}
                  </select>
                </label>
              )),
          )}
          {[...portRefs].flatMap(([band, refs]) =>
            [...refs.values()]
              .sort((a, b) => a.k - b.k)
              .map((r) => (
                <label key={`p${band}-${r.k}`} className="inline">
                  {`${portRefs.size > 1 ? `${build.bands[band]?.name ?? ''} ` : ''}Port ${r.k + 1}`}{' '}
                  <select
                    value={r.wall}
                    disabled={r.walls.length === 0}
                    title={r.walls.length === 0 ? (r.slide ? 'A slot is built against its wall, so it stays on it.' : 'The design fixes this port: see the warnings.') : 'The wall this port is on'}
                    onChange={(e) => putPort(band, r, e.target.value as DriverWall, 0, 0)}
                  >
                    {(r.walls.length ? r.walls : [r.wall]).map((w) => (
                      <option key={w} value={w}>
                        {wallLabel(w)}
                      </option>
                    ))}
                  </select>
                </label>
              )),
          )}
        </div>
      )}
      {onChange && driver && picked && (
        <div className="brace-edit" role="group" aria-label="Picked driver">
          {driver.walls.length === 0 ? (
            <p className="hint keep">This driver stays where the design puts it; the warnings say why.</p>
          ) : (
            <>
              <label className="inline">
                {`${driver.passive ? 'Passive radiator' : 'Driver'} ${driver.k + 1} on the `}
                <select value={driver.wall} onChange={(e) => putDriver(picked.band, driver.k, e.target.value as DriverWall, 0, 0)}>
                  {driver.walls.map((w) => (
                    <option key={w} value={w}>
                      {wallLabel(w)}
                    </option>
                  ))}
                </select>
              </label>
              {lengthField('driver-dx', `Across, right of where the app puts it (as seen from outside the ${wallLabel(driver.wall).toLowerCase()})`, driver.dx, -5, 5, (m) => putDriver(picked.band, driver.k, driver.wall, m, driver.dy))}
              {lengthField('driver-dy', 'Down from where the app puts it', driver.dy, -5, 5, (m) => putDriver(picked.band, driver.k, driver.wall, driver.dx, m))}
              <p className="hint keep">Drag the arrows, or type. It stops a wall thickness in from the edge; warnings say when it overlaps another hole or hits something inside.</p>
            </>
          )}
          <div className="actions">
            <button type="button" onClick={() => onChange(withDriverAt(project, picked.band, undefined))}>
              Reset drivers
            </button>
            <button type="button" onClick={() => setPicked(null)}>
              Done
            </button>
          </div>
        </div>
      )}
      {onChange && port && picked && (
        <div className="brace-edit" role="group" aria-label="Picked port">
          {port.walls.length > 0 && (
            <label className="inline">
              {`Port ${port.k + 1} on the `}
              <select value={port.wall} onChange={(e) => putPort(picked.band, port, e.target.value as DriverWall, 0, 0)}>
                {port.walls.map((w) => (
                  <option key={w} value={w}>
                    {wallLabel(w)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {port.slide !== 'y' && lengthField('port-dx', `Port ${port.k + 1}: across, right of where the app puts it (as seen from outside the ${wallLabel(port.wall).toLowerCase()})`, port.dx, -5, 5, (m) => putPort(picked.band, port, port.wall, m, port.dy))}
          {port.slide !== 'x' && lengthField('port-dy', `Port ${port.k + 1}: down from where the app puts it`, port.dy, -5, 5, (m) => putPort(picked.band, port, port.wall, port.dx, m))}
          <p className="hint keep">
            {port.slide ? 'A slot along a wall slides along it only and stays on that wall. ' : ''}
            Drag the arrows, or type. It stops a wall thickness in from the edge; warnings say when it is closer than its own size to a wall or a driver, or longer than the box is deep behind its wall.
          </p>
          <div className="actions">
            <button type="button" onClick={() => onChange(withPortAt(project, picked.band, undefined))}>
              Reset ports
            </button>
            <button type="button" onClick={() => setPicked(null)}>
              Done
            </button>
          </div>
        </div>
      )}
      {onChange && ref && picked && (
        <div className="brace-edit" role="group" aria-label="Picked brace">
          {lengthField('brace-at', `Brace ${ref.k + 1} of ${ref.at.length}, behind the inside of the front`, ref.at[ref.k]! * ref.dI, 0, ref.dI, (m) => putBraces(picked.band, placeBrace(ref, ref.k, m)))}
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
        onPickWall={pickWall}
        picked={ref || port || driver || (face && faceCab) ? picked : null}
        {...(onChange ? { onPick: setPicked, onMove } : {})}
      />
      {onChange && moveWarnings.length > 0 && (
        <ul className="warnings keep">
          {moveWarnings.map((w) => (
            <li key={w}>{loc(w)}</li>
          ))}
        </ul>
      )}
      {onChange && (hasBraces || hasPorts || driverRefs.size > 0) && !ref && !port && !driver && (
        <p className="hint keep">Click a driver, brace or port to move it: drag its arrows or type the distance; pick a driver's wall from its list. Ports can be clicked through their opening; hide a wall to reach a brace, or turn on See through.</p>
      )}
      <Notes>
        <p>
        Drag to orbit, scroll or pinch to zoom. Click a wall to hide it, or use the Walls buttons; Show all puts them back. Pick one cabinet from View to see it on its own: identical cabinets are shown once, with how many the system has. Braces (window frames) are drawn whenever bracing is on; open a wall to see them. Dividers, a folded horn's septa and a straight horn's panels are always drawn, so a horn's mouth and a port's opening show the air path inside; a rectangular or slot port is drawn as the open duct the cut list cuts (a slot against a wall has three sides, the wall being the fourth). With Show speakers off the driver hole is amber and the port blue; with it on the drivers are drawn installed, to the outside diameter, cut-out and depth from the driver database (silver frame) or to an estimate from the cone (grey frame). A driver that hits a wall, brace, divider, port or another driver, and what it hits, are drawn red and listed in the warnings.
      </p>
      </Notes>
    </>
  );
}

/** The viewer in a design page's 3D panel (1.40: always in view, no fold): it follows every change made on the page. */
export function ViewerDock({ project, focusBand, onChange }: { project: Project; focusBand?: number; onChange?: (p: Project) => void }) {
  // the whole build and 3D layout are redone on every change: while a slider drags they catch up behind the plots instead of holding them (1.31)
  const shown = useDeferredValue(project);
  return (
    <section className="viewer-dock no-print">
      <Viewer3D key={focusBand ?? -1} project={shown} focusBand={focusBand} onChange={onChange} />
    </section>
  );
}
