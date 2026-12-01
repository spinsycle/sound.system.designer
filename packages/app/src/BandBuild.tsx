// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// A PA band's cabinet: shape, proportions, bracing and double baffle. On the band's box page since 1.24 (it was on the
// Build page), so each change shows in the 3D view beside it.
import { useMemo } from 'react';
import { Field } from './BoxDesigner';
import { BOX_SHAPES, BRACES, BUILD_RANGES, DEFAULT_TAPER, TAPER_RANGE } from './build';
import { BOOK_PROPORTIONS, computeBuild, usesProportions } from './buildlist';
import { BoardControls, DoubleBaffleControls, ExtraBraceControls } from './LayoutControls';
import type { Band, Project } from './system';
import { sanitizeProject } from './system';
import { Choice, Section } from './ui';
import { formatLength } from './units';

/** The box already has these proportions (scaled alike: 3.2 : 5.2 : 2 is Thiele too), so it shows as the one picked. */
const sameRatio = (b: { rw: number; rh: number; rd: number }, r: { rw: number; rh: number; rd: number }): boolean => Math.abs(b.rw / b.rd - r.rw / r.rd) < 0.005 && Math.abs(b.rh / b.rd - r.rh / r.rd) < 0.005;

/** Why a band's box cannot take a board per panel (1.48): it is not built as a plain rectangular box. */
const boardWhy = (b: Band, shape: string): string | undefined =>
  shape !== 'box' ? 'A board per panel is for a rectangular box; a tapered box is cut from the wall material.' : !usesProportions(b.design) ? "A board per panel is for a plain box; a horn or line's walls are cut from the wall material." : undefined;

export function BandBuildControls({ project, k, onChange }: { project: Project; k: number; onChange: (p: Project) => void }) {
  const band = project.bands[k]!;
  const v = useMemo(() => computeBuild(project), [project]);
  const u = project.units;
  const mm = (m: number): string => formatLength(m * 1000, u);
  const setBuild = (patch: Partial<Band['build']>): void => onChange(sanitizeProject({ ...project, bands: project.bands.map((b, i) => (i === k ? { ...b, build: { ...b.build, ...patch } } : b)) }));
  const shape = band.build.shape ?? 'box';
  const book = BOOK_PROPORTIONS.findIndex((r) => sameRatio(band.build, r));
  const cabinets = v.bands[k]?.cabinets ?? [];
  return (
    <Section title="Box shape and bracing">
      <Choice id={`shape-${k}`} label="Shape" value={shape} options={BOX_SHAPES} onPick={(s) => setBuild({ shape: s })} />
      {shape !== 'box' && <Field id={`taper-${k}`} range={TAPER_RANGE} value={band.build.taper ?? DEFAULT_TAPER} onChange={(x) => setBuild({ taper: x })} />}
      {usesProportions(band.design) ? (
        <>
          <Choice label="Cookbook proportions" value={book} options={BOOK_PROPORTIONS.map((r, i) => ({ id: i, label: r.label }))} onPick={(i) => setBuild({ rw: BOOK_PROPORTIONS[i]!.rw, rh: BOOK_PROPORTIONS[i]!.rh, rd: BOOK_PROPORTIONS[i]!.rd })} other="Your own" />
          <Field id={`rw-${k}`} range={BUILD_RANGES.rw} value={band.build.rw} onChange={(x) => setBuild({ rw: x })} />
          <Field id={`rh-${k}`} range={BUILD_RANGES.rh} value={band.build.rh} onChange={(x) => setBuild({ rh: x })} />
          <Field id={`rd-${k}`} range={BUILD_RANGES.rd} value={band.build.rd} onChange={(x) => setBuild({ rd: x })} />
        </>
      ) : (
        <p className="hint">No proportions here: {band.design.type === 'horn' ? "a horn's box follows its flare (its width, the folds and the depth above)" : "a line's box follows the line (its length and areas above)"}.</p>
      )}
      <Choice id={`brace-${k}`} label="Bracing" value={band.build.brace} options={BRACES} onPick={(brace) => setBuild({ brace })} />
      <Choice
        id={`baffle-${k}`}
        label="Baffle in the system"
        value={band.build.baffle ?? 'off'}
        options={[
          { id: 'off', label: 'On the ground or stacked (half space)' },
          { id: 'diffraction', label: 'Free-standing: diffraction' },
          { id: 'step', label: 'Free-standing: simple step' },
        ]}
        onPick={(m) => setBuild({ baffle: m === 'off' ? undefined : m })}
      />
      <ExtraBraceControls idp={`band-${k}`} items={band.build.extraBraces} onChange={setBuild} />
      <DoubleBaffleControls idp={`band-${k}`} on={band.build.doubleBaffle === true} outerMm={band.build.outerMm ?? 0} wallMm={project.shop.thicknessMm} onChange={setBuild} />
      <BoardControls idp={`band-${k}`} wallMm={band.build.wallMm} shopMm={project.shop.thicknessMm} units={u} why={boardWhy(band, shape)} onChange={setBuild} />
      <p className="hint">
        {usesProportions(band.design) ? 'Proportions of the inside, width : height : depth' : 'Inside size'}
        {shape !== 'box' ? ' (the width is the wide end; a tapered box is for sealed, ported and passive-radiator boxes with one driver)' : ''}. {(cabinets.map((c) => `${c.title}: ${mm(c.geometry.wI)} x ${mm(c.geometry.hI)} x ${mm(c.geometry.dI)} ${u} inside`).join('; ') || 'Horn sections only') + '.'} Wall material and sheets are on the Build page.
      </p>
    </Section>
  );
}
