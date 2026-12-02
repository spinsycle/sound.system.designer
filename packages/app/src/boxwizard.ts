// Copyright (C) 2026 Spinsycle
// SPDX-License-Identifier: AGPL-3.0-only
// The Box wizard's steps (1.36): which parts of the box, home speaker or car page each step shows, what may stop Next, and how a
// draft is started and finished. The pages themselves draw the parts; a page given no step shows everything, as before.
import { type Project, DEFAULT_PROJECT, applyTemplate, bandName, sanitizeProject } from './system';
import { type ItemType, type SavedItem, applyItem, makeItem, payloadOf } from './saved';

export type BoxWizKind = 'box' | 'speaker' | 'car' | 'crossover';
export interface WizStep {
  id: string;
  label: string;
  /** One line shown above the step: what to do here. */
  hint: string;
}

export const WIZ_KINDS: readonly { id: BoxWizKind; label: string }[] = [
  { id: 'box', label: 'A PA box (one band of a PA system)' },
  { id: 'speaker', label: 'A home speaker' },
  { id: 'car', label: 'A car subwoofer box' },
];

const START: WizStep = { id: 'start', label: 'What', hint: 'What to build, and whether to start from what is on that page now or from a fresh default.' };
const FINISH: WizStep = { id: 'finish', label: 'Finish', hint: 'Name it, then save it to the library, use it in the design now, or both.' };

export const BOX_STEPS: Record<BoxWizKind, readonly WizStep[]> = {
  box: [
    START,
    { id: 'driver', label: 'Driver', hint: 'Pick the driver. The list shows drivers that suit this band; Show all drivers lifts that.' },
    { id: 'type', label: 'Box type', hint: 'Choose the kind of box. Compare box types draws this driver in the others; Use this makes one the design.' },
    { id: 'tune', label: 'Size and tuning', hint: 'Set the volume and tuning, or let the Cookbook set them for an alignment. Watch the response and excursion.' },
    { id: 'build', label: 'Shape and build', hint: 'Driver layout, box shape, bracing and ports. The 3D view shows the cabinet.' },
    { id: 'check', label: 'Check', hint: 'The results and warnings. Go Back to fix anything shown in red.' },
    FINISH,
  ],
  speaker: [
    START,
    { id: 'box', label: 'Cabinet', hint: 'Arrangement (how many ways and drivers), crossover, baffle size, shape, port position, layout and build.' },
    { id: 'drivers', label: 'Drivers', hint: 'Pick a driver for each slot of the arrangement, its box type and air, its level trim.' },
    { id: 'check', label: 'Check', hint: 'The level, readouts and warnings. Go Back to fix anything shown in red.' },
    FINISH,
  ],
  car: [
    START,
    { id: 'install', label: 'Install', hint: 'Vehicle, starting point and amplifier; the front speakers if you have them.' },
    { id: 'driver', label: 'Subwoofer', hint: 'Pick the subwoofer, how many and how they are laid out.' },
    { id: 'enclosure', label: 'Enclosure', hint: 'Box type, air and tuning, and the space the vehicle gives it.' },
    { id: 'check', label: 'Check', hint: 'How loud it goes, the 12 V supply and the in-car level.' },
    FINISH,
  ],
  crossover: [
    { ...START, hint: 'Start from what is on the Crossover page now or from a fresh default.' },
    { id: 'ways', label: 'Ways', hint: 'Active circuits or passive networks, how many ways (or a sub split), or take the drivers and points from one of your designs.' },
    { id: 'drivers', label: 'Drivers', hint: 'Each driver: kind, impedance, voice coil, Fs and Q, sensitivity, usable top, set-back; measured impedance and response files if you have them.' },
    { id: 'points', label: 'Crossover points', hint: 'Where each driver hands over. Keep each point well inside both drivers: above the lower one’s usable top is too high.' },
    { id: 'align', label: 'Alignment', hint: 'Filter shape and order. Compare alignments draws others over this one; Use this makes one the draft.' },
    { id: 'circuit', label: 'Circuit', hint: 'Standard values, then the active circuit, or for passive the Zobel, amplifier and Optimise the parts.' },
    { id: 'check', label: 'Check', hint: 'Schematic, parts and bill of materials, polarity and timing, warnings.' },
    { ...FINISH, hint: 'Name it, then save it to the library, put it on the Crossover page, or apply it to a design.' },
  ],
};

