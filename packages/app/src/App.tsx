// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The shell: owns the project, stores it in the browser, and shows either the system or one band's box.
import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { AudioWaveform, Box, Car, Database, DoorOpen, Headphones, FolderOpen, Gauge, Hammer, House, Info, LayoutGrid, Library, type LucideIcon, Receipt, Save, ClipboardList, Tags, Wand } from 'lucide-react';
import { BoxDesigner } from './BoxDesigner';
import { APP_DESCRIPTOR, APP_NAME, APP_SUMMARY, APP_TAGLINE, APP_VERSION, LICENCE, SOURCE_URL } from './about';
import markUrl from './assets/ssd-mark-dark.png';
import wordmarkUrl from './assets/ssd-wordmark-dark.png';
import wordmarkLgUrl from './assets/ssd-wordmark-dark-lg.png';
import { BriefPanel } from './BriefPanel';
import { openText, saveText, savedMessage } from './desktop';
import { FILE_EXTENSION, parseProjectFile, serializeProject, suggestedName } from './projectfile';
import { BuildView } from './BuildView';
import { CarView } from './CarView';
import { CrossoverView } from './CrossoverView';
import { SpeakerView } from './SpeakerView';
import { SystemView } from './SystemView';
import { ProbeView } from './probe/ProbeView';
import { DriversView } from './drivers/DriversView';
import { InvoiceView, PriceListView, appLogo } from './InvoiceView';
import { type Catalog, hasStoredCatalog, loadCatalog, saveCatalog } from './pricing';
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
import { RoomView } from './RoomView';
import { type AsBuiltFile } from './AsBuiltPanel';
import { ListenView } from './ListenView';
import { DEFAULT_ROOM, type RoomState } from './roomplan';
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
  /** The Room page's room, kept while the app is open. */
  const [room, setRoom] = useState<RoomState>(DEFAULT_ROOM);
  /** The measured impedance loaded on the box page's As built tab, per band, for as long as the app is open. */
  const [asBuiltFiles, setAsBuiltFiles] = useState<Record<number, AsBuiltFile>>({});
  const [page, setPage] = useState<'drivers' | 'probe' | 'prices' | 'invoice' | 'library' | 'room' | 'listen' | 'boxwiz' | 'xowiz' | 'syswiz' | 'about' | null>(null);
  /** The price list, shared by every project (1.21). */
  const [catalog, setCatalog] = useState<Catalog>(() => loadCatalog());
  const changeCatalog = (next: Catalog): void => {
    setCatalog(next);
    if (!saveCatalog(next)) setFileMsg('The price list could not be remembered: browser storage is unavailable or full. Export it as a file instead.');
  };
  // Before any price list is saved, the app's own logo is the default (1.43). Saving it once means Remove logo stays removed.
  useEffect(() => {
    if (hasStoredCatalog()) return;
    void appLogo().then((logo) => {
      if (!logo || hasStoredCatalog()) return;
      setCatalog((c) => {
        const next = c.logo ? c : { ...c, logo };
        saveCatalog(next);
        return next;
      });
    });
  }, []);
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
    void saveText(suggestedName(project), serializeProject(project), 'application/json').then((r) => setFileMsg(savedMessage(r)));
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
  const design = page === null;
  /** Open a design page: leaves any tool or wizard page. */
  /** The Brief or the save/load bar, folded down from the top bar (1.40). */
  const [drop, setDrop] = useState<'brief' | 'saved' | null>(null);
  const go = (patch: Partial<Project>): void => {
    setPage(null);
    set(patch);
  };
  const views = (k: Project['kind']): { label: string; on: boolean; patch: Partial<Project> }[] =>
    project.kind !== k || k === 'crossover'
      ? []
      : [
          { label: k === 'speaker' ? 'Speaker' : k === 'car' ? 'Subwoofer' : 'System', on: design && !box && !build, patch: { view: 'system' } },
          ...(k === 'system'
            ? project.bands.slice(0, project.nBands).map((_, i) => ({ label: project.nBands === 1 ? 'Box' : `${bandName(project.nBands, i)} box`, on: design && box && project.selected === i, patch: { view: 'box' as const, selected: i } }))
            : []),
          { label: 'Build', on: design && build, patch: { view: 'build' } },
        ];
  const kinds = [
    { kind: 'system' as const, label: 'PA system', icon: LayoutGrid },
    { kind: 'speaker' as const, label: 'Home speaker', icon: House },
    { kind: 'car' as const, label: 'Car subwoofer', icon: Car },
    { kind: 'crossover' as const, label: 'Crossover', icon: AudioWaveform },
  ];
  const tools = [
    { id: 'syswiz' as const, label: 'System wizard', icon: Wand, group: 'Wizards' },
    { id: 'boxwiz' as const, label: 'Box wizard', icon: Box },
    { id: 'xowiz' as const, label: 'Crossover wizard', icon: AudioWaveform },
    { id: 'library' as const, label: 'Library', icon: Library, group: 'Tools' },
    { id: 'room' as const, label: 'Room', icon: DoorOpen },
    { id: 'listen' as const, label: 'Listen', icon: Headphones },
    { id: 'drivers' as const, label: 'Drivers', icon: Database },
    { id: 'probe' as const, label: 'Driver Probe', icon: Gauge },
    { id: 'prices' as const, label: 'Price list', icon: Tags },
    { id: 'invoice' as const, label: 'Estimate / Invoice', icon: Receipt },
  ];
  const kindLabel = kinds.find((k) => k.kind === project.kind)!.label;
  const crumb = page ? (page === 'about' ? 'About' : tools.find((t) => t.id === page)!.label) : xover ? kindLabel : (views(project.kind).find((v) => v.on)?.label ?? kindLabel);

  return (
    <UnitsContext.Provider value={unitSys}>
    <div className="app shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-word" src={wordmarkUrl} alt={APP_NAME} />
          <img className="brand-mark" src={markUrl} alt={APP_NAME} />
        </div>
        <nav aria-label="Pages">
          <div className="navgroup">Design</div>
          {kinds.map((k) => (
            <Fragment key={k.kind}>
              <NavItem icon={k.icon} label={k.label} on={design && project.kind === k.kind && (k.kind === 'crossover' || views(k.kind).length === 0)} onClick={() => go(project.kind === k.kind ? {} : { kind: k.kind, view: 'system' })} />
              {views(k.kind).map((v) => <NavItem key={v.label} sub icon={v.label === 'Build' ? Hammer : undefined} label={v.label} on={v.on} onClick={() => go(v.patch)} />)}
            </Fragment>
          ))}
          {tools.map((t) => (
            <Fragment key={t.id}>
              {t.group && <div className="navgroup">{t.group}</div>}
              <NavItem icon={t.icon} label={t.label} on={page === t.id} onClick={() => setPage(t.id)} />
            </Fragment>
          ))}
        </nav>
        <div className="navfoot">
          <NavItem icon={Info} label="About" on={page === 'about'} onClick={() => setPage('about')} extra={<span className="version">{APP_VERSION}</span>} />
        </div>
      </aside>

      <header className="topbar">
        <span className="crumb">
          {crumb}
          {design && !xover && crumb !== kindLabel && <small>{kindLabel}</small>}
        </span>
        {fileMsg && (
          <span className="hint" role="status" title={fileMsg}>
            {fileMsg}
          </span>
        )}
        {design && !build && (
          <div className="actions">
            <button type="button" aria-expanded={drop === 'brief'} className={drop === 'brief' ? 'on' : ''} onClick={() => setDrop(drop === 'brief' ? null : 'brief')}>
              <ClipboardList size={14} aria-hidden /> Brief
            </button>
            <button type="button" aria-expanded={drop === 'saved'} className={drop === 'saved' ? 'on' : ''} onClick={() => setDrop(drop === 'saved' ? null : 'saved')}>
              <Library size={14} aria-hidden /> Save or load
            </button>
          </div>
        )}
        <span className="spacer" />
        <div className="segmented" role="radiogroup" aria-label="Units">
          {UNIT_SYSTEMS.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={unitSys === s.id} className={unitSys === s.id ? 'on' : ''} onClick={() => pickUnits(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" onClick={saveProject}>
            <Save size={14} aria-hidden /> Save project
          </button>
          <button type="button" onClick={openProject}>
            <FolderOpen size={14} aria-hidden /> Open project
          </button>
        </div>
        {design && !build && (
          <>
            {/* kept mounted while folded, so a running brief is not cut off (1.40) */}
            <div className="drop" hidden={drop !== 'brief'}>
              <BriefPanel key={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} mode={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} library={library} xo={project.xo} onLoadSystem={loadSystem} onLoadBox={loadBox} onLoadSpeaker={loadSpeaker} onLoadCar={loadCar} onLoadXo={(xo) => { setUndo(project); setProject(sanitizeProject({ ...project, xo })); }} canUndo={undo !== null} onUndo={() => { if (undo) { setProject(undo); setUndo(null); } }} />
            </div>
            <div className="drop" hidden={drop !== 'saved'}>
              <SavedBar key={`saved-${xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'}`} type={xover ? 'crossover' : speaker ? 'speaker' : car ? 'car' : box ? 'box' : 'system'} items={saved} onItems={changeSaved} project={project} onLoad={loadSaved} />
            </div>
          </>
        )}
      </header>

      <div className="content">
      {page === 'about' ? (
        <section className="about-page">
          <div className="about-head">
            <img src={wordmarkLgUrl} alt={APP_NAME} />
            <div className="about-desc">{APP_DESCRIPTOR}</div>
            <div className="about-ver">
              Version {APP_VERSION} · Windows · by Spinsycle
            </div>
          </div>
          <p className="about-lead">{APP_TAGLINE}</p>
          <p>{APP_SUMMARY}</p>
          <h2>Licence</h2>
          <p>
            Free software under the {LICENCE}: you may use, change and share it under that licence. Source: <span className="mono">{SOURCE_URL}</span>
          </p>
          <h2>What the numbers are</h2>
          <p>Box losses default to the Cookbook's QL 7. Levels and limits are small-signal calculations, not measurements: check anything you build against real drivers and a real amplifier.</p>
          <p>Generic parts only: the driver classes are invented values, not products, and no brand, driver-model or named sound-system claims are made. Project files end in <span className="mono">{FILE_EXTENSION}</span>.</p>
        </section>
      ) : page === 'syswiz' ? (
        <SystemWizard project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'xowiz' ? (
        <BoxWizard key="xowiz" title="Crossover wizard" kinds={['crossover']} project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'boxwiz' ? (
        <BoxWizard key="boxwiz" project={project} db={db} items={saved} onItems={changeSaved} onLoad={loadSaved} onClose={() => setPage(null)} />
      ) : page === 'listen' ? (
        <ListenView project={project} items={saved} room={room} onClose={() => setPage(null)} />
      ) : page === 'room' ? (
        <RoomView room={room} onRoom={setRoom} project={project} items={saved} onClose={() => setPage(null)} />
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

      {xover ? (
        <CrossoverView project={project} onChange={setProject} onApply={(p) => { setUndo(project); setProject(p); }} canUndo={undo !== null} onUndo={() => { if (undo) { setProject(undo); setUndo(null); } }} />
      ) : build ? (
        <BuildView project={project} onChange={setProject} />
      ) : box ? (
        <BoxDesigner asBuiltFile={asBuiltFiles[project.selected] ?? null} onAsBuiltFile={(f) => setAsBuiltFiles((m) => { const n = { ...m }; if (f) n[project.selected] = f; else delete n[project.selected]; return n; })} db={db} kinds={bandKinds(project.nBands, project.selected)} wallM={project.shop.thicknessMm / 1000} portPowerW={bandDriverPowerW(project.bands[project.selected]!)} design={project.bands[project.selected]!.design} count={project.bands[project.selected]!.count} perBox={project.bands[project.selected]!.perBox} onPerBox={(perBox) => set({ bands: project.bands.map((b, k) => (k === project.selected ? { ...b, perBox } : b)) })} onChange={(design) => set({ bands: project.bands.map((b, k) => (k === project.selected ? { ...b, design } : b)) })} viewer={<ViewerDock project={project} focusBand={project.selected} onChange={setProject} />} cabinet={<BandBuildControls project={project} k={project.selected} onChange={setProject} />} />
      ) : speaker ? (
        <SpeakerView db={db} project={project} onChange={setProject} />
      ) : car ? (
        <CarView db={db} project={project} onChange={setProject} />
      ) : (
        <SystemView project={project} onChange={setProject} />
      )}
        </>
      )}
      </div>
    </div>
    </UnitsContext.Provider>
  );
}

function NavItem(p: { icon?: LucideIcon; label: string; on: boolean; sub?: boolean; extra?: ReactNode; onClick: () => void }) {
  const Icon = p.icon;
  return (
    <button type="button" className={`navitem${p.sub ? ' sub' : ''}${p.on ? ' on' : ''}`} aria-current={p.on ? 'page' : undefined} title={p.label} onClick={p.onClick}>
      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden />}
      <span>{p.label}</span>
      {p.extra}
    </button>
  );
}
