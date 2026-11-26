// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The shell: owns the project, stores it in the browser, and shows either the system or one band's box.
import { useEffect, useState } from 'react';
import { BoxDesigner } from './BoxDesigner';
import { APP_NAME, APP_VERSION, LICENCE, SOURCE_URL } from './about';
import { BriefPanel } from './BriefPanel';
import { openText, saveText } from './desktop';
import { FILE_EXTENSION, parseProjectFile, serializeProject, suggestedName } from './projectfile';
import { BuildView } from './BuildView';
import { CarView } from './CarView';
import { CrossoverView } from './CrossoverView';
import { SpeakerView } from './SpeakerView';
import { SystemView } from './SystemView';
import { ProbeView } from './probe/ProbeView';
import { DriversView } from './drivers/DriversView';
import { InvoiceView, PriceListView } from './InvoiceView';
import { type Catalog, loadCatalog, saveCatalog } from './pricing';
import { type DriverDb, loadDb, saveDb } from './drivers/library';
import { snapshotOf } from './drivers/entry';
import { type LibDriver, MAX_LIBRARY } from './brief';
import { applyDriver, bandKinds, targetsFor } from './drivers/pick';
import { type Design, sanitize } from './model';
import { migrateDesignV1, migrateProjectV1 } from './migrate';
import type { Loudspeaker } from './loudspeaker';
import type { CarSub } from './carsub';
import { DEFAULT_PROJECT, type Project, bandDriverPowerW, bandName, sanitizeProject } from './system';
import { ViewerDock } from './Viewer3D';
import { UnitsContext } from './ui';
import { UNIT_SYSTEMS, type UnitSystem, lengthUnitOf, loadUnitSystem, saveUnitSystem, swapShopDefaults } from './units';
import { BandBuildControls } from './BandBuild';
import { LibraryView, SavedBar } from './LibraryView';
import { BoxWizard, SystemWizard } from './Wizard';
import { type SavedItem, loadLibrary, saveLibrary } from './saved';

const PROJECT_KEY = 'soundsystemdesigner.project.v2';
/** Version 1 stored the Custom driver as class 8; it is read once and migrated, never overwritten. */
const PROJECT_KEY_V1 = 'soundsystemdesigner.project.v1';
/** The single box design the app stored before it had systems; it becomes band 1 once. */
const OLD_DESIGN_KEY = 'soundsystemdesigner.design.v1';

function load(): Project {
  try {
    const stored = localStorage.getItem(PROJECT_KEY);
    if (stored) return sanitizeProject(JSON.parse(stored));
    const v1 = localStorage.getItem(PROJECT_KEY_V1);
    if (v1) return sanitizeProject(migrateProjectV1(JSON.parse(v1)));
    const old = localStorage.getItem(OLD_DESIGN_KEY);
    if (old) return sanitizeProject({ ...DEFAULT_PROJECT, bands: [{ design: sanitize(migrateDesignV1(JSON.parse(old))) }], view: 'box' });
  } catch {
    // unreadable or unavailable storage: start fresh
  }
  return DEFAULT_PROJECT;
}

