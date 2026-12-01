// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The speaker page: one cabinet with several drivers (2-way, MTM, WTW, TMM, 3-way, 2.5-way): arrangement, baffle, crossovers,
// each driver slot, and the summed response with the baffle step.
import { DEFAULT_PLACEMENT, PLACEMENT_DIST_RANGE, PLACEMENT_LABELS, type Placement } from './placement';
import * as P from '@soundsystemdesigner/physics';
import { useMemo, useState } from 'react';
import { PAGE_TABS, shows } from './boxwizard';
import { DriverPicker } from './drivers/DriverPicker';
import { slotKinds } from './drivers/pick';
import { type DriverDb, emptyDb } from './drivers/library';
import { Field, FillControl, ModelControl } from './BoxDesigner';
import { BoardControls, DoubleBaffleControls, ExtraBraceControls, IsoControls, LayoutControls, PortControls } from './LayoutControls';
import { BOX_SHAPES, BRACES, DEFAULT_TAPER, TAPER_RANGE } from './build';
import { Chart } from './Chart';
import { ShapeControls } from './ShapeControls';
import {
  ARRANGEMENTS,
  SPEAKER_TEMPLATES,
  applySpeakerTemplate,
  levelSpeaker,
  portedDefaults,
  type ArrangementId,
  type Loudspeaker,
  QUANTITY_RANGE,
  SLOT_RANGES,
  SPEAKER_RANGES,
  SPEAKER_XOVER_RANGE,
  type Slot,
  applyArrangement,
  arrangementOf,
  computeLoudspeaker,
  type PortPlace,
  sanitizeLoudspeaker,
  slotLabel,
  EDGE_RADIUS_RANGE,
  baffleModelOf,
  withBaffleModel,
} from './loudspeaker';
import { BOX_RANGES, CUSTOM_CLASS, CUSTOM_RANGES, type Design, PR_RANGES, type PassiveDesign, passiveDefaults } from './model';
import { type Project, sanitizeProject } from './system';
import { ViewerDock } from './Viewer3D';
import { Choice, DesignPage, Section, Notes, type StripItem, useLocalize, useTab, usePrinting } from './ui';
import { speakerBaffle } from './buildlist';
import { directivityBlocked, speakerDirectivity, vituixFiles } from './directivity';
import { saveBytes, savedMessage } from './desktop';
import { PolarMap } from './PolarMap';
import { zipFiles } from './zip';

/** The box kinds a speaker slot is built as. */
const SLOT_BOXES = [
  { id: 'sealed', label: 'Sealed' },
  { id: 'ported', label: 'Ported' },
  { id: 'passive', label: 'Passive radiator' },
] as const;

