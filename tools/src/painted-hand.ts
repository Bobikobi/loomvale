/**
 * One hand on a painted land. A kit piece is another hand's work beside the painting: every one that is
 * placed on the valley is either drawn from the painting itself (`game/painted/valley-v1.cuts.json`, or cut into the kit from it), or was judged by eye at 1:1 beside its painted twin and named here.
 * What was found foreign, or was never judged, waits in `WAITING`. That list only shrinks: a piece whose painted drawing lands takes its name off, and a new piece may not join it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { DIG_SPOT_SPRITE } from '../../game/src/config';
import { drawingsOf, emptiesOf } from '../../game/src/nodedrawing';
import type { CutsData } from '../../game/src/painted-cuts-core';
import type { Rests } from '../../game/src/painted-rests';
import { REPO_ROOT, type Issue } from './load';

const CUTS = 'game/painted/valley-v1.cuts.json';
/** the map's props the painting draws itself (`stands`): no kit picture is drawn for one (game/src/painted-rests.ts) */
const RESTS = 'game/painted/valley-v1.rests.json';
const BASE = 'core/base-kit:';

/** Kept as they are: the twin each was judged beside, and the day. */
export const JUDGED: Readonly<Record<string, { twin: string; on: string }>> = {
  'core/base-kit:props/standing_stone': { twin: 'the painted boulders of the heath', on: '2026-12-22' },
  'core/base-kit:props/sign_town': { twin: 'the hanging sign of the painted town, the piece it was cut from (docs/art/reuse/town-sign)', on: '2026-12-22' },
  'core/base-kit:props/sign_town_board': { twin: 'the hanging sign of the painted town, the piece it was cut from (docs/art/reuse/town-sign)', on: '2026-12-22' },
  'core/base-kit:props/lantern_post_stone': { twin: 'the painted columns and the old shaft beside the arch, by day and at 22:00', on: '2026-12-22' },
  'core/base-kit:props/lantern_post_stone_b': { twin: 'the painted columns and the ring of stones at the arch, by day and at 22:00', on: '2026-12-22' },
  'core/base-kit:props/dead_tree': { twin: "the living trunks at the wood's edge (35,3), by day and at 22:00; its dark wood is the owner's pick of 06.12, and the painting's own bare tree is paler than they are", on: '2026-12-22' },
  'core/base-kit:props/tree_oak_b': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/tree_oak_c': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/tree_oak_d': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/tree_oak_e': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/tree_oak_f': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/tree_oak_g': { twin: 'the grown oak itself, whose crown and trunk it keeps to the pixel: only its roots were judged', on: '2026-12-25' },
  'core/base-kit:props/oak_stump': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_b': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_c': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_d': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_e': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_f': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/oak_stump_g': { twin: 'the standing oak whose foot and roots it is, to the pixel', on: '2026-12-25' },
  'core/base-kit:props/town_fire_low_cold': { twin: "the town's painted wall and paving, by day and at 22:00; the drawing is the owner's answer of 21.12", on: '2026-12-22' },
  'ceosisrael/kit:props/fig_tree': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
  'ceosisrael/kit:props/fig_tree_b': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
  'ceosisrael/kit:props/fig_tree_c': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
  'ceosisrael/kit:props/fig_tree_empty': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
  'ceosisrael/kit:props/fig_tree_empty_b': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
  'ceosisrael/kit:props/fig_tree_empty_c': { twin: 'the painted round tree at the glade\'s edge, by day', on: '2026-12-23' },
};

/** Waiting for the painting's own drawing, each with why it still waits. All of 2026-12-22; no name may be added. */
export const WAITING: Readonly<Record<string, string>> = {
  'core/base-kit:props/tree_oak': 'foreign: a near-black ring, flat leaves; its painted oaks are cut',
  'core/base-kit:props/young_tree': 'a stage of the oak, goes with it',
  'core/base-kit:props/sapling': 'a stage of the oak, goes with it',
  'core/base-kit:props/broken_statue': 'foreign, and the painting holds no statue',
  'core/base-kit:props/lantern_post_stone_c': 'foreign: its foot is drawn corner-on and its shaft is all fine cracks; the painted columns stand square-on',
  'core/base-kit:props/log_fallen': 'foreign: a black ring, flat planks',
  'core/base-kit:props/rock_stones': 'foreign: flat grey, a dark ring',
  'core/base-kit:props/hazard_pit': 'foreign, and the painting holds no pit',
  'core/base-kit:props/grass_tall': 'foreign: dark hard blades',
  'core/base-kit:props/mushroom_patch': 'foreign: a coarser grid',
  'core/base-kit:props/dig_spot': 'foreign: dark, a hard edge',
  'core/base-kit:items/stone': 'foreign: flat blue-grey, a dark ring; #1671 gives it the painting\'s colours on the ground, in the lift and carry clips and in the air, then it is judged again',
  'core/base-kit:items/stone_small': 'foreign: flat blue-grey, a dark ring; #1671 gives it the painting\'s colours on the ground, in the hand and in a pack (the bag\'s icon keeps the kit\'s), then it is judged again',
  'core/base-kit:props/rock_mossy': 'foreign: blue stone, a dark ring',
  'core/base-kit:props/log_mossy': 'foreign, milder: a black ring',
  'core/base-kit:props/herb_plant': 'foreign: grey-violet, a dark ring',
  'core/base-kit:props/fallen_branches': 'foreign: jagged black',
  'core/base-kit:props/campfire_unlit': 'foreign: blue-grey stones; the painting holds a ring of pale ones',
  'core/base-kit:props/crossing_mark': 'nothing of it is seen at noon; not judged by night',
  'core/base-kit:props/hazard_wolf': 'not judged yet',
};