export function App() {
  const [project, setProject] = useState<Project>(load);
  /** Metric or imperial for the whole app (1.34); the project's length unit (Build page, exports) follows it. */
  const [unitSys, setUnitSys] = useState<UnitSystem>(() => loadUnitSystem(project.units));
  const pickUnits = (s: UnitSystem): void => {
    setUnitSys(s);
    saveUnitSystem(s);
  };
  // a project opened, loaded from a template or migrated keeps the app's units, never its own
  useEffect(() => {
    const u = lengthUnitOf(unitSys);
    if (project.units !== u) setProject((p) => sanitizeProject({ ...p, units: u, shop: swapShopDefaults(p.shop, u) }));
  }, [unitSys, project.units]);
  /** The project before the last brief variant was loaded. */
  const [undo, setUndo] = useState<Project | null>(null);
  /** The last thing Save or Open project did, in plain words. */
  const [fileMsg, setFileMsg] = useState('');
  /** A page that replaces the design while it is open: Drivers, Driver Probe, the price list or the invoice. */
  const [page, setPage] = useState<'drivers' | 'probe' | 'prices' | 'invoice' | 'library' | 'boxwiz' | 'xowiz' | 'syswiz' | null>(null);
  const toggle = (which: NonNullable<typeof page>): void => setPage((now) => (now === which ? null : which));
  /** The price list, shared by every project (1.21). */
  const [catalog, setCatalog] = useState<Catalog>(() => loadCatalog());
  const changeCatalog = (next: Catalog): void => {
    setCatalog(next);
    if (!saveCatalog(next)) setFileMsg('The price list could not be remembered: browser storage is unavailable or full. Export it as a file instead.');
  };
  /** The driver database, shared by the Drivers page and the Probe page. */
  const [db, setDb] = useState<DriverDb>(() => loadDb());
  const changeDb = (next: DriverDb): void => {
    setDb(next);
    if (!saveDb(next)) setFileMsg('The drivers could not be remembered: browser storage is unavailable or full. Export the library as a file instead.');
  };

  /** Saved boxes, speakers, car subs, systems and crossovers (1.35), shared by every project. */
  const [saved, setSaved] = useState<SavedItem[]>(() => loadLibrary());
  const changeSaved = (next: SavedItem[]): void => {
    setSaved(next);
    if (!saveLibrary(next)) setFileMsg('The library could not be remembered: browser storage is unavailable or full. Export it as a file instead.');
  };
  const loadSaved = (next: Project, message: string): void => {
    setUndo(project);
    setProject(next);
    setFileMsg(message);
    setPage(null);
  };

  /** The user's own database drivers the Brief may name (1.22): favourites first, then by name, at most MAX_LIBRARY. */
  const library: LibDriver[] = db.user
    .slice()
    .sort((a, b) => Number(b.favourite) - Number(a.favourite) || a.name.localeCompare(b.name))
    .flatMap((e) => {
      const snap = snapshotOf(e);
      return snap ? [{ name: e.name, kind: e.kind, snap }] : [];
    })
    .slice(0, MAX_LIBRARY);

  useEffect(() => {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
    } catch {
      // storage unavailable (private window): the project simply is not remembered
    }
  }, [project]);

  const set = (patch: Partial<Project>): void => setProject((p) => sanitizeProject({ ...p, ...patch }));
  const loadSystem = (p: Project): void => {
    setUndo(project);
    setProject(sanitizeProject({ ...p, name: project.name, shop: project.shop, units: project.units, invoice: project.invoice }));
  };
  const loadBox = (design: Design): void => {
    setUndo(project);
    setProject(sanitizeProject({ ...project, bands: project.bands.map((b, k) => (k === project.selected ? { ...b, design } : b)) }));
  };
  const loadSpeaker = (speaker: Loudspeaker): void => {
    setUndo(project);
    setProject(sanitizeProject({ ...project, speaker, view: 'system' }));
  };
  const loadCar = (car: CarSub): void => {
    setUndo(project);
    setProject(sanitizeProject({ ...project, car, view: 'system' }));
  };
  const saveProject = (): void => {
    void saveText(suggestedName(project), serializeProject(project), 'application/json').then((r) => setFileMsg(r.ok ? `Saved ${r.where}` : r.cancelled ? '' : r.error));
  };
  const openProject = (): void => {
    void openText(['json']).then((r) => {
      if (!r.ok) return setFileMsg(r.cancelled ? '' : r.error);
      const o = parseProjectFile(r.text);
      if (!o.ok || !o.project) return setFileMsg(o.error);
      setUndo(project);
      setProject(o.project);
      setFileMsg(`Opened ${r.name}. "Undo last load" brings back what you had.`);
    });
  };
  const speaker = project.kind === 'speaker';
  const car = project.kind === 'car';
  const xover = project.kind === 'crossover';
  const box = !speaker && !car && !xover && project.view === 'box';
  const build = !xover && project.view === 'build';

  return (
    <UnitsContext.Provider value={unitSys}>
    <div className="app">
      <header>
        <h1>Sound System Designer</h1>
        <div className="segmented" role="radiogroup" aria-label="What to design">
          <button type="button" role="radio" aria-checked={!speaker && !car && !xover} className={speaker || car || xover ? '' : 'on'} onClick={() => set({ kind: 'system', view: 'system' })}>
            PA system
          </button>
          <button type="button" role="radio" aria-checked={speaker} className={speaker ? 'on' : ''} onClick={() => set({ kind: 'speaker', view: 'system' })}>
            Home speaker
          </button>
          <button type="button" role="radio" aria-checked={car} className={car ? 'on' : ''} onClick={() => set({ kind: 'car', view: 'system' })}>
            Car subwoofer
          </button>
          <button type="button" role="radio" aria-checked={xover} className={xover ? 'on' : ''} onClick={() => set({ kind: 'crossover', view: 'system' })}>
            Crossover
          </button>
        </div>
        {!xover && (
        <nav aria-label="View">
          <button type="button" className={box || build ? '' : 'on'} aria-current={box || build ? undefined : 'page'} onClick={() => set({ view: 'system' })}>
            {speaker ? 'Speaker' : car ? 'Subwoofer' : 'System'}
          </button>
          {!speaker && !car && project.bands.slice(0, project.nBands).map((_, k) => (
            <button key={k} type="button" className={box && project.selected === k ? 'on' : ''} aria-current={box && project.selected === k ? 'page' : undefined} onClick={() => set({ view: 'box', selected: k })}>
              {project.nBands === 1 ? 'Box' : `${bandName(project.nBands, k)} box`}
            </button>
          ))}
          <button type="button" className={build ? 'on' : ''} aria-current={build ? 'page' : undefined} onClick={() => set({ view: 'build' })}>
            Build
          </button>
        </nav>
        )}
        <div className="segmented" role="radiogroup" aria-label="Units">
          {UNIT_SYSTEMS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={unitSys === s.id} className={unitSys === s.id ? 'on' : ''} onClick={() => pickUnits(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" onClick={saveProject}>
            Save project
          </button>
          <button type="button" onClick={openProject}>
            Open project
          </button>
          <button type="button" aria-pressed={page === 'syswiz'} onClick={() => toggle('syswiz')}>
            System wizard
          </button>
          <button type="button" aria-pressed={page === 'boxwiz'} onClick={() => toggle('boxwiz')}>
            Box wizard
          </button>
          <button type="button" aria-pressed={page === 'xowiz'} onClick={() => toggle('xowiz')}>
            Crossover wizard
          </button>
          <button type="button" aria-pressed={page === 'library'} onClick={() => toggle('library')}>
            Library
          </button>
          <button type="button" aria-pressed={page === 'drivers'} onClick={() => toggle('drivers')}>
            Drivers
          </button>
          <button type="button" aria-pressed={page === 'probe'} onClick={() => toggle('probe')}>
            Driver Probe
          </button>
          <button type="button" aria-pressed={page === 'prices'} onClick={() => toggle('prices')}>
            Price list
          </button>
          <button type="button" aria-pressed={page === 'invoice'} onClick={() => toggle('invoice')}>
            Estimate / Invoice
          </button>
          {fileMsg && (
            <span className="hint" role="status">
              {fileMsg}
            </span>
          )}
        </div>
      </header>

      {page === 'syswiz' ? (
        <SystemWizard project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'xowiz' ? (
        <BoxWizard key="xowiz" title="Crossover wizard" kinds={['crossover']} project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'boxwiz' ? (
        <BoxWizard key="boxwiz" project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'library' ? (
        <LibraryView items={saved} onItems={changeSaved} project={project} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'prices' ? (
        <PriceListView catalog={catalog} onCatalog={changeCatalog} project={project} onClose={() => setPage(null)} />
      ) : page === 'invoice' ? (
        <InvoiceView project={project} onChange={setProject} catalog={catalog} onClose={() => setPage(null)} onPrices={() => setPage('prices')} />
      ) : page === 'drivers' ? (
        <DriversView
          db={db}
          onDb={changeDb}
          onClose={() => setPage(null)}
          targets={targetsFor(project).targets}
          firstTarget={targetsFor(project).first}
          onUse={(snap, targetId) => {
            const next = applyDriver(project, targetId, snap);
            if (!next) return setFileMsg('That driver could not be used there.');
            setProject(next);
            setFileMsg(`${snap.name} is now the driver for: ${targetsFor(project).targets.find((t) => t.id === targetId)?.label ?? 'the design'}.`);
            setPage(null);
          }}
        />
      ) : page === 'probe' ? (
        <ProbeView onClose={() => setPage(null)} db={db} onDb={changeDb} onOpenDrivers={() => setPage('drivers')} />
      ) : (
        <>
      {!build && <SavedBar key={`saved-${xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'}`} type={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} items={saved} onItems={changeSaved} project={project} onLoad={loadSaved} />}
      {!build && <BriefPanel key={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} mode={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} library={library} xo={project.xo} onLoadSystem={loadSystem} onLoadBox={loadBox} onLoadSpeaker={loadSpeaker} onLoadCar={loadCar} onLoadXo={(xo) => { setUndo(project); setProject(sanitizeProject({ ...project, xo })); }} canUndo={undo !== null} onUndo={() => { if (undo) { setProject(undo); setUndo(null); } }} />}

      {xover ? (
        <CrossoverView project={project} onChange={setProject} onApply={(p) => { setUndo(project); setProject(p); }} canUndo={undo !== null} onUndo={() => { if (undo) { setProject(undo); setUndo(null); } }} />
      ) : build ? (
        <BuildView project={project} onChange={setProject} />
      ) : box ? (
        <BoxDesigner db={db} kinds={bandKinds(project.nBands, project.selected)} wallM={project.shop.thicknessMm / 1000} portPowerW={bandDriverPowerW(project.bands[project.selected]!)} design={project.bands[project.selected]!.design} count={project.bands[project.selected]!.count} perBox={project.bands[project.selected]!.perBox} onPerBox={(perBox) => set({ bands: project.bands.map((b, k) => (k === project.selected ? { ...b, perBox } : b)) })} onChange={(design) => set({ bands: project.bands.map((b, k) => (k === project.selected ? { ...b, design } : b)) })} viewer={<ViewerDock project={project} focusBand={project.selected} onChange={setProject} />} cabinet={<BandBuildControls project={project} k={project.selected} onChange={setProject} />} />
      ) : speaker ? (
        <SpeakerView db={db} project={project} onChange={setProject} />
      ) : car ? (
        <CarView db={db} project={project} onChange={setProject} />
      ) : (
        <SystemView project={project} onChange={setProject} />
      )}
        </>
      )}
      <footer className="about">
        <details>
          <summary>
            About {APP_NAME} {APP_VERSION}
          </summary>
          <p>
            Version {APP_VERSION}. Free software under the {LICENCE}: you may use, change and share it under that licence, and the source is at {SOURCE_URL}.
          </p>
          <p>Boxes, horns and whole systems. Box losses default to the Cookbook's QL 7; generic driver classes are invented values, not products.</p>
          <p>Generic parts only: the driver classes are invented values, not products, and no brand, driver-model or named sound-system claims are made. Levels and limits are small-signal calculations, not measurements: check anything you build against real drivers and a real amplifier. Project files end in {FILE_EXTENSION}.</p>
        </details>
      </footer>
    </div>
    </UnitsContext.Provider>
  );
}