/** The parts of a page each step shows. A part not listed for the step is hidden; no step shows every part. */
const PARTS: Record<string, readonly string[]> = {
  // PA box page
  'box/driver': ['driver', 'response'],
  'box/type': ['boxtype', 'compare', 'response'],
  'box/tune': ['boxfields', 'cookbook', 'designers', 'pr', 'tl', 'horn', 'profile', 'response', 'excursion', 'impedance'],
  'box/build': ['layout', 'cabinet', 'panels', 'viewer'],
  'box/check': ['result', 'response', 'excursion', 'impedance', 'phase', 'groupdelay', 'viewer', 'profile'],
  // home speaker page
  'speaker/drivers': ['slots', 'level'],
  'speaker/box': ['speaker', 'speakerbuild', 'viewer', 'level'],
  'speaker/check': ['readouts', 'level', 'viewer'],
  // car page
  'car/install': ['install', 'front'],
  'car/driver': ['sub', 'level'],
  'car/enclosure': ['enclosure', 'viewer', 'level'],
  'car/check': ['loud', 'supply', 'level', 'viewer'],
  // crossover page
  'crossover/ways': ['ways', 'sum'],
  'crossover/drivers': ['drivers', 'sum'],
  'crossover/points': ['points', 'sum', 'filters'],
  'crossover/align': ['align', 'compare', 'sum', 'filters', 'phase', 'delay'],
  'crossover/circuit': ['circuit', 'circuits', 'polarity', 'sum', 'zamp'],
  'crossover/check': ['parts', 'check', 'polarity', 'sum', 'filters', 'phase', 'delay', 'zamp'],
  // PA system page (1.38)
  'system/xo': ['bands', 'points', 'chart'],
  'system/boxes': ['chart'],
  'system/amps': ['amps', 'tables', 'chart'],
  'system/level': ['level', 'trims', 'chart'],
  'system/check': ['chart', 'tables'],
  // the design pages' tabs (1.40): '@' marks a tab, not a wizard step; the 3D view is not a part, it always shows
  'box/@driver': ['driver', 'response', 'impedance'],
  'box/@enclosure': ['boxtype', 'boxfields', 'cookbook', 'designers', 'pr', 'tl', 'horn', 'profile', 'response', 'excursion'],
  'box/@build': ['layout', 'cabinet', 'panels', 'response'],
  'box/@response': ['result', 'export', 'response', 'excursion', 'impedance', 'phase', 'groupdelay', 'profile'],
  'box/@compare': ['compare', 'finder', 'response'],
  'box/@asbuilt': ['asbuilt'],
  'speaker/@cabinet': ['speaker', 'level'],
  'speaker/@build': ['speakerbuild', 'level'],
  'speaker/@drivers': ['slots', 'level'],
  'speaker/@readouts': ['readouts', 'level'],
  'speaker/@directivity': ['directivity'],
  'car/@install': ['install', 'front', 'level'],
  'car/@sub': ['sub', 'level'],
  'car/@enclosure': ['enclosure', 'level'],
  'car/@power': ['loud', 'supply', 'level'],
  'system/@setup': ['template', 'bands', 'points', 'level', 'chart'],
  'system/@tables': ['tables', 'chart'],
  'system/@bands': ['trims', 'amps', 'chart'],
  'crossover/@design': ['ways', 'points', 'align', 'apply', 'sum', 'filters'],
  'crossover/@drivers': ['drivers', 'sum'],
  'crossover/@response': ['sum', 'filters', 'phase', 'delay', 'zamp', 'check'],
  'crossover/@circuit': ['circuit', 'circuits', 'polarity', 'zamp'],
  'crossover/@parts': ['parts', 'check'],
  'crossover/@compare': ['compare', 'sum'],
};

/** The design pages' tabs (1.40), in order; each one's parts are its '@' entry above. */
export const PAGE_TABS: Record<'box' | 'speaker' | 'car' | 'system' | 'crossover', readonly { id: string; label: string }[]> = {
  box: [
    { id: 'driver', label: 'Driver' },
    { id: 'enclosure', label: 'Enclosure' },
    { id: 'build', label: 'Layout' },
    { id: 'response', label: 'Response' },
    { id: 'compare', label: 'Compare' },
    { id: 'asbuilt', label: 'As built' },
  ],
  speaker: [
    { id: 'cabinet', label: 'Cabinet' },
    { id: 'build', label: 'Shape and build' },
    { id: 'drivers', label: 'Drivers' },
    { id: 'readouts', label: 'Readouts' },
    { id: 'directivity', label: 'Directivity' },
  ],
  system: [
    { id: 'setup', label: 'Bands and crossover' },
    { id: 'tables', label: 'Levels and limits' },
    { id: 'bands', label: 'Trims and amps' },
  ],
  crossover: [
    { id: 'design', label: 'Design' },
    { id: 'drivers', label: 'Drivers' },
    { id: 'response', label: 'Response' },
    { id: 'circuit', label: 'Circuit' },
    { id: 'parts', label: 'Parts' },
    { id: 'compare', label: 'Compare' },
  ],
  car: [
    { id: 'install', label: 'Install' },
    { id: 'sub', label: 'Subwoofer' },
    { id: 'enclosure', label: 'Enclosure' },
    { id: 'power', label: 'Level and power' },
  ],
};

