/**
 * Where the main task points right now: the tiles the world scene marks with a glint, so the
 * next place to go reads from the map itself (G28, onboarding research phase 2). Pure, so the
 * rule can be tested without a scene.
 */
import {
  type Action, type Bundle, type PublicState, type Rect, type Tile,
  awakeHuntTick, campTile, carcassGone, findSlot, hourOf, isNight, npcTile, packsAt,
  FULL_POWER, nodeYield, seatOf, snareAt, spotOpen, stonePrey, valleyDay,
} from '@game/kernel';

import { homeNow } from './home-hours';
import { activeQuests, questSteps, readyToHandIn } from './text';

export interface Target {
  /** tile coordinates; a slot gives its centre tile on its bottom row */
  x: number;
  y: number;
  /** the height of what stands there, in pixels, so the glint rises from its top */
  h: number;
}

/** A sprite's height in world units (its frame's height over its density), or a default when the bundle lacks it. */
export function heightOf(b: Bundle, ref: string | undefined, fallback: number): number {
  const info = ref ? b.sprites[ref] : undefined;
  return info ? info.h / info.density : fallback;
}

/** At most this many, the nearest to the player first: a resource with many nodes must not fill the valley with sparks. */
export const MAX_TARGETS = 6;

interface HuntTarget {
  label: string;
  tile: Tile;
  action: Action;
}

export function huntingAt(b: Bundle, s: PublicState, tick: number, at: Tile, tile: Tile): HuntTarget | undefined {
  const carcass = s.player.carcasses?.find((c) => c.at[0] === tile[0] && c.at[1] === tile[1] && !carcassGone(b, c, awakeHuntTick(s, tick)));
  if (carcass) return { label: 'Dress carcass', tile, action: { t: 'dress', carcass: carcass.id, at } };
  const snare = snareAt(s, tile);
  if (snare && snare.checkedDay !== valleyDay(b, tick)) {
    return { label: 'Check snare', tile, action: { t: 'check_snare', tile, at } };
  }
}

/**
 * The pack a fall left on this tile (G33, G81; kernel 0.43): "Take your pack", while its game day lasts. The kernel decides the
 * reach (the tile or the next) and what the bag takes; the target only names the pack.
 */
export function packAt(s: PublicState, tick: number, at: Tile, tile: Tile): HuntTarget | undefined {
  const pack = packsAt(s, tick).find((k) => k.at[0] === tile[0] && k.at[1] === tile[1]);
  if (pack) return { label: 'Take your pack', tile, action: { t: 'takepack', pack: pack.id, at } };
}

/** An animal the world shows: its spot and the tile it stands on now (scenes/wildlife.ts `shown`). */
export interface StandingAnimal {
  spot: number;
  tile: Tile;
}

/**
 * The nearest small game a stone reaches. With the stepped animals (`animals`, public #916) it points at an animal where it stands
 * now and the take names that tile; without them (the 3D door) at the spots the animals live at (`seatOf`).
 */
export function huntingNearby(b: Bundle, s: PublicState, tick: number, at: Tile, animals?: readonly StandingAnimal[]): HuntTarget | undefined {
  if ((s.player.bag[b.params.hunt.throw_item] ?? 0) === 0) return undefined;
  let target: HuntTarget | undefined;
  let nearest = Infinity;
  const standing: readonly StandingAnimal[] = animals ?? (b.map.creatures?.spots ?? []).map((spot, i) => {
    const seat = seatOf(b, s, i) ?? spot;
    return { spot: i, tile: [seat.x, seat.y] };
  });
  for (const { spot: index, tile } of standing) {
    const distance = (at[0] - tile[0]) ** 2 + (at[1] - tile[1]) ** 2;
    if (distance >= nearest || !stonePrey(b, s, tick, index, at, animals ? tile : undefined)) continue;
    nearest = distance;
    const stands: Tile = [tile[0], tile[1]];
    const throwAt = { t: 'throw' as const, at, aim: stands, kind: b.params.hunt.throw_item, power: FULL_POWER, prey: index };
    target = { label: 'Throw stone', tile: stands, action: animals ? { ...throwAt, stands } : throwAt };
  }
  return target;
}

