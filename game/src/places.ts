/** What stands where: read from the bundle, shared by the world and the menus. */
import { inRect, placeName, regionAt, type Bundle, type Slot } from '@game/kernel';

import { ECHOES } from './lore';

export interface PlaceInfo {
  id: string;
  title: string;
  creator: string;
  ai_tools?: string[];
  kind: 'resource' | 'treasure' | 'npc' | 'restore';
}

/** The content that fills a slot, if any. Only one extension is active per slot. */
export function slotContent(b: Bundle, slotId: string): PlaceInfo | undefined {
  const pick = (kind: PlaceInfo['kind'], list: Record<string, { id: string; title: string; creator: string; ai_tools?: string[]; place: { slot: string } }>) => {
    const found = Object.values(list).find((d) => d.place.slot === slotId);
    return found ? { id: found.id, title: found.title, creator: found.creator, ai_tools: found.ai_tools, kind } : undefined;
  };
  return (
    pick('resource', b.resources) ??
    pick('treasure', b.treasures) ??
    pick('npc', b.npcs) ??
    pick('restore', b.restores)
  );
}

/**
 * A townsperson's place that nobody fills yet: nothing stands there, so it shows no name, takes no press and puts no pin on
 * the map. A reserved corner (the player's stall, the ember camp) is not waiting for a townsperson and keeps what it has.
 */
export const isVacantPost = (b: Bundle, slot: Slot): boolean => slot.kind === 'npc' && slot.reserved === undefined && slotContent(b, slot.id) === undefined;

/** Slots that show nothing for now, with the reason: their houses get a use in the owner's talk (the manager, 20.12). The name over a building (building-names.ts), the chart (mapPlaceLabel) and the button and box of an empty place (emptyPlaceWords) ask this list. Take a slot off this list when its use is decided. */
export const NAME_HELD: Readonly<Record<string, string>> = {
  'core/town-edge': 'its two houses have no decided use yet; nothing is shown, its label "Ruined house" included',
};

/**
 * What an empty place says when it is faced and pressed, in both games: the button's words, the title of the box and the lines it may show (the box picks one). A held place (NAME_HELD) says
 * neither its label nor the mist's, and nothing of cracked walls or of a restoration to come: whole houses stand there in clear air.
 */
export function emptyPlaceWords(slot: Slot | undefined): { look: string; title: string; echoes: readonly string[]; held: boolean } {
  const held = slot !== undefined && NAME_HELD[slot.id] !== undefined;
  const label = held ? undefined : slot?.label;
  return { look: held ? 'Look at this place' : `Look at the ${label ?? 'mist'}`, title: label ?? 'An empty place', echoes: held ? [ECHOES[1]] : ECHOES, held };
}

/** Slots nothing fills yet: fog, and a sign that invites a creator. */
export function emptySlots(b: Bundle): Slot[] {
  const paintedTrees = new Set(Object.values(b.resources).flatMap((r) => r.painted ? r.place.scatter ?? [] : []));
  return b.map.slots.filter((s) => s.kind !== 'camp' && s.kind !== 'area' && !paintedTrees.has(s.id) && !slotContent(b, s.id));
}

/** The map is revealed in 8x8-tile chunks: an area a walk can take in, never a tile. */
export const MAP_CHUNK = 8;

/** The town's free corner, where a player's stall can stand beside the trader. */
export const STALL_SLOT = 'core/town-corner';

export interface MapPlace {
  id: string;
  label?: string;
  kind: Slot['kind'];
  /** slot centre, in tiles */
  x: number;
  y: number;
  current: boolean;
  stall: boolean;
}

/** The square of the chart a tile is in. `first`: the row the squares are counted from (map-shift.ts `firstRow`). */
export function chunkKey(x: number, y: number, first = 0): string {
  return `${Math.floor(x / MAP_CHUNK)},${Math.floor((y - first) / MAP_CHUNK)}`;
}

/**
 * A place's name on the map: the slot's own label, or the content's title for a
 * place. People and plain ground stay unnamed unless the map names them, so a
 * trader is not a landmark. A held name (NAME_HELD) is not on the chart either: the place keeps its mark there, without a name.
 */
