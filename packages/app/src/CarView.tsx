// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The car page: one or more subwoofers in one enclosure (box or wedge), the amplifier and its wiring, the cabin, the vehicle space,
// and the in-car response with the limits.
import * as P from '@soundsystemdesigner/physics';
import { useMemo, useState } from 'react';
import { PAGE_TABS, shows } from './boxwizard';
import { DriverPicker } from './drivers/DriverPicker';
import { CAR_SUB_KINDS } from './drivers/pick';
import { type DriverDb, emptyDb } from './drivers/library';
import { Field, FillControl, ModelControl } from './BoxDesigner';
import { BoardControls, DoubleBaffleControls, ExtraBraceControls, IsoControls, LayoutControls, PortControls } from './LayoutControls';
import { BRACES, BUILD_RANGES } from './build';
import { computeBuild } from './buildlist';
import {
  AMP_EFFICIENCY,
  CABLE_AWGS,
  CAR_AMP_LOADS,
  CAR_AMP_MIN_LOADS,
  CAR_COUNT_RANGE,
  CAR_RANGES,
  MAX_DROP_FRAC,
  MUSIC_DUTIES,
  type CarSub,
  SPACES,
  SPACE_RANGES,
  computeCarElectric,
  carBandpassDefaults,
  carPortedDefaults,
  computeCarSub,
  computeCarSystem,
  levelFront,
  sanitizeCar,
  spaceOf,
} from './carsub';
import { CAR_TEMPLATES, applyCarTemplate } from './cartemplates';
import { Chart } from './Chart';
import { ShapeControls } from './ShapeControls';
import {
  FRONT_COAX_CLASSES,
  FRONT_COMPONENT_CLASSES,
  FRONT_RANGES,
  FRONT_TWEETER_CLASSES,
  type CarFront,
  type FrontMount,
  MOUNT_DEFAULTS,
  applyFront,
  frontPatchFrom,
  tweeterDesign,
  wooferDesign,
} from './carfront';
import type { DriverKind } from './drivers/entry';
import { BOX_KINDS, BOX_RANGES, BP6_RANGES, BP8_LAYOUTS, BP8_RANGES, CUSTOM_CLASS, CUSTOM_RANGES, type Design, EXTRA_RANGES, PR_RANGES, type PassiveDesign, passiveDefaults } from './model';
import { type Project, sanitizeProject } from './system';
import { ViewerDock } from './Viewer3D';
import { Choice, DesignPage, Section, Notes, type StripItem, useLocalize, useTab, usePrinting } from './ui';
import { fmt } from './units';

const CAUSES = { amp: 'the amp', heat: 'driver power', excursion: 'cone excursion' } as const;
const divisors = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1).filter((s) => n % s === 0);
/** First class that is a car sub: the picker lists these before the others. */
/** The box types a car sub can be (a horn, a transmission line and a TQWT are too big for a car). */
/** Which database drivers the front pickers offer: a component woofer, a coaxial, a tweeter. */
const WOOFER_KINDS: DriverKind[] = ['woofer', 'midrange', 'fullrange'];
const COAX_KINDS: DriverKind[] = ['coaxial'];
const TWEETER_KINDS: DriverKind[] = ['tweeter'];
const CAR_BOXES = ['sealed', 'ported', 'passive', 'bandpass', 'bandpass6', 'bandpass8'] as const;

const FIRST_CAR_CLASS = P.ALL_DRIVER_CLASSES.findIndex((d) => d.name.includes('car sub'));
const CAR_CLASS_GROUPS = [
  { label: 'Car subs', classes: P.ALL_DRIVER_CLASSES.map((_, i) => i).filter((i) => i >= FIRST_CAR_CLASS && i < P.FIRST_SMALL_CLASS) },
  { label: 'Other classes', classes: P.ALL_DRIVER_CLASSES.map((_, i) => i).filter((i) => i < FIRST_CAR_CLASS || i >= P.FIRST_SMALL_CLASS) },
];