export function SpeakerView({ project, onChange, db = emptyDb(), wiz }: { project: Project; onChange: (p: Project) => void; db?: DriverDb; wiz?: string }) {
  const loc = useLocalize();
  const [tab, setTab] = useTab('speaker', PAGE_TABS.speaker);
  const printing = usePrinting();
  const v = (part: string): boolean => shows('speaker', wiz ?? (printing ? undefined : `@${tab}`), part);
  const [hover, setHover] = useState<number | null>(null);
  const [template, setTemplate] = useState(1);
  const sp = project.speaker;
  const arr = arrangementOf(sp.arrangement);
  // the baffle's layout only matters to the diffraction model (1.50); building it costs a cabinet layout, so only then
  // the Directivity tab (1.51) needs the layout whatever the baffle model; it is computed only while that tab shows
  const showDir = v('directivity');
  const needGeo = (sp.baffleStep && !!sp.diffraction) || showDir;
  const layout = useMemo(() => (needGeo ? speakerBaffle(project) : null), [project, needGeo]);
  const geo = sp.baffleStep && sp.diffraction ? layout : null;
  const c = useMemo(() => computeLoudspeaker(sp, geo), [sp, geo]);
  const blocked = showDir ? directivityBlocked(sp, layout) : null;
  const dir = useMemo(() => (showDir && !blocked && layout ? speakerDirectivity(sp, layout) : null), [showDir, blocked, sp, layout]);
  const [dirHover, setDirHover] = useState<number | null>(null);
  const [exportMsg, setExportMsg] = useState('');
  const exportVituix = async (): Promise<void> => {
    if (!layout) return;
    const name = project.name || 'speaker';
    const r = await saveBytes(`${name.replace(/[^A-Za-z0-9 _-]+/g, '') || 'speaker'} VituixCAD.zip`, zipFiles(vituixFiles(sp, layout, name)), 'application/zip');
    setExportMsg(savedMessage(r));
  };

  const setSpeaker = (next: Loudspeaker): void => onChange(sanitizeProject({ ...project, speaker: sanitizeLoudspeaker(next) }));
  const set = (patch: Partial<Loudspeaker>): void => setSpeaker({ ...sp, ...patch });
  const setSlot = (k: number, patch: Partial<Slot>): void => set({ slots: sp.slots.map((s, i) => (i === k ? { ...s, ...patch } : s)) });
  const setDesign = (k: number, patch: Partial<Design>): void => setSlot(k, { design: { ...sp.slots[k]!.design, ...patch } });

  const peak = Math.max(...c.levelDb, ...c.slots.flatMap((s) => s.levelDb));
  const yMax = Math.ceil((peak + 3) / 10) * 10;
  const multi = arr.slots.some((s) => s.count > 1);
  const nCross = arr.slots.length - 1;

  const strip: StripItem[] = [
    { label: 'Sensitivity', value: `${c.sensitivityDb.toFixed(1)} dB`, title: 'Sensitivity, 300 Hz to 3 kHz, at 2.83 V per driver, 1 m' },
    { label: 'Baffle step', value: c.stepHz > 0 ? `${c.stepHz.toFixed(0)} Hz${c.diffraction ? ', diffraction' : ''}` : 'off' },
    ...(wiz ? [] : [{ label: 'Warnings', value: c.warnings.length ? `${c.warnings.length} to check` : 'none', state: c.warnings.length ? ('fault' as const) : ('pass' as const), onClick: () => setTab('readouts') }]),
  ];
  return (
    <DesignPage
      tabs={wiz ? undefined : PAGE_TABS.speaker}
      tab={tab}
      onTab={setTab}
      // the Directivity tab (1.51) gives the right side to its plots
      viewer={showDir && !wiz ? undefined : <ViewerDock project={project} focusBand={0} onChange={onChange} />}
      strip={strip}
      left={
        <>
        {v('speaker') && (
        <Section title="Speaker">
          <div className="field stacked">
            <label htmlFor="sp-template">Starting point</label>
            <select id="sp-template" value={template} onChange={(e) => setTemplate(Number(e.target.value))}>
              {SPEAKER_TEMPLATES.map((t, i) => (
                <option key={t.label} value={i}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">{SPEAKER_TEMPLATES[template]!.description}</p>
          <button type="button" onClick={() => setSpeaker(applySpeakerTemplate(sp, template))}>
            Load it (replaces the drivers and the baffle)
          </button>
          <div className="field">
            <label htmlFor="arrangement">Arrangement</label>
            <select id="arrangement" value={sp.arrangement} onChange={(e) => setSpeaker(applyArrangement(sp, e.target.value as ArrangementId))}>
              {ARRANGEMENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">{arr.description}</p>
          <button type="button" onClick={() => setSpeaker(levelSpeaker(sp))}>
            Level the drivers
          </button>
          <Field id="baffle-w" range={SPEAKER_RANGES.baffleWidthCm} value={sp.baffleWidthCm} onChange={(v) => set({ baffleWidthCm: v })} />
          <Field id="baffle-h" range={SPEAKER_RANGES.baffleHeightCm} value={sp.baffleHeightCm} onChange={(v) => set({ baffleHeightCm: v })} />
          <Choice
            id="baffle-model"
            label="Baffle"
            value={baffleModelOf(sp)}
            options={[
              { id: 'diffraction', label: 'Diffraction (free-standing)' },
              { id: 'step', label: 'Simple step (free-standing)' },
              { id: 'off', label: 'Off (in a wall)' },
            ]}
            onPick={(m) => setSpeaker(withBaffleModel(sp, m))}
          />
          {sp.baffleStep && sp.diffraction && <Field id="edge-radius" slider range={EDGE_RADIUS_RANGE} value={sp.edgeRadiusMm ?? 0} onChange={(v) => set({ edgeRadiusMm: v })} />}
          <div className="field">
            <label htmlFor="sp-placement">Placement</label>
            <select id="sp-placement" value={sp.placement?.boundary ?? 0} title="What the speaker stands against: floor, wall or corner loading" onChange={(e) => set({ placement: { ...(sp.placement ?? DEFAULT_PLACEMENT), boundary: Number(e.target.value) as Placement['boundary'] } })}>
              {PLACEMENT_LABELS.map((l, n) => (
                <option key={l} value={n}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {!!sp.placement?.boundary && <Field id="sp-placement-dist" range={PLACEMENT_DIST_RANGE} value={sp.placement.distM} onChange={(x) => set({ placement: { ...sp.placement!, distM: x } })} />}
          {Array.from({ length: nCross }, (_, k) => (
            <Field
              key={k}
              id={`sp-xover-${k}`}
              slider
              range={{ ...SPEAKER_XOVER_RANGE, label: arr.kind === 'assist' ? (k === 0 ? 'Bass woofer stops' : 'Main woofer / tweeter') : `${slotLabel(arr, k)} / ${slotLabel(arr, k + 1)}` }}
              value={sp.xover[k]!}
              onChange={(v) => set({ xover: sp.xover.map((x, i) => (i === k ? v : x)) })}
            />
          ))}
        </Section>
        )}
        {v('speakerbuild') && (
        <Section title="Shape and build">
          <ShapeControls idp="sp" shape={sp.shape} onChange={(shape) => set({ shape })} />
          {multi && (
            <div className="field">
              <label htmlFor="chambers">Woofer chambers</label>
              <select id="chambers" value={sp.chambers} onChange={(e) => set({ chambers: e.target.value as Loudspeaker['chambers'] })}>
                <option value="shared">One shared chamber</option>
                <option value="separate">One chamber per driver</option>
              </select>
            </div>
          )}
          {multi && <p className="hint">Shared or separate, the response is the same: each driver sees its share of the air. Separate chambers add partitions to the cut list.</p>}
          {arr.slots.some((_, k) => sp.slots[k]!.design.type === 'ported' && !sp.slots[k]!.open) && (
            <>
              <h3>Port position</h3>
              <div className="field">
                <label htmlFor="port-place">Port on the cabinet</label>
                <select id="port-place" value={sp.portPos.place} onChange={(e) => set({ portPos: { ...sp.portPos, place: e.target.value as PortPlace } })}>
                  <option value="below">Under the drivers</option>
                  <option value="top-right">Beside the top driver, to its right</option>
                  <option value="top-left">Beside the top driver, to its left</option>
                  <option value="bottom-right">Beside the lowest driver, to its right</option>
                  <option value="bottom-left">Beside the lowest driver, to its left</option>
                  <option value="rear">On the back wall</option>
                </select>
              </div>
              <Notes>
                <p>Puts the holes in the cut list, the baffle drawing and the 3D view; the response and the port's length do not change. To move a port from this spot, click it in the 3D view: drag it or type its offset (a port on the back wall is measured as seen from behind).</p>
              </Notes>
            </>
          )}
          <h3>Driver layout</h3>
          <LayoutControls
            layout={sp.slots[0]!.design.layout}
            count={arr.layout.length}
            idp="sp"
            pushPullOk={false}
            onChange={(layout) => set({ slots: sp.slots.map((s) => ({ ...s, design: { ...s.design, layout } })) })}
          />
          <h3>Build</h3>
          <Field id="quantity" range={QUANTITY_RANGE} value={sp.quantity} onChange={(v) => set({ quantity: Math.round(v) })} />
          <div className="field">
            <label htmlFor="sp-boxshape">Shape</label>
            <select id="sp-boxshape" value={sp.boxShape} onChange={(e) => set({ boxShape: e.target.value as Loudspeaker['boxShape'] })}>
              {BOX_SHAPES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {sp.boxShape !== 'box' && <Field id="sp-taper" range={TAPER_RANGE} value={sp.taper ?? DEFAULT_TAPER} onChange={(v) => set({ taper: v })} />}
          <div className="field">
            <label htmlFor="sp-brace">Bracing</label>
            <select id="sp-brace" value={sp.brace} onChange={(e) => set({ brace: e.target.value as Loudspeaker['brace'] })}>
              {BRACES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
          {sp.boxShape === 'box' && <ExtraBraceControls idp="sp" items={sp.extraBraces} onChange={(patch) => set(patch)} />}
          <DoubleBaffleControls idp="sp" on={sp.doubleBaffle} outerMm={sp.outerMm} wallMm={project.shop.thicknessMm} onChange={(patch) => set(patch)} />
          <BoardControls idp="sp" wallMm={sp.wallMm} shopMm={project.shop.thicknessMm} units={project.units} why={sp.boxShape !== 'box' ? 'A board per panel is for a rectangular cabinet; a trapezoid or tower is cut from the wall material.' : undefined} onChange={(patch) => set(patch)} />
          <button type="button" onClick={() => onChange(sanitizeProject({ ...project, view: 'build' }))}>
            Cut list and drawings
          </button>
        </Section>
        )}

        {v('readouts') && (
        <Section title="Readouts">
          <table>
            <tbody>
              <tr>
                <th scope="row" className="left">
                  Sensitivity, 300 Hz to 3 kHz
                </th>
                <td>{c.sensitivityDb.toFixed(1)} dB SPL at 2.83 V per driver, 1 m</td>
              </tr>
              <tr>
                <th scope="row" className="left">
                  Baffle step
                </th>
                <td>{c.stepHz > 0 ? `-6 dB below about ${c.stepHz.toFixed(0)} Hz${c.diffraction ? ', with edge diffraction from where each driver sits' : ''}` : 'off'}</td>
              </tr>
              {c.slots.map((s, k) => (
                <tr key={k}>
                  <th scope="row" className="left">
                    {s.name}
                  </th>
                  <td>{loc(s.summary)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {c.warnings.length > 0 && (
            <ul className="warnings">
              {c.warnings.map((w) => (
                <li key={w}>{loc(w)}</li>
              ))}
            </ul>
          )}
          <Notes>
          <ul>
            {c.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          </Notes>
        </Section>
        )}
        {v('slots') && (
        <div className="bandcards">
          {arr.slots.map((spec, k) => {
            const s = sp.slots[k]!;
            const d = s.design;
            const isCustom = d.driverClass === CUSTOM_CLASS && !d.libDriver;
            return (
              <section key={k} className={`band band-${k}`}>
                <h2>
                  <span className="swatch" aria-hidden="true" />
                  {c.slots[k]!.name}
                </h2>
                <p className="hint">{loc(c.slots[k]!.summary)}</p>
                <DriverPicker id={`sp-class-${k}`} design={d} db={db} onChange={(patch) => setDesign(k, patch)} kinds={slotKinds(spec.role)} />
                {isCustom &&
                  (Object.keys(CUSTOM_RANGES) as (keyof P.CustomDriverFields)[]).map((f) => (
                    <Field key={f} id={`sp-custom-${k}-${f}`} range={CUSTOM_RANGES[f]} value={d.custom[f]} onChange={(v) => setDesign(k, { custom: { ...d.custom, [f]: v } })} />
                  ))}
                <div className="checks">
                  <label>
                    <input type="checkbox" checked={s.open} onChange={(e) => setSlot(k, { open: e.target.checked })} />
                    No box (open baffle: planar or ribbon)
                  </label>
                </div>
                {!s.open && (
                  <>
                    <div className="field">
                      <label htmlFor={`sp-box-${k}`}>Box</label>
                      <select id={`sp-box-${k}`} value={d.type === 'ported' || d.type === 'passive' ? d.type : 'sealed'} onChange={(e) => setDesign(k, e.target.value === 'ported' ? { type: 'ported', ...portedDefaults(d, spec.count) } : e.target.value === 'passive' ? { type: 'passive', ...passiveDefaults(d, spec.count) } : { type: 'sealed' })}>
                        {SLOT_BOXES.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Field id={`sp-vol-${k}`} slider range={{ ...BOX_RANGES.volumeL, label: spec.count > 1 ? `Air for all ${spec.count}` : 'Air' }} value={d.volumeL} onChange={(v) => setDesign(k, { volumeL: v })} />
                    {d.type === 'ported' && <Field id={`sp-tune-${k}`} slider range={BOX_RANGES.tuneHz} value={d.tuneHz} onChange={(v) => setDesign(k, { tuneHz: v })} />}
                    {d.type === 'ported' && <PortControls design={d} onChange={(patch) => setDesign(k, patch)} idp={`sp-${k}`} />}
                    <FillControl design={d} onChange={(patch) => setDesign(k, patch)} idp={`sp-fill-${k}`} />
                    <ModelControl design={d} onChange={(patch) => setDesign(k, patch)} idp={`sp-model-${k}`} />
                    {spec.role !== 'tweeter' && <IsoControls design={d} onChange={(patch) => setDesign(k, patch)} idp={`sp-${k}`} />}
                    {d.type === 'passive' && <Field id={`sp-tune-${k}`} slider range={{ ...BOX_RANGES.tuneHz, label: 'Box tuning fB' }} value={d.tuneHz} onChange={(v) => setDesign(k, { tuneHz: v })} />}
                    {d.type === 'passive' &&
                      (['sdpCm2', 'vapL', 'massG', 'xmaxMm'] as (keyof PassiveDesign)[]).map((f) => <Field key={f} id={`sp-pr-${k}-${f}`} range={PR_RANGES[f]} value={d.pr[f]} onChange={(v) => setDesign(k, { pr: { ...d.pr, [f]: v } })} />)}
                    {d.type === 'passive' && <p className="hint">One radiator for each driver of the slot; a field at 0 copies the driver's cone. Add the mass the cut list gives to tune the box.</p>}
                  </>
                )}
                <Field id={`sp-trim-${k}`} slider range={SLOT_RANGES.trimDb} value={s.trimDb} onChange={(v) => setSlot(k, { trimDb: v })} />
                <Field id={`sp-back-${k}`} range={SLOT_RANGES.backCm} value={s.backCm} onChange={(v) => setSlot(k, { backCm: v })} />
                <div className="checks">
                  <label>
                    <input type="checkbox" checked={s.invert} onChange={(e) => setSlot(k, { invert: e.target.checked })} />
                    Invert
                  </label>
                </div>
              </section>
            );
          })}
        </div>
        )}
        {showDir && (
          <Section title="Directivity">
            {blocked ? (
              <>
                <p className="hint">{blocked}</p>
                {baffleModelOf(sp) === 'step' && (
                  <button type="button" onClick={() => setSpeaker(withBaffleModel(sp, 'diffraction'))}>
                    Use Diffraction
                  </button>
                )}
              </>
            ) : (
              dir && (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th className="left">Crossover</th>
                        <th>Lower DI</th>
                        <th>Upper DI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dir.steps.map((s) => (
                        <tr key={`${s.lower}-${s.upper}`}>
                          <td className="left">
                            {s.lower} / {s.upper}, {Math.round(s.hz)} Hz
                          </td>
                          <td>{s.lowerDi.toFixed(1)} dB</td>
                          <td>{s.upperDi.toFixed(1)} dB</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {dir.warnings.length > 0 && (
                    <ul className="warnings">
                      {dir.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  )}
                  <PolarMap title="Horizontal" freqs={dir.freqs} degs={P.ORBIT_DEGS} db={dir.hor} on={dir.on} />
                  <PolarMap title="Vertical (up is positive)" freqs={dir.freqs} degs={P.ORBIT_DEGS} db={dir.ver} on={dir.on} />
                  <button type="button" onClick={() => void exportVituix()}>
                    Export for VituixCAD (.zip)
                  </button>
                  {exportMsg && <p className="hint">{exportMsg}</p>}
                  <Notes>
                    <ul>
                      {dir.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  </Notes>
                </>
              )
            )}
          </Section>
        )}
        </>
      }
      charts={
        <>
        {v('level') && (
        <Chart
          title="Speaker level"
          unit="dB SPL"
          freqs={c.freqs}
          values={c.levelDb}
          overlays={c.slots.map((s, k) => ({ label: s.name, values: s.levelDb, className: `overlay band-line band-${k}` }))}
          yMin={yMax - 60}
          yMax={yMax}
          yStep={10}
          vLines={[...c.xover.slice(0, nCross).map((f, k) => ({ f, label: `x${k + 1}` })), ...(c.stepHz > 0 ? [{ f: c.stepHz, label: 'step' }] : [])]}
          hover={hover}
          onHover={setHover}
        />
        )}
        {showDir && dir && (
          <>
            <Chart
              className="spin"
              title="Spin (estimated)"
              unit="dB SPL"
              mainLabel="On axis"
              freqs={dir.freqs}
              values={dir.on}
              overlays={[
                { label: 'Listening window', values: dir.lw, className: 'overlay band-line spin-0' },
                { label: 'Early reflections', values: dir.er, className: 'overlay band-line spin-1' },
                { label: 'Sound power', values: dir.sp, className: 'overlay band-line spin-2' },
                { label: 'In-room (predicted)', values: dir.pir, className: 'overlay band-line spin-3' },
              ]}
              yMin={Math.ceil((Math.max(...dir.on) + 3) / 10) * 10 - 50}
              yMax={Math.ceil((Math.max(...dir.on) + 3) / 10) * 10}
              yStep={10}
              vLines={c.xover.slice(0, nCross).map((f, k) => ({ f, label: `x${k + 1}` }))}
              hover={dirHover}
              onHover={setDirHover}
            />
            <Chart
              className="spin"
              title="Directivity index"
              unit="dB"
              mainLabel="Sound power DI"
              freqs={dir.freqs}
              values={dir.di}
              overlays={[{ label: 'Early reflections DI', values: dir.erdi, className: 'overlay band-line spin-1' }]}
              yMin={-5}
              yMax={20}
              yStep={5}
              vLines={c.xover.slice(0, nCross).map((f, k) => ({ f, label: `x${k + 1}` }))}
              hover={dirHover}
              onHover={setDirHover}
            />
          </>
        )}
        </>
      }
    />
  );
}