/** Every kit picture that stands on the land, with where the first one stands: the props but the ones the painting holds itself (`held`, by id), each node in all its stages, the
 * spots to dig and the loose stones. */
export function placedRefs(b: Pick<Bundle, 'map' | 'instances' | 'resources'> & Partial<Pick<Bundle, 'params' | 'treasures'>>, held: ReadonlySet<string> = new Set()): Map<string, string> {
  const out = new Map<string, string>();
  const add = (ref: string | undefined, at: string): void => void (ref !== undefined && !out.has(ref) && out.set(ref, at));
  b.map.props.forEach((p, i) => {
    if (p.id === undefined || !held.has(p.id)) add(p.sprite, `map.props.${i} at (${p.x}, ${p.y})`);
  });
  for (const [id, i] of Object.entries(b.instances)) {
    const r = i.kind === 'resource' ? b.resources[i.source] : undefined;
    if (r) for (const ref of [...drawingsOf(r), ...emptiesOf(r), ...(r.growth ?? [])]) add(ref, `${id} at (${i.x}, ${i.y})`);
    if (i.kind === 'treasure' && b.treasures?.[i.source]?.tool !== undefined) add(DIG_SPOT_SPRITE, `${id} at (${i.x}, ${i.y})`);
  }
  for (const s of b.map.stones?.spots ?? []) add(b.params?.liftables[s.kind]?.sprite, `a loose stone at (${s.x}, ${s.y})`);
  return out;
}

export function handIssues(placed: ReadonlyMap<string, string>, cut: ReadonlySet<string>, judged: Readonly<Record<string, unknown>> = JUDGED, waiting: Readonly<Record<string, string>> = WAITING): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string): void => void issues.push({ file: 'tools/src/painted-hand.ts', where, message, level: 'error' });
  for (const [ref, at] of placed) {
    if (cut.has(ref) || ref in judged || ref in waiting) continue;
    err(ref, `stands on the painted valley (${at}) with neither a drawing of the painting's own (${CUTS}) nor a row that says it was judged beside its painted twin. Cut it from the painting (docs/art/reuse/kit-hand/pack.py), or judge it at 1:1 and name the twin and the day in JUDGED`);
  }
  for (const ref of Object.keys(judged)) {
    if (cut.has(ref)) err(ref, 'has its painted drawing now: take its row off JUDGED');
    else if (!placed.has(ref)) err(ref, 'stands nowhere on the valley any more: take its row off JUDGED');
  }
  for (const ref of Object.keys(waiting)) {
    if (cut.has(ref)) err(ref, 'has its painted drawing now: take its name off WAITING');
    else if (ref in judged) err(ref, 'is judged and waits: take its name off WAITING');
    else if (!placed.has(ref)) err(ref, 'stands nowhere on the valley any more: take its name off WAITING');
  }
  return issues;
}

/** The kit refs the valley's painting draws itself. */
export function cutRefs(root = REPO_ROOT): Set<string> {
  const file = join(root, CUTS);
  if (!existsSync(file)) return new Set();
  return new Set(Object.keys((JSON.parse(readFileSync(file, 'utf8')) as CutsData).kinds).map((k) => BASE + k));
}

/** The ids of the map's props the valley's painting holds itself. */
export function heldProps(root = REPO_ROOT): Set<string> {
  const file = join(root, RESTS);
  if (!existsSync(file)) return new Set();
  return new Set(Object.keys((JSON.parse(readFileSync(file, 'utf8')) as Pick<Rests, 'stands'>).stands ?? {}));
}

export const checkPaintedHand = (b: Bundle): Issue[] => handIssues(placedRefs(b, heldProps()), cutRefs());
