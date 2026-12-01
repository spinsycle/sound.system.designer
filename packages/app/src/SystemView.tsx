// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The whole system: bands, crossover points, trims, and the summed response in dB SPL.
import { bandBaffles } from './buildlist';
import { useMemo, useState } from 'react';
import { PAGE_TABS, shows } from './boxwizard';
import { Field } from './BoxDesigner';
import { Chart } from './Chart';
import { ShapeControls } from './ShapeControls';
import { AMP_LOADS, BAND_RANGES, type Band, COUNT_RANGE, DISTANCE_RANGE, LOWEST_RANGE, MAX_BANDS, PLACEMENT_DIST_RANGE, PLACEMENT_LABELS, type Placement, type Project, TEMPLATES, XOVER_RANGE, applyTemplate, bandName, computeSystem, levelTrims, sanitizeProject } from './system';
import { Choice, DesignPage, Notes, Section, type StripItem, useLocalize, usePrinting, useTab } from './ui';

const divisors = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1).filter((s) => n % s === 0);
const wiringLabel = (n: number, s: number): string => (n === 1 ? 'One driver' : s === 1 ? 'All in parallel' : s === n ? 'All in series' : `${s} in series, ${n / s} strings in parallel`);
const CAUSES = { amp: 'the amp', heat: 'driver power', excursion: 'cone excursion' } as const;

