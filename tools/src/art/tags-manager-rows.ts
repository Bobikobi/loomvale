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

  // ---- valley animals, first candidates (DECISIONS 2026-11-27 "The valley's five small animals") ----
  {
    id: 'valley-sparrow-stills', label: 'valley-animals-1127-stills', name: /^sp-[abd]-p\d+$/, subject: 'sparrow', verb: 'still',
    doc: 'DECISIONS 2026-11-27: the sparrow came from generate-image-v2, 64 candidates at 32 px; takes sp-a, sp-b and sp-d are whole sparrows on a sheet by eye (sp-e is cut into fragments and stays unknown); the view varies by candidate',
    yes: { label: 'valley-animals-1127-stills', run: 'takes', name: 'sp-a-p03' }, no: { label: 'valley-animals-1127-stills', run: 'takes', name: 'sp-e-p03' },
  },
  {
    id: 'valley-trout-stills', label: 'valley-animals-1127-stills', name: /^tr-[ab]-p\d+$/, subject: 'trout', verb: 'still',
    doc: 'DECISIONS 2026-11-27: the trout came from generate-image-v2 like the sparrow; takes tr-a and tr-b are whole trout by eye (tr-c is cut into fragments and stays unknown); the view varies by candidate',
    yes: { label: 'valley-animals-1127-stills', run: 'takes', name: 'tr-b-p03' }, no: { label: 'valley-animals-1127-stills', run: 'takes', name: 'tr-c-p03' },
  },
  // ---- the wolf's back view (#834, DECISIONS 2026-11-23) ----
  {
    id: 'wolf-back-view-2', label: 'wolf-back-view-2-2211', subject: 'wolf', view: 'back',
    doc: 'the label is the second wolf back-view try of 22.11 (DECISIONS 2026-11-23 "The wolf\'s front and back views"); every sampled frame is the wolf seen from behind',
    yes: { label: 'wolf-back-view-2-2211', run: 'back2-push', name: 'f01' },
  },
  // ---- PixelLab waves 1 and 2 (Gemini-planned 16-picture themes, one prop or plant per picture) ----
  {
    id: 'pixellab-wave-objects', label: /^pixellab-wave-[12]$/, run: /^(elf-plants|elf-things|dead-plants|dead-things|forage|bushes|market|crafts|street|indoors|water-edge|bay|cave|mountain|ruins-2|farm-things|trees-young|trees-fruit|trees-elf|trees-dead|plants-meadow|stones|props-town|shore|ruins|trees-summer)$/, verb: 'still', view: 'none',
    doc: 'PixelLab wave 1 and 2: each theme run holds 16 (trees 4) single props, plants or stones, one object a picture, checked on a sheet of four per theme; the object differs by picture so the subject stays unknown. The creature themes, the pose themes and the fx runs are left out',
    yes: { label: 'pixellab-wave-2', run: 'market', name: 'market-03' }, no: { label: 'pixellab-wave-2', run: 'big-beasts', name: 'big-beasts-03' },
  },
  { id: 'pixellab-wave-cat-poses', label: 'pixellab-wave-2', run: /^cat-poses$/, subject: 'cat', doc: 'PixelLab wave 2: the cat-poses theme is 16 grey tabby cats in different poses (sheet by eye); verb and view differ by picture', yes: { label: 'pixellab-wave-2', run: 'cat-poses', name: 'cat-poses-03' }, no: { label: 'pixellab-wave-2', run: 'dog-poses', name: 'dog-poses-03' } },
  { id: 'pixellab-wave-dog-poses', label: 'pixellab-wave-2', run: /^dog-poses$/, subject: 'dog', doc: 'PixelLab wave 2: the dog-poses theme is 16 brown dogs in different poses (sheet by eye)', yes: { label: 'pixellab-wave-2', run: 'dog-poses', name: 'dog-poses-03' }, no: { label: 'pixellab-wave-2', run: 'cat-poses', name: 'cat-poses-03' } },
  { id: 'pixellab-wave-fox-poses', label: 'pixellab-wave-2', run: /^two-tailed-fox-poses$/, subject: 'two-tailed-fox', doc: 'PixelLab wave 2: two-tailed-fox-poses is 16 two-tailed foxes in different poses (sheet by eye)', yes: { label: 'pixellab-wave-2', run: 'two-tailed-fox-poses', name: 'two-tailed-fox-poses-03' }, no: { label: 'pixellab-wave-2', run: 'cat-poses', name: 'cat-poses-03' } },
  { id: 'pixellab-wave-odd-cat-poses', label: 'pixellab-wave-2', run: /^odd-cat-poses$/, subject: 'odd-cat', doc: 'PixelLab wave 2: odd-cat-poses is 16 skull-headed cats in different poses (sheet by eye)', yes: { label: 'pixellab-wave-2', run: 'odd-cat-poses', name: 'odd-cat-poses-03' }, no: { label: 'pixellab-wave-2', run: 'cat-poses', name: 'cat-poses-03' } },
  // ---- PixelLab trials 1 to 4 (files named by what they draw; PixelLab's compass names the direction) ----
  {
    id: 'pixellab-trial-objects', label: /^pixellab-trial(-[234])?$/, name: /^(pro-(stalks|patch|ruin|grass|oak|bush)|tile|bush|oak|initB-oak)(-[a-z]+)?-?\d*$/, verb: 'still', view: 'none',
    doc: 'PixelLab trials 1 to 4: the pro-stalks, pro-patch, pro-ruin, pro-grass, pro-oak and pro-bush takes, the tile, bush and oak takes are one object a picture (sheet of four per name, by eye); the pro- prompt draws the object alone',
    yes: { label: 'pixellab-trial-3', run: 'r1', name: 'pro-stalks-03', file: 'pro-stalks-03.png' }, no: { label: 'pixellab-trial-3', run: 'r1', name: 'anim-chop-03', file: 'anim-chop-03.png' },
  },
  {
    id: 'pixellab-trial-human-moves', label: /^pixellab-trial(-[234])?$/, name: /^(anim-chop|sneak-v|anim-sneak|human-group)/, subject: 'human',
    doc: 'PixelLab trials 1 to 4: anim-chop, sneak-vN, anim-sneak and human-groupN are takes of the one man (chopping, creeping, a short group of moves), by sheet',
    yes: { label: 'pixellab-trial-2', run: 'r1', name: 'sneak-v1-03' }, no: { label: 'pixellab-trial-4', run: 'r1', name: 'cat-walk-v1-east-03' },
  },
  {
    id: 'pixellab-trial-chop', label: /^pixellab-trial-[34]$/, name: /^anim-chop/, verb: 'chop',
    doc: 'PixelLab trial 3: anim-chop-N is the man chopping (sheet of four, by eye)',
    yes: { label: 'pixellab-trial-3', run: 'r1', name: 'anim-chop-03' }, no: { label: 'pixellab-trial-3', run: 'r1', name: 'anim-oak-wind-03' },
  },
  {
    id: 'pixellab-trial-cat', label: 'pixellab-trial-4', name: /^(pro-cat|cat|kf-(sit|stand)|sheet-cat)/, subject: 'cat',
    doc: 'PixelLab trial 4: pro-cat-poses, cat-walk, cat-curl, cat-sit, cat-stretch, cat-rot and the kf-sit/kf-stand key-frame jobs are the one grey tabby cat (sheet by eye)',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-curl-v1-south-east-03' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'fox-walk-v1-east-03' },
  },
  {
    id: 'pixellab-trial-fox', label: 'pixellab-trial-4', name: /^(fox)/, subject: 'fox',
    doc: 'PixelLab trial 4: fox-walk and fox-rot are the one red fox (sheet by eye)',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'fox-walk-v1-east-03' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-walk-v1-east-03' },
  },
  {
    id: 'pixellab-trial-4-side', label: 'pixellab-trial-4', name: /(?<!south|north)-(east|west)(-\d+)?$/, view: 'side',
    doc: 'PixelLab\'s own compass: east and west are the creature seen from its side (the same reading as the wolf spritecast rule, tags.ts); trial 4 names every direction take that way',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-walk-v1-east-03' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-walk-v1-south-east-03' },
  },
  {
    id: 'pixellab-trial-4-three-quarter', label: 'pixellab-trial-4', name: /-(south|north)-(east|west)(-\d+)?$/, view: 'three-quarter',
    doc: 'PixelLab\'s own compass: a diagonal (south-east, north-west, ...) is the creature seen three-quarter, as in the wolf spritecast rule (tags.ts)',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-curl-v1-south-east-03' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-walk-v1-east-03' },
  },
  {
    id: 'pixellab-trial-4-front', label: 'pixellab-trial-4', name: /-south(-\d+)?$/, view: 'front',
    doc: 'PixelLab\'s own compass: south is facing the camera (front), as in the wolf spritecast rule (tags.ts)',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-rot-south' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'cat-rot-south-east' },
  },
  {
    id: 'pixellab-trial-4-back', label: 'pixellab-trial-4', name: /-north(-\d+)?$/, view: 'back',
    doc: 'PixelLab\'s own compass: north is facing away from the camera (back), as in the wolf spritecast rule (tags.ts)',
    yes: { label: 'pixellab-trial-4', run: 'r12', name: 'fox-rot-north' }, no: { label: 'pixellab-trial-4', run: 'r12', name: 'fox-rot-north-east' },
  },
  // ---- the rich opening's Codex frames ----
  {
    id: 'codex-rich-opening-human', label: 'codex-rich-opening', run: /^raw$/, name: /^(?!.*meadow)/, subject: 'human',
    doc: 'codex-rich-opening raw frames: 48 of 48 sampled on the label\'s sheet are the one top-down human figure in a tan coat and red scarf (the meadow ground tiles are named meadow and left out); the angle changes frame to frame, so the view and verb stay unknown',
    yes: { label: 'codex-rich-opening', run: 'raw', name: 'f01' }, no: { label: 'codex-rich-opening', run: 'raw', name: 'meadow-a' },
  },
];