export function CarView({ project, onChange, db = emptyDb(), wiz }: { project: Project; onChange: (p: Project) => void; db?: DriverDb; wiz?: string }) {
  const loc = useLocalize();
  const [tab, setTab] = useTab('car', PAGE_TABS.car);
  const printing = usePrinting();
  const vis = (part: string): boolean => shows('car', wiz ?? (printing ? undefined : `@${tab}`), part);
  const [hover, setHover] = useState<number | null>(null);
  const [template, setTemplate] = useState(0);
  const c = project.car;
  const d = c.design;
  const v = useMemo(() => computeCarSub(c), [c]);
  const el = useMemo(() => computeCarElectric(c, v.limits), [c, v]);
  const sys = useMemo(() => computeCarSystem(c), [c]);
  const fr = c.front;
  const setFront = (patch: Partial<CarFront>): void => setCar({ ...c, front: applyFront(fr, patch) });
  const build = useMemo(() => computeBuild(project).bands[0]!, [project]);

  const setCar = (next: CarSub): void => onChange(sanitizeProject({ ...project, car: sanitizeCar(next) }));
  const set = (patch: Partial<CarSub>): void => setCar({ ...c, ...patch });
  const setDesign = (patch: Partial<Design>): void => set({ design: { ...d, ...patch } });
  const isBandpass = d.type === 'bandpass' || d.type === 'bandpass6' || d.type === 'bandpass8';
  const tuneLabel = d.type === 'passive' ? 'Box tuning fB' : d.type === 'bandpass6' ? 'Front tuning' : d.type === 'bandpass8' ? 'Outer front tuning (port 2)' : BOX_RANGES.tuneHz.label;
  const setBuildOpts = (patch: Partial<CarSub['build']>): void => set({ build: { ...c.build, ...patch } });
  const driverName = d.libDriver?.name ?? P.ALL_DRIVER_CLASSES[d.driverClass]?.name ?? 'Custom';
  const dual = c.coils === 2;
  const isCustom = d.driverClass === CUSTOM_CLASS && !d.libDriver;
  const t = project.shop.thicknessMm / 10; // cm

  /** Proportions of the inside of the space, so the box fills it as far as the air allows. */
  const fitToSpace = (): void => {
    const s = c.space;
    if (s.id === 'none') return;
    const w = Math.max(s.wCm - 2 * t, 1);
    const h = Math.max(s.hCm - 2 * t, 1);
    const dep = Math.max(s.dCm - 2 * t, 1);
    const m = Math.max(w, h, dep);
    setBuildOpts({ rw: w / m, rh: h / m, rd: dep / m });
  };

  const peak = Math.max(...v.levelDb, ...v.freeDb);
  const yMax = Math.ceil((peak + 3) / 10) * 10;
  const sysMax = Math.ceil((Math.max(...sys.totalDb) + 3) / 10) * 10;
  const lowLoad = v.limits.minLoadOhm < v.limits.amplifierMinLoadOhm;
  const fit = build.fit;

  const warnCount = new Set([...v.warnings, ...el.warnings, ...sys.warnings, ...build.warnings]).size;
  const strip: StripItem[] = [
    { label: 'Average level', value: `${fmt(v.averageDb)} dB SPL`, title: 'Average level, 25 to 120 Hz, at 2.83 V, 1 m, with the cabin gain' },
    { label: 'Load on the amp', value: `${fmt(v.limits.minLoadOhm)} Ω`, state: lowLoad ? 'fault' : 'pass' },
    { label: 'Fuse at the battery', value: `${el.fuseA} A` },
    { label: 'Alternator', value: `${el.alternatorMarginA < 0 ? '' : '+'}${fmt(el.alternatorMarginA)} A`, state: el.alternatorMarginA < 0 ? 'fault' : 'pass', title: 'Alternator margin left over with the amp playing music' },
    ...(wiz ? [] : [{ label: 'Warnings', value: warnCount ? `${warnCount} to check` : 'none', state: warnCount ? ('fault' as const) : ('pass' as const), onClick: () => setTab('power') }]),
  ];
  return (
    <DesignPage
      tabs={wiz ? undefined : PAGE_TABS.car}
      tab={tab}
      onTab={setTab}
      viewer={<ViewerDock project={project} focusBand={0} onChange={onChange} />}
      strip={strip}
      left={
        <>
        {vis('install') && (
        <Section title="Install">
          <div className="field stacked">
            <label htmlFor="car-template">Starting point</label>
            <select id="car-template" value={template} onChange={(e) => setTemplate(Number(e.target.value))}>
              {CAR_TEMPLATES.map((t, i) => (
                <option key={t.label} value={i}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">{CAR_TEMPLATES[template]!.description}</p>
          <button type="button" onClick={() => setCar(applyCarTemplate(c, template))}>
            Load it (replaces the install, keeps your 12 V settings)
          </button>
          <div className="field">
            <label htmlFor="car-cabin">Cabin</label>
            <select id="car-cabin" value={c.cabin} onChange={(e) => set({ cabin: e.target.value as P.CabinId })}>
              {P.CABIN_TYPES.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">
            {P.cabinOf(c.cabin).gainDb > 0 ? `Adds ${P.cabinOf(c.cabin).gainDb} dB below ${P.cabinOf(c.cabin).cornerHz} Hz (a generic rule of thumb, not a measurement of your car).` : 'No cabin gain: the free-field response.'}
          </p>
          <Field id="car-count" range={CAR_COUNT_RANGE} value={c.count} onChange={(x) => set({ count: Math.round(x) })} />
          {c.count > 1 && (
            <div className="field">
              <label htmlFor="car-series">Subs wired</label>
              <select id="car-series" value={c.series} onChange={(e) => set({ series: Number(e.target.value) })}>
                {divisors(c.count).map((s) => (
                  <option key={s} value={s}>
                    {s === 1 ? 'All in parallel' : s === c.count ? 'All in series' : `${s} in series, ${c.count / s} strings in parallel`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Choice id="car-coils" label="Voice coils" value={c.coils} options={[{ id: 1, label: 'Single coil' }, { id: 2, label: 'Dual coil' }]} onPick={(n) => set({ coils: n, coilSeries: 1 })} />
          {dual && (
            <Choice id="car-wiring" label="Coil wiring" value={c.coilSeries} options={[{ id: 1, label: 'Coils in parallel' }, { id: 2, label: 'Coils in series' }]} onPick={(coilSeries) => set({ coilSeries })} />
          )}
          <p className={lowLoad ? 'hint warn' : 'hint'}>
            The amp sees {fmt(v.loadOhm)} {'Ω'} nominal (lowest over the band {fmt(v.limits.minLoadOhm)} {'Ω'}).
          </p>
          <h3>Amplifier</h3>
          <Field id="car-amp" range={CAR_RANGES.ampPowerW} value={c.ampPowerW} onChange={(x) => set({ ampPowerW: x })} />
          <div className="field">
            <label htmlFor="car-amp-load">Power is rated into</label>
            <select id="car-amp-load" value={c.ampLoadOhm} onChange={(e) => set({ ampLoadOhm: Number(e.target.value) })}>
              {CAR_AMP_LOADS.map((r) => (
                <option key={r} value={r}>
                  {r} {'Ω'}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="car-amp-min">Lowest load it accepts</label>
            <select id="car-amp-min" value={c.ampMinLoadOhm} onChange={(e) => set({ ampMinLoadOhm: Number(e.target.value) })}>
              {CAR_AMP_MIN_LOADS.map((r) => (
                <option key={r} value={r}>
                  {r} {'Ω'}
                </option>
              ))}
            </select>
          </div>
          <div className="checks">
            <label>
              <input type="checkbox" checked={c.bridged} onChange={(e) => set({ bridged: e.target.checked })} />
              Two channels bridged (the rating is per channel)
            </label>
          </div>
          <Field id="car-subsonic" slider range={CAR_RANGES.subsonicHz} value={c.subsonicHz} onChange={(x) => set({ subsonicHz: x })} />
        </Section>
        )}

        {vis('sub') && (
        <Section title="Subwoofer">
          <p className="hint">{`${c.count > 1 ? `${c.count} x ` : ''}${driverName}`}</p>
          <DriverPicker id="car-class" design={d} db={db} onChange={setDesign} groups={CAR_CLASS_GROUPS} kinds={CAR_SUB_KINDS} />
          {isCustom &&
            (Object.keys(CUSTOM_RANGES) as (keyof P.CustomDriverFields)[]).map((f) => (
              <Field key={f} id={`car-custom-${f}`} range={CUSTOM_RANGES[f]} value={d.custom[f]} onChange={(x) => setDesign({ custom: { ...d.custom, [f]: x } })} />
            ))}
          <p className="hint">Re is per voice coil. Xmax and power are for the whole driver.</p>
          <Choice id="car-box" label="Box type" value={d.type} options={CAR_BOXES.map((k) => ({ id: k, label: BOX_KINDS.find((b) => b.id === k)!.label }))} onPick={(k) => setDesign(k === 'ported' ? { type: k, ...carPortedDefaults(d, c.count) } : k === 'passive' ? { type: k, ...passiveDefaults(d, c.count) } : k === 'bandpass6' || k === 'bandpass8' ? carBandpassDefaults(d, k, c.count) : { type: k })} />
          <Field id="car-vol" slider range={{ ...BOX_RANGES.volumeL, label: c.count > 1 ? `Air for all ${c.count}` : isBandpass ? 'Rear air' : 'Air' }} value={d.volumeL} onChange={(x) => setDesign({ volumeL: x })} />
          {d.type !== 'sealed' && <Field id="car-tune" slider range={{ ...BOX_RANGES.tuneHz, label: tuneLabel }} value={d.tuneHz} onChange={(x) => setDesign({ tuneHz: x })} />}
          {d.type !== 'sealed' && d.type !== 'passive' && <PortControls design={d} onChange={setDesign} idp="car" />}
          {isBandpass && <Field id="car-front" range={{ ...BOX_RANGES.frontVolumeL, label: d.type === 'bandpass8' ? 'Outer front air' : 'Front air' }} value={d.frontVolumeL} onChange={(x) => setDesign({ frontVolumeL: x })} />}
          {d.type === 'bandpass8' && (
            <Choice id="car-bp8" label="8th-order layout" value={d.bp8.layout} options={BP8_LAYOUTS} onPick={(layout) => setDesign({ bp8: { ...d.bp8, layout } })} />
          )}
          {d.type === 'bandpass8' && (
            <>
              <Field id="car-bp8-inner" range={{ ...BP8_RANGES.innerVolumeL, label: 'Inner front air' }} value={d.bp8.innerVolumeL} onChange={(x) => setDesign({ bp8: { ...d.bp8, innerVolumeL: x } })} />
              <Field id="car-bp8-tune" range={BP8_RANGES.innerTuneHz} value={d.bp8.innerTuneHz} onChange={(x) => setDesign({ bp8: { ...d.bp8, innerTuneHz: x } })} />
              <Field id="car-bp8-port" range={BP8_RANGES.innerPortDiameterCm} value={d.bp8.innerPortDiameterCm} onChange={(x) => setDesign({ bp8: { ...d.bp8, innerPortDiameterCm: x } })} />
            </>
          )}
          {(d.type === 'bandpass6' || (d.type === 'bandpass8' && d.bp8.layout !== 'sealed')) && (
            <>
              <Field id="car-bp6-tune" range={BP6_RANGES.rearTuneHz} value={d.bp6.rearTuneHz} onChange={(x) => setDesign({ bp6: { ...d.bp6, rearTuneHz: x } })} />
              <Field id="car-bp6-port" range={BP6_RANGES.rearPortDiameterCm} value={d.bp6.rearPortDiameterCm} onChange={(x) => setDesign({ bp6: { ...d.bp6, rearPortDiameterCm: x } })} />
            </>
          )}
          <FillControl design={d} onChange={setDesign} idp="car-fill" />
          <ModelControl design={d} onChange={setDesign} idp="car-model" />
          {(d.type === 'passive' || d.type === 'bandpass6' || d.type === 'bandpass8') && <Field id="car-ql" range={EXTRA_RANGES.qL} value={d.qL} onChange={(x) => setDesign({ qL: x })} />}
          {d.type === 'passive' &&
            (['sdpCm2', 'vapL', 'massG', 'xmaxMm'] as (keyof PassiveDesign)[]).map((k) => <Field key={k} id={`car-pr-${k}`} range={PR_RANGES[k]} value={d.pr[k]} onChange={(x) => setDesign({ pr: { ...d.pr, [k]: x } })} />)}
          {d.type === 'passive' && <p className="hint">One radiator for each sub; leave a field at 0 and it copies the sub's cone. Add the mass the cut list gives to tune the box.</p>}
          {(d.type === 'bandpass6' || d.type === 'bandpass8') && <Notes>
   <p>A starting box for 30 to 60 Hz (an SPL-style passband); the box page's design helper (the PA page) finds others. Built one box per sub, side by side. Not from the Cookbook: see the box page's notes.</p>
 </Notes>}
          <h3>Driver layout</h3>
          <LayoutControls layout={d.layout} count={isBandpass ? 1 : c.count} onChange={(layout) => setDesign({ layout })} idp="car" />
          <IsoControls design={d} onChange={setDesign} idp="car" />
        </Section>
        )}

        {vis('enclosure') && (
        <Section title="Enclosure">
          <Choice id="car-shape" label="Shape" value={c.shape} options={[{ id: 'box', label: 'Rectangular box' }, { id: 'wedge', label: 'Wedge' }]} onPick={(shape) => set({ shape })} />
          {c.shape === 'wedge' && <Field id="car-taper" slider range={CAR_RANGES.taper} value={c.taper} onChange={(x) => set({ taper: x })} />}
          {c.shape === 'wedge' && <p className="hint">The baffle slopes from the front of the bottom up to the front of the top. A taper of 1 is a plain box.</p>}
          <Field id="car-rw" range={BUILD_RANGES.rw} value={c.build.rw} onChange={(x) => setBuildOpts({ rw: x })} />
          <Field id="car-rh" range={BUILD_RANGES.rh} value={c.build.rh} onChange={(x) => setBuildOpts({ rh: x })} />
          <Field id="car-rd" range={{ ...BUILD_RANGES.rd, label: c.shape === 'wedge' ? 'Bottom depth' : 'Depth' }} value={c.build.rd} onChange={(x) => setBuildOpts({ rd: x })} />
          {c.shape === 'box' && (
            <div className="field">
              <label htmlFor="car-brace">Bracing</label>
              <select id="car-brace" value={c.build.brace} onChange={(e) => setBuildOpts({ brace: e.target.value as CarSub['build']['brace'] })}>
                {BRACES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {c.shape === 'box' && <ExtraBraceControls idp="car" items={c.build.extraBraces} onChange={(patch) => setBuildOpts(patch)} />}
          {c.shape === 'box' && <DoubleBaffleControls idp="car" on={c.build.doubleBaffle === true} outerMm={c.build.outerMm ?? 0} wallMm={project.shop.thicknessMm} onChange={(patch) => setBuildOpts(patch)} />}
          <BoardControls idp="car" wallMm={c.build.wallMm} shopMm={project.shop.thicknessMm} units={project.units} onChange={(patch) => setBuildOpts(patch)} />
          <h3>Vehicle space</h3>
          <div className="field">
            <label htmlFor="car-space">Space</label>
            <select id="car-space" value={c.space.id} onChange={(e) => set({ space: { ...spaceOf(e.target.value) } })}>
              {SPACES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {c.space.id === 'custom' &&
            (['wCm', 'hCm', 'dCm'] as const).map((k) => <Field key={k} id={`car-space-${k}`} range={SPACE_RANGES[k]} value={c.space[k]} onChange={(x) => set({ space: { ...c.space, [k]: x } })} />)}
          {c.space.id !== 'none' && (
            <p className="hint">
              Largest outside size {fmt(c.space.wCm, 0)} x {fmt(c.space.hCm, 0)} x {fmt(c.space.dCm, 0)} cm (width, height, depth). Generic starting sizes: set Custom to your own.
            </p>
          )}
          {fit?.space && (
            <p className={fit.fits ? 'hint' : 'hint warn'} role="status">
              {fit.fits ? 'The box fits the space: ' : 'The box does not fit the space: '}
              {fmt(fit.outside[0] * 100)} x {fmt(fit.outside[1] * 100)} x {fmt(fit.outside[2] * 100)} cm outside.
            </p>
          )}
          <button type="button" onClick={fitToSpace} disabled={c.space.id === 'none'}>
            Fit to the space
          </button>
          <button type="button" onClick={() => onChange(sanitizeProject({ ...project, view: 'build' }))}>
            Cut list and drawings
          </button>
        </Section>
        )}

        {vis('loud') && (
        <Section title="How loud it goes">
          <table>
            <tbody>
              <tr>
                <th scope="row" className="left">
                  Average level, 25 to 120 Hz
                </th>
                <td>{fmt(v.averageDb)} dB SPL at {fmt(2.83, 2)} V, 1 m, with the cabin gain</td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Load on the amp
                </th>
                <td className={lowLoad ? 'warn' : ''}>
                  {fmt(v.loadOhm)} {'Ω'} nominal, {fmt(v.limits.minLoadOhm)} {'Ω'} lowest, amp accepts {fmt(v.limits.amplifierMinLoadOhm)} {'Ω'}
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Amp output
                </th>
                <td>
                  {fmt(v.limits.ampV)} V, {fmt(v.limits.ampIntoLoadW, 0)} W into this load
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Stops at
                </th>
                <td>
                  {fmt(v.limits.limitV)} V, stopped by {CAUSES[v.limits.cause]}
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Supply current
                </th>
                <td>
                  {fmt(el.peakA, 0)} A at full power ({fmt(el.powerW, 0)} W out), about {fmt(el.musicA)} A on music
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Cable
                </th>
                <td className={el.dropFrac > MAX_DROP_FRAC ? 'warn' : ''}>
                  {c.cableAwg} AWG, {fmt(c.cableM)} m: loses {fmt(el.dropV, 2)} V ({fmt(el.dropFrac * 100)} %); {el.minAwg >= 0 ? `${el.minAwg} AWG is the thinnest within ${fmt(MAX_DROP_FRAC * 100, 0)} %` : 'no gauge holds it within the budget'}
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Fuse at the battery
                </th>
                <td>{el.fuseA} A</td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Alternator
                </th>
                <td className={el.alternatorMarginA < 0 ? 'warn' : ''}>
                  {fmt(el.alternatorMarginA, 0)} A spare after the car and the amp on music ({fmt(c.alternatorA, 0)} A rated)
                </td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Headroom, maximum level
                </th>
                <td>
                  {fmt(v.limits.headroomDb)} dB above the reference input, about {fmt(v.limits.maxDb, 0)} dB SPL average
                </td>
              </tr>
            </tbody>
          </table>
          {(v.warnings.length > 0 || build.warnings.length > 0 || el.warnings.length > 0 || sys.warnings.length > 0) && (
            <ul className="warnings">
              {[...new Set([...v.warnings, ...el.warnings, ...sys.warnings, ...build.warnings])].map((w) => (
                <li key={w}>{loc(w)}</li>
              ))}
            </ul>
          )}
          <Notes>
          <ul>
            {[...v.notes, ...(fr.enabled ? sys.notes : [])].map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          </Notes>
        </Section>
        )}
        <div className="bandcards">
          {vis('supply') && (
          <Section title="12 V supply">
            <Choice id="car-amp-class" label="Amplifier class" value={c.ampClass} options={[{ id: 'd', label: 'Class D' }, { id: 'ab', label: 'Class AB' }]} onPick={(ampClass) => set({ ampClass })} />
            <p className="hint">Efficiency {AMP_EFFICIENCY[c.ampClass]} (a rule of thumb: class D about 0.85, class AB about 0.6).</p>
            <Field id="car-supply" range={CAR_RANGES.supplyV} value={c.supplyV} onChange={(x) => set({ supplyV: x })} />
            <div className="field">
              <label htmlFor="car-awg">Cable gauge</label>
              <select id="car-awg" value={c.cableAwg} onChange={(e) => set({ cableAwg: Number(e.target.value) })}>
                {CABLE_AWGS.map((a) => (
                  <option key={a} value={a}>
                    {a === 0 ? '0 AWG (1/0)' : `${a} AWG`}
                  </option>
                ))}
              </select>
            </div>
            <Field id="car-cable" range={CAR_RANGES.cableM} value={c.cableM} onChange={(x) => set({ cableM: x })} />
            <div className="field">
              <label htmlFor="car-duty">On music the amp averages</label>
              <select id="car-duty" value={c.duty} onChange={(e) => set({ duty: Number(e.target.value) })}>
                {MUSIC_DUTIES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <Field id="car-alt" range={CAR_RANGES.alternatorA} value={c.alternatorA} onChange={(x) => set({ alternatorA: x })} />
            <Field id="car-other" range={CAR_RANGES.otherLoadsA} value={c.otherLoadsA} onChange={(x) => set({ otherLoadsA: x })} />
            <p className="hint">The cable is the power run from the battery; the ground return is taken as the same gauge and length.</p>
          </Section>
          )}

          {vis('front') && (
          <Section title="Front speakers">
            <div className="checks">
              <label>
                <input type="checkbox" checked={fr.enabled} onChange={(e) => setFront({ enabled: e.target.checked })} />
                Add front speakers (a pair) to the system
              </label>
            </div>
            {fr.enabled && (
              <>
                <Choice id="front-type" label="Front type" value={fr.type} options={[{ id: 'component', label: 'Component set' }, { id: 'coaxial', label: 'Coaxial' }]} onPick={(type) => setFront({ type })} />
                <Choice id="front-mount" label="Mounting place" value={fr.mount} options={(Object.keys(MOUNT_DEFAULTS) as FrontMount[]).map((k) => ({ id: k, label: MOUNT_DEFAULTS[k].label }))} onPick={(mount) => setFront({ mount })} />
                <div className="field">
                  <DriverPicker
                    id="front-class"
                    label={fr.type === 'coaxial' ? 'Coaxial' : 'Woofer'}
                    design={wooferDesign(fr)}
                    db={db}
                    allowCustom={false}
                    kinds={fr.type === 'coaxial' ? COAX_KINDS : WOOFER_KINDS}
                    groups={[{ label: 'Generic classes', classes: (fr.type === 'coaxial' ? FRONT_COAX_CLASSES : FRONT_COMPONENT_CLASSES).map((n) => P.ALL_DRIVER_CLASSES.findIndex((d) => d.name === n)) }]}
                    onChange={(patch) => setFront(frontPatchFrom('woofer', patch))}
                  />
                </div>
                {fr.type === 'component' && (
                  <DriverPicker
                    id="front-tweeter"
                    label="Tweeter"
                    design={tweeterDesign(fr)}
                    db={db}
                    allowCustom={false}
                    kinds={TWEETER_KINDS}
                    groups={[{ label: 'Generic classes', classes: FRONT_TWEETER_CLASSES.map((n) => P.ALL_DRIVER_CLASSES.findIndex((d) => d.name === n)) }]}
                    onChange={(patch) => setFront(frontPatchFrom('tweeter', patch))}
                  />
                )}
                <Field id="front-air" slider range={FRONT_RANGES.airL} value={fr.airL} onChange={(x) => setFront({ airL: x })} />
                <Field id="front-xsub" slider range={FRONT_RANGES.xoverSubHz} value={fr.xoverSubHz} onChange={(x) => setFront({ xoverSubHz: x })} />
                {fr.type === 'component' && <Field id="front-xtw" slider range={FRONT_RANGES.xoverTweeterHz} value={fr.xoverTweeterHz} onChange={(x) => setFront({ xoverTweeterHz: x })} />}
                <ShapeControls idp="front" shape={fr.shape} onChange={(shape) => setFront({ shape })} />
                <Field id="front-trim" slider range={FRONT_RANGES.trimDb} value={fr.trimDb} onChange={(x) => setFront({ trimDb: x })} />
                {fr.type === 'component' && <Field id="front-twtrim" slider range={FRONT_RANGES.tweeterTrimDb} value={fr.tweeterTrimDb} onChange={(x) => setFront({ tweeterTrimDb: x })} />}
                <button type="button" onClick={() => setCar(levelFront(c))}>
                  Level the fronts to the sub
                </button>
                <h3>Fit</h3>
                <Field id="front-depth" range={FRONT_RANGES.depthCm} value={fr.depthCm} onChange={(x) => setFront({ depthCm: x })} />
                <Field id="front-opening" range={FRONT_RANGES.openingCm} value={fr.openingCm} onChange={(x) => setFront({ openingCm: x })} />
                <Field id="front-ring" range={FRONT_RANGES.ringCm} value={fr.ringCm} onChange={(x) => setFront({ ringCm: x })} />
                <p className="hint">The air, depth and opening start at generic values for the place you chose: set your own. Levels are for one speaker. A door is leaky, so its air is a rough guess.</p>
              </>
            )}
          </Section>
          )}
        </div>
        </>
      }
      charts={
        <>
        {vis('level') && (fr.enabled ? (
          <Chart
            title="In-car level, sub and fronts"
            unit="dB SPL"
            freqs={sys.freqs}
            values={sys.totalDb}
            overlays={[
              { label: 'Sub', values: sys.subDb, className: 'overlay band-line band-0' },
              { label: fr.type === 'coaxial' ? 'Coaxial' : 'Front woofer', values: sys.wooferDb, className: 'overlay band-line band-1' },
              ...(sys.tweeterDb ? [{ label: 'Tweeter', values: sys.tweeterDb, className: 'overlay band-line band-2' }] : []),
            ]}
            yMin={sysMax - 60}
            yMax={sysMax}
            yStep={10}
            vLines={sys.xover.map((f, k) => ({ f, label: `x${k + 1}` }))}
            hover={hover}
            onHover={setHover}
          />
        ) : (
        <Chart
          title="In-car level"
          unit="dB SPL"
          freqs={v.freqs}
          values={v.levelDb}
          overlays={[{ label: 'Without cabin gain', values: v.freeDb, className: 'overlay band-line band-1' }]}
          yMin={yMax - 50}
          yMax={yMax}
          yStep={10}
          vLines={[{ f: c.subsonicHz, label: 'subsonic' }, ...(d.type === 'sealed' ? [] : [{ f: d.tuneHz, label: 'tuned' }])]}
          hover={hover}
          onHover={setHover}
        />
        ))}
        </>
      }
    />
  );
}