/** Where rooms are available, finished work follows its giver to their door while they are home. */
export function questTargets(b: Bundle, s: PublicState, tick: number, rooms = false): Target[] {
  const main = activeQuests(b, s)[0];
  if (!main) return [];
  const q = b.quests[main]!;
  if (readyToHandIn(b, s, main, tick) && q.giver) {
    const door = rooms && homeNow(b, s, q.giver, tick) ? b.npcs[q.giver]?.home?.door : undefined;
    const t = door ?? npcTile(b, q.giver);
    return t ? [{ x: t[0], y: t[1], h: heightOf(b, b.npcs[q.giver]?.sprite, 24) }] : [];
  }
  const i = questSteps(b, s, main, tick).findIndex((st) => !st.done);
  const st = i >= 0 ? q.steps[i] : undefined;
  if (!st) return [];
  switch (st.kind) {
    case 'bring':
      return nearest(s, nodesGiving(b, s, tick, st.item));
    case 'restore': {
      const r = b.restores[st.restore];
      return r ? slotTarget(b, r.place.slot) : [];
    }
    case 'build': {
      const c = b.camps[st.camp];
      const t = c ? campTile(b, c.slot) : undefined;
      return t ? [{ x: t[0], y: t[1], h: 16 }] : [];
    }
    case 'visit':
      return slotTarget(b, st.slot);
    case 'riddle':
      return litAnswer(b, s, tick, st);
    case 'tend': {
      // the fire to keep: its own prop, wherever the map puts it
      const p = b.map.props.find((prop) => prop.fire === true && prop.id === st.fire);
      return p ? [{ x: p.x, y: p.y + p.h - 1, h: heightOf(b, p.sprite, 16) }] : [];
    }
    default:
      // a find is found by its clue (sparks over the bushes would answer it for the player),
      // and a recipe is in the journal
      return [];
  }
}

type RiddleStep = Extract<Bundle['quests'][string]['steps'][number], { kind: 'riddle' }>;

/**
 * A riddle is the player's to solve by day. When its hour comes, a prop the riddle
 * cites that stands next to the answer lights it, the way a lantern lights the
 * ground below it: a dig answer from dusk (19:00) to dawn, a night visit at night.
 */
function litAnswer(b: Bundle, s: PublicState, tick: number, st: RiddleStep): Target[] {
  const props = b.map.props.filter((p) => p.id !== undefined && st.props.includes(p.id));
  const lit = (r: Rect): boolean => props.some((p) => p.x <= r.x + r.w && r.x <= p.x + p.w && p.y <= r.y + r.h && r.y <= p.y + p.h);
  const a = st.answer;
  if (a.kind === 'dig') {
    const hour = hourOf(b, tick);
    if (hour < 19 && hour >= 5) return [];
    const spots: Target[] = [];
    for (const [id, inst] of Object.entries(b.instances)) {
      if (inst.kind !== 'treasure' || inst.source !== a.treasure) continue;
      if (!spotOpen(b, s, id) || (s.nodes[id]?.readyAt ?? 0) > tick || !lit({ x: inst.x, y: inst.y, w: 1, h: 1 })) continue;
      spots.push({ x: inst.x, y: inst.y, h: 16 });
    }
    return nearest(s, spots);
  }
  if (a.at !== 'night' || !isNight(b, tick)) return [];
  const slot = findSlot(b.map, a.slot);
  return slot && lit(slot) ? slotTarget(b, a.slot) : [];
}

type Supply = { id: string; x: number; y: number; resource: Bundle['resources'][string] };
const supplies = new WeakMap<Bundle, Map<string, [Supply[], Supply[], Supply[]]>>();

/** Prefer the map's original sources for a quest. The added valley trees are the last available source. */
function nodesGiving(b: Bundle, s: PublicState, tick: number, item: string): Target[] {
  let byItem = supplies.get(b);
  if (!byItem) {
    byItem = new Map();
    for (const [id, inst] of Object.entries(b.instances)) {
      const r = inst.kind === 'resource' ? b.resources[inst.source] : undefined;
      if (!r) continue;
      let groups = byItem.get(r.output);
      if (!groups) byItem.set(r.output, (groups = [[], [], []]));
      const [ordinary, original, extra] = groups;
      const list = !r.painted ? ordinary : inst.source.startsWith('core/painted-valley-') ? extra : original;
      list.push({ id, x: inst.x, y: inst.y, resource: r });
    }
    supplies.set(b, byItem);
  }
  const out: Target[] = [];
  const groups = byItem.get(item);
  if (!groups) return out;
  for (const group of groups) {
    for (const { id, x, y, resource } of group) {
      if (nodeYield(resource, s.nodes[id], tick)) out.push({ x, y, h: heightOf(b, resource.sprite, 16) });
    }
    if (out.length) break;
  }
  return out;
}

function nearest(s: PublicState, targets: Target[]): Target[] {
  const [px, py] = s.player.at;
  const d = (t: Target): number => Math.abs(t.x - px) + Math.abs(t.y - py);
  return targets.sort((a, c) => d(a) - d(c) || a.y - c.y || a.x - c.x).slice(0, MAX_TARGETS);
}

function slotTarget(b: Bundle, slot: string): Target[] {
  const sl = findSlot(b.map, slot);
  return sl ? [{ x: sl.x + Math.floor(sl.w / 2), y: sl.y + sl.h - 1, h: 16 }] : [];
}