/** Whether a page part shows in a wizard step; true outside the wizard. */
export const shows = (kind: BoxWizKind | 'system', step: string | undefined, part: string): boolean => !step || (PARTS[`${kind}/${step}`] ?? []).includes(part);

export interface BoxDraft {
  kind: BoxWizKind;
  /** The PA band the box is for (index into the project's bands). */
  band: number;
  name: string;
  /** The working copy the steps edit: the current project, so the box sees its band's role, wall thickness and amp. */
  project: Project;
}

/** A draft from the current design. A fresh draft resets only what is being built to the app's default. */
export function startDraft(p: Project, kind: BoxWizKind, band: number, fresh: boolean): BoxDraft {
  const k = Math.max(0, Math.min(band, p.nBands - 1));
  const d = DEFAULT_PROJECT;
  const base = fresh
    ? kind === 'box'
      ? { ...p, bands: p.bands.map((b, i) => (i === k ? { ...b, design: d.bands[0]!.design, build: d.bands[0]!.build, perBox: 1 } : b)) }
      : kind === 'speaker'
        ? { ...p, speaker: d.speaker }
        : kind === 'car'
          ? { ...p, car: d.car }
          : { ...p, xo: d.xo }
    : p;
  const project = sanitizeProject({ ...base, kind: kind === 'box' ? 'system' : kind, view: kind === 'box' ? 'box' : 'system', selected: k });
  return { kind, band: k, name: kind === 'box' ? `${bandName(p.nBands, k)} box` : { speaker: 'Home speaker', car: 'Car sub', crossover: 'Crossover' }[kind], project };
}

/** Why Next is not allowed on this step, or '' when it is. */
export function blocker(draft: BoxDraft, step: string): string {
  if (step === 'finish' && !draft.name.trim()) return 'Give it a name first.';
  if (step === 'start' && draft.kind === 'box' && draft.project.nBands < 1) return 'The PA system has no bands.';
  return '';
}

const ITEM_OF: Record<BoxWizKind, ItemType> = { box: 'box', speaker: 'speaker', car: 'car', crossover: 'crossover' };

/** The finished draft as a library item. */
export const draftItem = (draft: BoxDraft, now: string, mint?: () => string): SavedItem => makeItem({ ...draft.project, selected: draft.band }, ITEM_OF[draft.kind], draft.name.trim(), now, mint);

/** The current project with the finished draft copied in (a box into its band, a speaker or car sub onto its page). */
export const applyDraft = (p: Project, draft: BoxDraft, now: string): Project => applyItem(p, draftItem(draft, now), draft.band);

// -- the System wizard (1.38) ---------------------------------------------------------------------------------------------

export const SYSTEM_STEPS: readonly WizStep[] = [
  { id: 'start', label: 'What', hint: 'Start from the PA system as it is, from one of the starting points, or from a fresh default.' },
  { id: 'xo', label: 'Bands and crossover', hint: 'How many bands, where they cross and the filter shape; or apply a saved crossover, or build one with the Crossover wizard.' },
  { id: 'boxes', label: 'Boxes', hint: 'A box for each band: keep it, use a saved PA box, or build one with the Box wizard.' },
  { id: 'amps', label: 'Drivers and amps', hint: 'How many drivers each band has, how they are wired, and the amplifier for each band.' },
  { id: 'level', label: 'Level', hint: 'Level the bands, then trim, delay or flip a band by ear or by the plot.' },
  { id: 'check', label: 'Check', hint: 'The system level, how loud it goes, what stops it first, and any warnings.' },
  { id: 'finish', label: 'Finish', hint: 'Name it, then save it to the library, use it as the PA system now, or both.' },
];

/** Where a system draft starts: the PA system as it is, starting point n, or the app's default system. */
export type SystemStart = { from: 'current' } | { from: 'template'; index: number } | { from: 'fresh' };

/** The draft project the System wizard edits: everything else in the project is kept, so it can be used back in. */
export function startSystemDraft(p: Project, start: SystemStart): Project {
  const base = start.from === 'template' ? applyTemplate(p, start.index) : start.from === 'fresh' ? { ...p, ...payloadOf(DEFAULT_PROJECT, 'system') } : p;
  return sanitizeProject({ ...base, kind: 'system', view: 'system', selected: 0 });
}
