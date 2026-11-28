/**
 * The manager's label rows (see tags-manager.ts): one row says "all of label L (optionally run R, optionally names N) = subject S,
 * verb V, view W", taken from the lane's own records and a contact sheet looked at by eye. A field a row leaves out stays unknown.
 * Every row names its evidence in `doc` and carries a fixture that must tag (`yes`) and one that must not (`no`, else the same
 * draft under another label); art-tags.test.ts runs them.
 *
 * What is NOT here is as much of the record as what is: the sheets and reasons for the labels left unknown are in
 * docs/art/DRAFTS_SUMMARY.md's leftovers section and in the PR body.
 */
import type { ManagerRow } from './tags-manager.js';

/** The creature clip trial (#793, DECISIONS 2026-11-22): one wolf (left-facing, the idle as first frame) and one man, three routes. */
const T793 = 'anim-routes creature clips trial 793';
const T793_ANY = /^anim-routes creature clips? trial 793/;
const T793_SIDE_LABELS = /^anim-routes creature clips trial 793(: (wolf threat and bite|wolf bite leap|R4 bite chains|R2b Blender|R2b-|R1c-|R1d-).*)?$/;

export const MANAGER_ROWS: readonly ManagerRow[] = [
  // ---- the creature clip trial #793 ----
  {
    id: '793-wolf-run', label: T793_ANY, run: /wolf/i, subject: 'wolf', view: 'side',
    doc: 'trial 793: a run named for the wolf (R1-wolf-bite15, wolf-pmm-walk16, wolf-kp-b16, R2b-studio-wolf-walk8) holds the left-facing wolf; sheets of R1/R2/R3 frames, the Codex key poses and the segments read side on every sampled frame (the trial drew one view; front and back are the separate labels "wolf front and back views" and "R3v")',
    yes: { label: T793, run: 'R2-wolf-bite15', name: 'f01' }, no: { label: T793, run: 'R2-human-strike15', name: 'f01' },
  },
  {
    id: '793-human-run', label: T793_ANY, run: /human/i, subject: 'human', view: 'side',
    doc: 'trial 793: a run named for the man (R2-human-strike15, human-pmm-punch16, human-kp-b) holds the one man punching, facing left on every sampled frame',
    yes: { label: T793, run: 'R3-human-punch25', name: 'f01' }, no: { label: T793, run: 'R3-wolf-bite25', name: 'f01' },
  },
  {
    id: '793-bite', label: T793_ANY, run: /bite/i, verb: 'bite',
    doc: 'trial 793: a run with "bite" in its name is the wolf bite (R1/R2/R3 bite takes, bite-raw, chains of the R4 bite)',
    yes: { label: T793, run: 'R1-wolf-bite8', name: 'f02' }, no: { label: T793, run: 'R2-wolf-walk15', name: 'f02' },
  },
  {
    id: '793-walk', label: T793_ANY, run: /walk/i, verb: 'walk',
    doc: 'trial 793: a run with "walk" in its name is the wolf walk (wolf-pmm-walk8, R2b-wolf-walk15)',
    yes: { label: T793, run: 'R2b-wolf-walk8', name: 'f02' }, no: { label: T793, run: 'R2-wolf-bite15', name: 'f02' },
  },
  {
    id: '793-punch', label: T793_ANY, run: /punch|human-kp/i, verb: 'punch',
    doc: 'trial 793: the man\'s move is the punch (human-pmm-punch, R3-human-punch25; the Codex key poses human-kp-a/b/c are its poses)',
    yes: { label: T793, run: 'human-pmm-punch8', name: 'f02' }, no: { label: T793, run: 'R2-human-strike15', name: 'f02' },
  },
  {
    id: '793-strike', label: T793_ANY, run: /human-strike/i, verb: 'strike',
    doc: 'trial 793: R2 human-strike15 / 8 (and the g takes) are the man\'s strike take of the same punch, named strike by the lane',
    yes: { label: T793, run: 'R2-human-strike15g', name: 'f02' }, no: { label: T793, run: 'R3-human-punch25', name: 'f02' },
  },
  {
    id: '793-wolf-label', label: /^anim-routes creature clips trial 793: (wolf threat and bite|wolf bite leap|R4 bite chains|R2b Blender|R2b-studio-wolf|R2b-wolf|R1[cd]-wolf|Gemini free wolf bite|Gemini wolf colour check)/, subject: 'wolf',
    doc: 'trial 793: these labels name the wolf (or only hold it): threat and bite, the bite leap, the R4 bite chains and segments, the R2b Blender wolf and its recolours, the R1c/R1d pinned bites, the Gemini wolf bite',
    yes: { label: `${T793}: wolf bite leap (22.11)`, run: 'fin', name: 'wolf-leap-01' }, no: { label: `${T793}: wolf angle from Codex and PixelLab (22.11)`, run: 'frames', name: 'wolf-angle-01' },
  },
  {
    id: '793-side-label', label: T793_SIDE_LABELS, runNot: /^(inputs|text8|R1b|R2|R3|R4|pmm8)$/, view: 'side',
    doc: 'trial 793: the bite threat, leap, chain, segment, Blender and pinned-bite labels are the wolf from its left side on every frame of a sampled sheet (the clip frames and strips; the inputs and the sheets of text jobs are left out)',
    yes: { label: `${T793}: wolf bite leap (22.11)`, run: 'fin', name: 'wolf-leap-01' }, no: { label: `${T793}: wolf bite leap (22.11)`, run: 'inputs', name: 'ref-01' },
  },
  {
    id: '793-eye-side', label: `${T793}: bridge mend and wolf eye (22.11)`, run: /^eye$/, subject: 'wolf', view: 'side',
    doc: 'trial 793, wolf-eye picks: the run "eye" is the final left-facing wolf with the owner\'s red eye (DECISIONS 2026-11-22); the other runs of the label are the bridge',
    yes: { label: `${T793}: bridge mend and wolf eye (22.11)`, run: 'eye', name: 'wolf-eye-01' }, no: { label: `${T793}: bridge mend and wolf eye (22.11)`, run: 'pixellab', name: 'bridge-01' },
  },
  {
    id: '793-wolf-kp', label: `${T793}: R3 Codex poses, fill jobs, streak cuts`, run: /^wolf-kp/, subject: 'wolf', view: 'side',
    doc: 'trial 793, route 3: wolf-kp-a/b/c are the Codex key poses of the wolf and their PixelLab fills, left-facing on every sampled frame',
    yes: { label: `${T793}: R3 Codex poses, fill jobs, streak cuts`, run: 'wolf-kp-b16', name: 'p05' }, no: { label: `${T793}: R3 Codex poses, fill jobs, streak cuts`, run: 'human-kp-a', name: 'p05' },
  },
];