export function mapPlaceLabel(b: Bundle, slot: Slot): string | undefined {
  if (isVacantPost(b, slot) || NAME_HELD[slot.id] !== undefined) return undefined;
  if (slot.label) return slot.label;
  if (slot.kind === 'resource' || slot.kind === 'npc') return undefined;
  return slotContent(b, slot.id)?.title;
}

/**
 * What the chart may show: slots the player has entered. A resource slot with
 * no name is ground, not a place; a person is met, not a landmark.
 */
export function mapPlaces(b: Bundle, seen: ReadonlySet<string>, at: readonly [number, number], stall?: string): MapPlace[] {
  const out: MapPlace[] = [];
  for (const slot of b.map.slots) {
    if (!seen.has(slot.id)) continue;
    const label = mapPlaceLabel(b, slot);
    if (label === undefined && (slot.kind === 'resource' || slot.kind === 'npc')) continue;
    out.push({
      id: slot.id,
      label,
      kind: slot.kind,
      x: slot.x + slot.w / 2,
      y: slot.y + slot.h / 2,
      current: inRect(at[0], at[1], slot),
      stall: slot.id === stall,
    });
  }
  return out;
}

/** True when the player stands on the town's free corner, where a stall may stand. */
export function canPlaceStall(b: Bundle, at: readonly [number, number]): boolean {
  const slot = b.map.slots.find((s) => s.id === STALL_SLOT);
  return slot !== undefined && inRect(at[0], at[1], slot) && slotContent(b, slot.id) === undefined;
}

export const PLACE_KIND: Record<Slot['kind'], string> = {
  area: 'Place',
  ruin: 'Ruin',
  npc: 'Landmark',
  building: 'Building',
  restore: 'Crossing',
  camp: 'Camp',
  resource: 'Ground',
};

/** Eight-point direction from one tile to another, in words a walk can use. */
export function directionOf(from: readonly [number, number], to: readonly [number, number]): string {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) return 'Beside you';
  const ns = dy < 0 ? 'north' : 'south';
  const ew = dx < 0 ? 'west' : 'east';
  if (Math.abs(dx) <= 2) return ns;
  if (Math.abs(dy) <= 2) return ew;
  return `${ns}-${ew}`;
}

/** What the local save carries for the map; a server session has no such fields yet. */
export interface LocalMapState {
  seen: ReadonlySet<string>;
  seenChunks: ReadonlySet<string>;
  stall?: string;
}

/** The map's local state, when the session is the one that keeps a save. */
export function localMapState(s: unknown): LocalMapState | undefined {
  const m = s as Partial<LocalMapState>;
  return m.seen instanceof Set && m.seenChunks instanceof Set
    ? { seen: m.seen, seenChunks: m.seenChunks, stall: typeof m.stall === 'string' ? m.stall : undefined }
    : undefined;
}

/** The line about the stall by the chart: nothing until the player has a stall or has found the corner one can stand on. */
export function stallNote(local: LocalMapState | undefined): string {
  if (local?.stall) return 'Your stall · the empty corner';
  return local?.seen.has(STALL_SLOT) ? 'No stall placed' : '';
}

/** A region of the map on the chart: its whole rect, and a name only once the player has entered it (G66). */
export interface MapRegion {
  /** the place id, `${map.id}/${region.id}` */
  id: string;
  /** undefined until entered: the chart shows where a region lies, never what it is called */
  title?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  current: boolean;
}

/** Every region of the map in map order, named only where the player's seen list holds it. */
export function mapRegions(b: Bundle, seen: readonly string[] | undefined, at: readonly [number, number]): MapRegion[] {
  const known = new Set(seen);
  const here = regionAt(b.map, at[0], at[1]);
  return (b.map.regions ?? []).map((region) => {
    const id = `${b.map.id}/${region.id}`;
    return { id, title: known.has(id) ? placeName(b.map, id) : undefined, x: region.x, y: region.y, w: region.w, h: region.h, current: here === region };
  });
}