export function SystemView({ project, onChange, wiz }: { project: Project; onChange: (p: Project) => void; wiz?: string }) {
  const loc = useLocalize();
  /** In the System wizard, only this step's parts show (1.38). */
  const [tab, setTab] = useTab('system', PAGE_TABS.system);
  const printing = usePrinting();
  const v = (part: string): boolean => shows('system', wiz ?? (printing ? undefined : `@${tab}`), part);
  const [hover, setHover] = useState<number | null>(null);
  const [template, setTemplate] = useState(0);
  // a band's baffle model (1.51) needs its box laid out; only built when a band asks for one
  const geos = useMemo(() => (project.bands.slice(0, project.nBands).some((b) => b.build.baffle) ? bandBaffles(project) : undefined), [project]);
  const c = useMemo(() => computeSystem(project, geos), [project, geos]);

  const set = (patch: Partial<Project>): void => onChange(sanitizeProject({ ...project, ...patch }));
  const setBand = (k: number, patch: Partial<Band>): void => set({ bands: project.bands.map((b, i) => (i === k ? { ...b, ...patch } : b)) });
  const level = (): void => {
    const trims = levelTrims({ ...project, bands: project.bands.map((b) => ({ ...b, trimDb: 0 })) });
    set({ bands: project.bands.map((b, k) => (k < trims.length ? { ...b, trimDb: trims[k]! } : b)) });
  };

  const audible = c.bands.map((b, k) => ({ b, k })).filter((x) => x.b.audible);
  const peak = Math.max(...c.levelDb, ...audible.flatMap((x) => x.b.levelDb));
  const yMax = Math.ceil((peak + 3) / 10) * 10;

  const lb = c.limits.limitingBand;
  const strip: StripItem[] = wiz
    ? []
    : [
        { label: 'Bands', value: String(project.nBands) },
        { label: 'Crossover', value: c.xover.length ? c.xover.map((f) => `${f.toFixed(0)}`).join(' / ') + ' Hz' : 'none' },
        { label: 'Loudest, average', value: lb >= 0 ? `${(c.limits.referenceDb + c.limits.headroomDb).toFixed(0)} dB SPL` : 'none', title: `At ${project.distanceM} m, before the first band stops` },
        { label: 'Stops first', value: lb >= 0 ? `${c.bands[lb]!.name}, ${CAUSES[c.bands[lb]!.limits.cause]}` : 'none' },
        { label: 'Warnings', value: c.warnings.length ? `${c.warnings.length} to check` : 'none', state: c.warnings.length ? 'fault' : 'pass', onClick: () => setTab('tables') },
      ];
  const showLeft = v('template') || v('bands') || v('points') || v('level');
  const showBody = v('tables') || v('trims') || v('amps');
  return (
    <DesignPage
      tabs={wiz ? undefined : PAGE_TABS.system}
      tab={tab}
      onTab={setTab}
      strip={strip}
      left={
        showLeft ? (
          <>
        {(v('template') || v('bands') || v('points') || v('level')) && (
        <Section title="System">
          {v('template') && (
          <>
          <div className="field stacked">
            <label htmlFor="template">Starting point</label>
            <select id="template" value={template} onChange={(e) => setTemplate(Number(e.target.value))}>
              {TEMPLATES.map((t, i) => (
                <option key={t.label} value={i}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">{TEMPLATES[template]!.description}</p>
          <button type="button" onClick={() => onChange(applyTemplate(project, template))}>
            Load it (replaces every band)
          </button>
          </>
          )}

          {v('bands') && (
          <>
          <h3>Bands</h3>
          <Choice id="n-bands" label="Number of bands" value={project.nBands} options={Array.from({ length: MAX_BANDS }, (_, i) => ({ id: i + 1, label: String(i + 1) }))} onPick={(nBands) => set({ nBands })} />
          </>
          )}
          {v('points') && (
          <>
          {c.xover.map((_, k) => (
            <Field
              key={k}
              id={`xover-${k}`}
              slider
              range={{ ...XOVER_RANGE, label: `${bandName(project.nBands, k)} / ${bandName(project.nBands, k + 1)}` }}
              value={project.xover[k]!}
              onChange={(v) => set({ xover: project.xover.map((x, i) => (i === k ? v : x)) })}
            />
          ))}
          {project.nBands > 1 && <ShapeControls idp="pa" shape={project.xoShape} onChange={(xoShape) => set({ xoShape })} />}
          <Field id="lowest" range={LOWEST_RANGE} value={project.lowestHz} onChange={(v) => set({ lowestHz: v })} />
          <Field id="distance" range={DISTANCE_RANGE} value={project.distanceM} onChange={(v) => set({ distanceM: v })} />
          </>
          )}
          {v('level') && project.nBands > 1 && (
            <button type="button" onClick={level}>
              Level the bands
            </button>
          )}
        </Section>
        )}

          </>
        ) : undefined
      }
      charts={
        v('chart') ? (
          <>
        {v('chart') && (
        <Chart
          title="System level"
          unit="dB SPL"
          freqs={c.freqs}
          values={c.levelDb}
          overlays={audible.map((x) => ({ label: x.b.name, values: x.b.levelDb, className: `overlay band-line band-${x.k}` }))}
          yMin={yMax - 60}
          yMax={yMax}
          yStep={10}
          vLines={c.xover.map((f, k) => ({ f, label: `x${k + 1}` }))}
          hover={hover}
          onHover={setHover}
        />
        )}
          </>
        ) : undefined
      }
      body={
        showBody ? (
          <>
        {v('tables') && (
        <Section title="Bands">
          <div className="tables2">
          <div>
          <h3>Levels</h3>
          <table>
            <thead>
              <tr>
                <th scope="col" className="left">
                  Band
                </th>
                <th scope="col">Passband, Hz</th>
                <th scope="col">Own level, dB</th>
                <th scope="col">Trim, dB</th>
                <th scope="col">Plays at, dB</th>
              </tr>
            </thead>
            <tbody>
              {c.bands.map((b, k) => (
                <tr key={k} className={b.audible ? '' : 'off'}>
                  <th scope="row" className="left">
                    {b.name}
                  </th>
                  <td>
                    {b.loHz.toFixed(0)} to {b.hiHz.toFixed(0)}
                  </td>
                  <td>{Number.isFinite(b.nativeDb) ? b.nativeDb.toFixed(1) : 'none'}</td>
                  <td>{project.bands[k]!.trimDb.toFixed(1)}</td>
                  <td>{Number.isFinite(b.nativeDb) ? (b.nativeDb + project.bands[k]!.trimDb).toFixed(1) : 'none'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div>
          <h3>How loud it goes</h3>
          <table>
            <thead>
              <tr>
                <th scope="col" className="left">
                  Band
                </th>
                <th scope="col">Lowest load, Ω</th>
                <th scope="col">Amp, V</th>
                <th scope="col">Stops at, V</th>
                <th scope="col" className="left pad">
                  Stopped by
                </th>
                <th scope="col">Max level, dB</th>
                <th scope="col">Headroom, dB</th>
              </tr>
            </thead>
            <tbody>
              {c.bands.map((b, k) => (
                <tr key={k} className={b.audible ? (c.limits.limitingBand === k ? 'first' : '') : 'off'}>
                  <th scope="row" className="left">
                    {b.name}
                  </th>
                  <td>{b.limits.minLoadOhm.toFixed(1)}</td>
                  <td>{b.limits.ampV.toFixed(1)}</td>
                  <td>{b.limits.limitV.toFixed(1)}</td>
                  <td className="left pad">{CAUSES[b.limits.cause]}</td>
                  <td>{Number.isFinite(b.limits.maxDb) ? b.limits.maxDb.toFixed(1) : 'none'}</td>
                  <td>{b.limits.headroomDb.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          </div>
          <p className="ok-line">
            {c.limits.limitingBand >= 0
              ? `Headroom ${c.limits.headroomDb.toFixed(1)} dB before ${c.bands[c.limits.limitingBand]!.name} stops (${CAUSES[c.bands[c.limits.limitingBand]!.limits.cause]}): about ${(c.limits.referenceDb + c.limits.headroomDb).toFixed(0)} dB SPL average at ${project.distanceM.toFixed(project.distanceM < 10 ? 1 : 0)} m.`
              : 'No band is audible.'}
          </p>
          {c.warnings.length > 0 && (
            <ul className="warnings">
              {c.warnings.map((w) => (
                <li key={w}>{loc(w)}</li>
              ))}
            </ul>
          )}
          <Notes>
            <ul>
              <li>Own level: the band's boxes averaged over its passband at 0 dB trim and 1 m, before the crossover.</li>
              <li>Max level is each band's own passband level at 1 m, at the voltage where it stops.</li>
              {c.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </Notes>
        </Section>
        )}
        {(v('trims') || v('amps')) && (
        <div className="bandcards">
          {c.bands.map((b, k) => {
            const band = project.bands[k]!;
            return (
              <section key={k} className={`band band-${k}`}>
                <h2>
                  <span className="swatch" aria-hidden="true" />
                  {b.name}
                </h2>
                <p className="hint">{loc(b.summary)}</p>
                {v('trims') && (
                <>
                <Field id={`trim-${k}`} slider range={BAND_RANGES.trimDb} value={band.trimDb} onChange={(v) => setBand(k, { trimDb: v })} />
                <Field id={`delay-${k}`} slider range={BAND_RANGES.delayMs} value={band.delayMs} onChange={(v) => setBand(k, { delayMs: v })} />
                <div className="field">
                  <label htmlFor={`placement-${k}`}>Placement</label>
                  <select id={`placement-${k}`} value={band.placement.boundary} title="What the boxes stand against: boosts the low end where the walls and floor add to the source" onChange={(e) => setBand(k, { placement: { ...band.placement, boundary: Number(e.target.value) as Placement['boundary'] } })}>
                    {PLACEMENT_LABELS.map((l, n) => (
                      <option key={l} value={n}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                {band.placement.boundary > 0 && <Field id={`placement-dist-${k}`} range={PLACEMENT_DIST_RANGE} value={band.placement.distM} onChange={(v) => setBand(k, { placement: { ...band.placement, distM: v } })} />}
                <div className="checks">
                  {(['invert', 'solo', 'mute'] as const).map((key) => (
                    <label key={key}>
                      <input type="checkbox" checked={band[key]} onChange={(e) => setBand(k, { [key]: e.target.checked })} />
                      {key[0]!.toUpperCase() + key.slice(1)}
                    </label>
                  ))}
                  {!wiz && (
                  <button type="button" onClick={() => set({ selected: k, view: 'box' })}>
                    Edit this box
                  </button>
                  )}
                </div>
                </>
                )}
                {v('amps') && (
                <>
                <h3>Drivers and amp</h3>
                <Field id={`count-${k}`} range={COUNT_RANGE} value={band.count} onChange={(v) => setBand(k, { count: Math.round(v) })} />
                <div className="field">
                  <label htmlFor={`wiring-${k}`}>Wiring</label>
                  <select id={`wiring-${k}`} value={band.series} onChange={(e) => setBand(k, { series: Number(e.target.value) })}>
                    {divisors(band.count).map((s) => (
                      <option key={s} value={s}>
                        {wiringLabel(band.count, s)}
                      </option>
                    ))}
                  </select>
                </div>
                <Field id={`amp-${k}`} range={BAND_RANGES.ampPowerW} value={band.ampPowerW} onChange={(v) => setBand(k, { ampPowerW: v })} />
                <div className="field">
                  <label htmlFor={`ampload-${k}`}>Amp power is rated into</label>
                  <select id={`ampload-${k}`} value={band.ampLoadOhm} onChange={(e) => setBand(k, { ampLoadOhm: Number(e.target.value) })}>
                    {AMP_LOADS.map((r) => (
                      <option key={r} value={r}>
                        {r} Ω
                      </option>
                    ))}
                  </select>
                </div>
                <Field id={`ampmin-${k}`} range={BAND_RANGES.ampMinLoadOhm} value={band.ampMinLoadOhm} onChange={(v) => setBand(k, { ampMinLoadOhm: v })} />
                </>
                )}
              </section>
            );
          })}
        </div>
        )}
          </>
        ) : undefined
      }
    />
  );
}
