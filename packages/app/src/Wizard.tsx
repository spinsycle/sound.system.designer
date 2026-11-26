// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// Wizards (1.36): a step frame (the steps in order, Back and Next, Next held with the reason when a step is not ready) and the Box
// wizard, which walks a PA box, home speaker or car sub through the existing pages one part at a time on a working copy of the
// project. Nothing changes in the design until Use in the design is pressed; that goes through the app's undo.
import { type ReactNode, useState } from 'react';
import { BoxDesigner } from './BoxDesigner';
import { BandBuildControls } from './BandBuild';
import { CarView } from './CarView';
import { CrossoverView } from './CrossoverView';
import { TARGET_LABEL, applyToDesign } from './crossoverapply';
import { SpeakerView } from './SpeakerView';
import { ViewerDock } from './Viewer3D';
import { type BoxDraft, type BoxWizKind, BOX_STEPS, WIZ_KINDS, type WizStep, applyDraft, blocker, draftItem, startDraft } from './boxwizard';
import { type DriverDb } from './drivers/library';
import { bandKinds } from './drivers/pick';
import { type SavedItem, mergeItems } from './saved';
import { type Project, bandDriverPowerW, bandName } from './system';

const today = (): string => new Date().toISOString().slice(0, 10);

/** The frame every wizard uses: title, the steps (done ones can be clicked to go back), the step's hint, Back / Next. */
export function WizardFrame(p: { title: string; steps: readonly WizStep[]; at: number; onAt: (k: number) => void; blocked: string; onClose: () => void; children: ReactNode; last?: ReactNode }) {
  const step = p.steps[p.at]!;
  const isLast = p.at === p.steps.length - 1;
  return (
    <section aria-label={p.title} className="wizard">
      <div className="actions">
        <h2>{p.title}</h2>
        <button type="button" onClick={p.onClose}>
          Close the wizard
        </button>
      </div>
      <ol className="wizard-steps" aria-label="Steps">
        {p.steps.map((s, k) => (
          <li key={s.id} className={k === p.at ? 'on' : k < p.at ? 'done' : ''} aria-current={k === p.at ? 'step' : undefined}>
            {k < p.at ? (
              <button type="button" className="linkish" onClick={() => p.onAt(k)}>
                {k + 1}. {s.label}
              </button>
            ) : (
              <span>
                {k + 1}. {s.label}
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="hint">{step.hint}</p>
      {p.children}
      <div className="actions wizard-nav">
        <button type="button" disabled={p.at === 0} onClick={() => p.onAt(p.at - 1)}>
          Back
        </button>
        {!isLast && (
          <button type="button" className="on" disabled={p.blocked !== ''} onClick={() => p.onAt(p.at + 1)}>
            Next: {p.steps[p.at + 1]!.label}
          </button>
        )}
        {isLast && p.last}
        {p.blocked && (
          <span className="hint" role="status">
            {p.blocked}
          </span>
        )}
      </div>
    </section>
  );
}

/** The Box wizard (box, home speaker, car sub) and, with kinds ['crossover'], the Crossover wizard (1.37). */
export function BoxWizard(p: { title?: string; kinds?: readonly BoxWizKind[]; project: Project; db: DriverDb; items: SavedItem[]; onItems: (i: SavedItem[]) => void; onLoad: (p: Project, message: string) => void; onClose: () => void }) {
  const kinds = p.kinds ?? (['box', 'speaker', 'car'] as const);
  const [kind, setKind] = useState<BoxWizKind>(kinds.includes(p.project.kind as BoxWizKind) ? (p.project.kind as BoxWizKind) : kinds[0]!);
  const [band, setBand] = useState(Math.min(p.project.selected, p.project.nBands - 1));
  const [fresh, setFresh] = useState(false);
  const [draft, setDraft] = useState<BoxDraft | null>(null);
  /** What the draft was started from: going back to the first step and changing it starts a new draft. */
  const [from, setFrom] = useState('');
  const [at, setAt] = useState(0);
  const [msg, setMsg] = useState('');
  const steps = BOX_STEPS[draft?.kind ?? kind];
  const step = steps[at]!;

  const go = (k: number): void => {
    setMsg('');
    if (at === 0 && k > 0) {
      const key = `${kind}/${band}/${fresh}`;
      if (!draft || key !== from) {
        setDraft(startDraft(p.project, kind, band, fresh));
        setFrom(key);
      }
    }
    setAt(k);
  };
  const setProject = (project: Project): void => setDraft((d) => (d ? { ...d, project } : d));

  const save = (): SavedItem | null => {
    if (!draft) return null;
    const it = draftItem(draft, today());
    const m = mergeItems(p.items, [it]);
    p.onItems(m.items);
    return it;
  };
  const finish = (use: boolean, keep: boolean): void => {
    if (!draft) return;
    const it = keep ? save() : null;
    if (use) p.onLoad(applyDraft(p.project, draft, today()), `${draft.name} is now in the design${keep ? ' and saved to the library' : ''}. "Undo last load" brings back what you had.`);
    else if (it) setMsg(`Saved "${it.name}" to the library. Close the wizard, or go Back to change it.`);
  };

  const body = (): ReactNode => {
    if (step.id === 'start' || !draft) {
      return (
        <div className="controls wizard-start">
          {kinds.length > 1 && (
          <fieldset>
            <legend>What are you building?</legend>
            {WIZ_KINDS.filter((k) => kinds.includes(k.id)).map((k) => (
              <label key={k.id} className="block">
                <input type="radio" name="wiz-kind" checked={kind === k.id} onChange={() => setKind(k.id)} /> {k.label}
              </label>
            ))}
          </fieldset>
          )}
          {kind === 'box' && (
            <div className="field">
              <label htmlFor="wiz-band">For which band</label>
              <select id="wiz-band" value={band} onChange={(e) => setBand(Number(e.target.value))}>
                {p.project.bands.slice(0, p.project.nBands).map((_, k) => (
                  <option key={k} value={k}>
                    {bandName(p.project.nBands, k)}
                  </option>
                ))}
              </select>
              <span className="unit">of the PA system ({p.project.nBands} band{p.project.nBands === 1 ? '' : 's'}; change that on the System page)</span>
            </div>
          )}
          <fieldset>
            <legend>Start from</legend>
            <label className="block">
              <input type="radio" name="wiz-fresh" checked={!fresh} onChange={() => setFresh(false)} /> What is on that page now
            </label>
            <label className="block">
              <input type="radio" name="wiz-fresh" checked={fresh} onChange={() => setFresh(true)} /> A fresh default
            </label>
          </fieldset>
          {draft && <p className="hint">Changing these and pressing Next starts again from them; leaving them as they were keeps your work.</p>}
        </div>
      );
    }
    if (step.id === 'finish') {
      return (
        <div className="controls">
          <div className="field">
            <label htmlFor="wiz-name">Name</label>
            <input id="wiz-name" type="text" className="left" size={30} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <p className="hint">Saving with a name already in the library replaces that one.</p>
          {msg && (
            <p className="hint" role="status">
              {msg}
            </p>
          )}
        </div>
      );
    }
    const pr = draft.project;
    if (draft.kind === 'speaker') return <SpeakerView db={p.db} project={pr} onChange={setProject} wiz={step.id} />;
    if (draft.kind === 'car') return <CarView db={p.db} project={pr} onChange={setProject} wiz={step.id} />;
    if (draft.kind === 'crossover') return <CrossoverView project={pr} onChange={setProject} onApply={setProject} canUndo={false} onUndo={() => undefined} wiz={step.id} />;
    const k = draft.band;
    const b = pr.bands[k]!;
    const setBandOf = (patch: Partial<typeof b>): void => setProject({ ...pr, bands: pr.bands.map((x, i) => (i === k ? { ...x, ...patch } : x)) });
    return (
      <BoxDesigner
        wiz={step.id}
        db={p.db}
        kinds={bandKinds(pr.nBands, k)}
        wallM={pr.shop.thicknessMm / 1000}
        portPowerW={bandDriverPowerW(b)}
        design={b.design}
        count={b.count}
        perBox={b.perBox}
        onPerBox={(perBox) => setBandOf({ perBox })}
        onChange={(design) => setBandOf({ design })}
        viewer={<ViewerDock project={pr} focusBand={k} onChange={setProject} />}
        cabinet={<BandBuildControls project={pr} k={k} onChange={setProject} />}
      />
    );
  };

  const blocked = draft ? blocker(draft, step.id) : '';
  return (
    <WizardFrame
      title={p.title ?? 'Box wizard'}
      steps={steps}
      at={at}
      onAt={go}
      blocked={blocked}
      onClose={p.onClose}
      last={
        <>
          <button type="button" disabled={blocked !== ''} onClick={() => finish(false, true)}>
            Save to library
          </button>
          <button type="button" disabled={blocked !== ''} onClick={() => finish(true, false)}>
            {draft?.kind === 'crossover' ? 'Put on the Crossover page' : 'Use in the design'}
          </button>
          <button type="button" className="on" disabled={blocked !== ''} onClick={() => finish(true, true)}>
            Save and use
          </button>
          {draft?.kind === 'crossover' &&
            (['system', 'speaker', 'car'] as const).map((t) => {
              const r = applyToDesign({ ...p.project, xo: draft.project.xo }, t);
              return (
                <button
                  key={t}
                  type="button"
                  disabled={blocked !== '' || !r.ok}
                  title={r.ok ? '' : r.reason}
                  onClick={() => r.ok && p.onLoad(r.project, r.message)}
                >
                  Apply to the {TARGET_LABEL[t]}
                </button>
              );
            })}
        </>
      }
    >
      {body()}
    </WizardFrame>
  );
}
