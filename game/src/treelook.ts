/**
 * How the skill tree screen looks, worked out from the kernel's state and the content (public #920): which scene stands behind the tree
 * for a race, whether a node is lit, open or dim, how much of its school is built, where the closed combat spokes go. Pure, so it is
 * tested without a page; the screen (ui/tree.ts) only draws what these say.
 */
import type { Bundle } from '@game/kernel';
import { COMBAT_SPOKES, SCHOOL_NODES } from './treeplanned';

/** The scenes the tree screen's picture store holds (game/painted/skill-tree-scenes.json), the scene folder's id. */
export const TREE_SCENES_ID = 'skill-tree-scenes';
/** Where its pictures are read from: the folder beside the page the painted valley's are (`PAINTED_BASE`, game/src/painted.ts), kept here so the tree screen does not pull the valley's code in. */
export const TREE_SCENES_BASE = `painted/${TREE_SCENES_ID}`;

/**
 * The race's own world behind its tree (the owner's pick of 28.11, hub answer `skill-tree-motion`): the human's weaver's hall (B), the
 * elf's valley at dusk (A), the skeleton's world of the dead (D, by elimination first, then confirmed by the owner on 29.11, hub answer `skill-tree-scene-0535`). Scene C is a
 * spare and is not wired. A race with no scene gets the plain tree.
 */
export const RACE_SCENES: Readonly<Record<string, string>> = { 'core/human': 'B', 'core/elf': 'A', 'core/skeleton': 'D' };

export function sceneFor(race: string): string | undefined {
  return RACE_SCENES[race];
}

/**
 * The scale of a node's item picture (16 px at scale 1, drawn from the 64 px art). The longest pictures reach 0.69 of their side
 * from the middle, so a 24 px one stays inside the ring from a 38 px node (a small node at zoom 1) and a 32 px one from 47 px (a major one).
 */
export function iconScale(size: number): number {
  return size >= 47 ? 2 : size >= 38 ? 1.5 : size >= 22 ? 1 : 0;
}

/** Where a school's medallion stands on its wing's axis, how big it is, how far a combat spoke and a fading trunk reach: in steps (treelayout.ts), between the centre (1.1) and the first nodes (2.4). */
export const HUB_AT = 1.62;
export const HUB_RADIUS = 0.24;
export const SPOKE_LENGTH = 3.2;
export const TRUNK_FADE = 3.4;

export type NodeState = 'learned' | 'open' | 'locked';
/** What the picture shows of a node: learned is lit, one that can be learned now is open (ringed), the rest is dim. */
export type NodeLook = 'lit' | 'open' | 'dim';

/** A node's state from what the player has learned: the same rule the kernel reads (every need learned). */
export function nodeState(key: string, needs: readonly string[], learned: ReadonlySet<string>): NodeState {
  return learned.has(key) ? 'learned' : needs.every((k) => learned.has(k)) ? 'open' : 'locked';
}

export function lookOf(state: NodeState): NodeLook {
  return state === 'learned' ? 'lit' : state === 'open' ? 'open' : 'dim';
}

export interface SchoolArc {
  /** the nodes the school's file holds */
  built: number;
  /** the size it grows to at the first full catalogue (treeplanned.ts) */
  planned: number;
  /** built over planned, from 0 to 1: the lit part of the arc round the school's medallion */
  share: number;
  /** how many of the built nodes this player has learned */
  learned: number;
}

/** The arc of a school: its built nodes over the design's size, counted from its file, never typed. */
export function schoolArc(b: Bundle, school: string, learned: ReadonlySet<string>): SchoolArc {
  const def = b.schools?.[school];
  const built = def?.nodes.length ?? 0;
  const mine = def ? def.nodes.filter((n) => learned.has(`${school}/${n.id}`)).length : 0;
  return { built, planned: SCHOOL_NODES, share: Math.min(1, built / SCHOOL_NODES), learned: mine };
}

/**
 * The directions of the closed combat spokes, in degrees clockwise from the right: in the gaps between the wings, spread as evenly as
 * the wings allow (one gap in every `wings / spokes`). With fewer wings than spokes, the spokes stand an even turn apart.
 */
export function spokeAngles(wingAngles: readonly number[], spokes: number = COMBAT_SPOKES.length): number[] {
  const sorted = [...wingAngles].map((a) => ((a % 360) + 360) % 360).sort((x, y) => x - y);
  if (sorted.length < spokes) return Array.from({ length: spokes }, (_, i) => ((90 + (i * 360) / spokes) % 360));
  const gaps = sorted.map((a, i) => {
    const next = sorted[(i + 1) % sorted.length]! + (i + 1 === sorted.length ? 360 : 0);
    return { mid: ((a + next) / 2) % 360, size: next - a };
  });
  const out: number[] = [];
  for (let i = 0; i < spokes; i++) out.push(gaps[Math.floor((i * gaps.length) / spokes)]!.mid);
  return out;
}
