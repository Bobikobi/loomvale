/**
 * Buildings name themselves (public #1517, the owner 19.12): no sign at a building. Come near and its name shows over it, goes when she steps away; press it and a card opens
 * with the name, a short description and one quiet bottom line, "Built by <the name the maker set in their profile>". Pure: the scene and the panel read these.
 *
 * Where the data is: the map's slots (`content/core/map.json` map.slots) carry `kind`, `label`, `description` and the footprint; `slotContent` (places.ts) names the extension that fills
 * a slot and its creator; the creator's chosen name is `profile.name` in `bundle.creators`. A slot with no extension is the core map's own and is built by the map's creator.
 */
import type { Bundle, Slot } from '@game/kernel';

import { isVacantPost, slotContent } from './places';

/** The slot kinds that stand as a building: a house, a stall, the bridge and the arch (houses and stalls are `npc` and `building`, the bridge and the arch `restore`). */
export const BUILDING_KINDS: readonly Slot['kind'][] = ['npc', 'building', 'restore'];

/** Slots that show nothing for now, with the reason: their houses get a use in the owner's talk (the manager, 20.12). Take a slot off this list when its use is decided. */
export const NAME_HELD: Readonly<Record<string, string>> = {
  'core/town-edge': 'its two houses have no decided use yet; nothing is shown, its label "Ruined house" included',
};

/**
 * A slot that is not a building (a resource, a camp, an area) and that a creator other than core filled: nobody loses their credit (the manager, 20.12). Nothing floats over it; a press on its
 * ground opens the same card, with "Built by" at the bottom. Undefined for a building (it has its name already), a core slot or an empty one.
 */
export function creditCard(b: Bundle, slotId: string): BuildingCard | undefined {
  const slot = b.map.slots.find((s) => s.id === slotId);
  if (!slot || BUILDING_KINDS.includes(slot.kind) || slot.reserved !== undefined) return undefined;
  const content = slotContent(b, slot.id);
  const name = nameOf(b, slot);
  if (!content || !name || (content.creator ?? 'core') === 'core') return undefined;
  const card: BuildingCard = { title: name, builtBy: `Built by ${makerName(b, slot)}` };
  if (slot.description) card.description = slot.description;
  return card;
}

/** Her name shows from this many tiles off a building's footprint (a tile inside it is 0). */
export const NEAR_TILES = 3;
/** And it stays until she is farther than this, so it does not flicker on the edge. */
export const FAR_TILES = 4;

export interface NamedBuilding {
  slot: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BuildingCard {
  title: string;
  /** the slot's own words, if it has any */
  description?: string;
  /** the one bottom line */
  builtBy: string;
}

/** The name of a slot: its own label, else the title of what fills it. A townsperson's place nobody fills has none. */
export function nameOf(b: Bundle, slot: Slot): string | undefined {
  if (isVacantPost(b, slot)) return undefined;
  return slot.label ?? slotContent(b, slot.id)?.title;
}

/** A slot nobody has put a name on, or a corner reserved for later, is not named. */
export const isNamedBuilding = (b: Bundle, slot: Slot): boolean => BUILDING_KINDS.includes(slot.kind) && slot.reserved === undefined && NAME_HELD[slot.id] === undefined && nameOf(b, slot) !== undefined;

/** Every building that shows a name, in the map's order. */
export function namedBuildings(b: Bundle): NamedBuilding[] {
  return b.map.slots.filter((s) => isNamedBuilding(b, s)).map((s) => ({ slot: s.id, name: nameOf(b, s)!, x: s.x, y: s.y, w: s.w, h: s.h }));
}

/** The building slots with no name to show today, and why: nothing is invented for them. */
export function unnamedBuildings(b: Bundle): { slot: string; kind: Slot['kind']; why: string }[] {
  return b.map.slots
    .filter((s) => BUILDING_KINDS.includes(s.kind) && !isNamedBuilding(b, s))
    .map((s) => ({ slot: s.id, kind: s.kind, why: s.reserved !== undefined ? `reserved: ${s.reserved}` : (NAME_HELD[s.id] !== undefined ? `held: ${NAME_HELD[s.id]}` : (isVacantPost(b, s) ? 'vacant: no townsperson stands there yet' : 'no label and nothing fills it')) }));
}

/** Tiles between a tile and a building's footprint, the longer of the two axes; 0 inside it. */
export function tilesFrom(pos: readonly [number, number], r: Pick<NamedBuilding, 'x' | 'y' | 'w' | 'h'>): number {
  const dx = Math.max(r.x - pos[0], 0, pos[0] - (r.x + r.w - 1));
  const dy = Math.max(r.y - pos[1], 0, pos[1] - (r.y + r.h - 1));
  return Math.max(dx, dy);
}

/**
 * The building whose name shows for a tile, or undefined. The nearest within `NEAR_TILES` shows; the one already showing (`shown`) stays while she is within `FAR_TILES`.
 * Equal distances go to the first in the list.
 */
export function nameShownAt(pos: readonly [number, number], buildings: readonly NamedBuilding[], shown?: string): string | undefined {
  let best: { slot: string; gap: number } | undefined;
  for (const bd of buildings) {
    const gap = tilesFrom(pos, bd);
    if (gap > NEAR_TILES) continue;
    if (!best || gap < best.gap) best = { slot: bd.slot, gap };
  }
  if (best) return best.slot;
  const keep = buildings.find((bd) => bd.slot === shown);
  return keep && tilesFrom(pos, keep) <= FAR_TILES ? keep.slot : undefined;
}

/** The name the maker set in their profile, else the handle. */
export function makerName(b: Bundle, slot: Slot): string {
  const handle = slotContent(b, slot.id)?.creator ?? 'core';
  return b.creators[handle]?.name ?? handle;
}

/** The card a press opens: the name, the words, the bottom line. Undefined for a slot that shows no name. */
export function buildingCard(b: Bundle, slotId: string): BuildingCard | undefined {
  const slot = b.map.slots.find((s) => s.id === slotId);
  if (!slot || !isNamedBuilding(b, slot)) return undefined;
  const card: BuildingCard = { title: nameOf(b, slot)!, builtBy: `Built by ${makerName(b, slot)}` };
  if (slot.description) card.description = slot.description;
  return card;
}
