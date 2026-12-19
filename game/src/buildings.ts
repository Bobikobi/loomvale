/**
 * Buildings name themselves (public #1517, the owner 19.12.2026): no sign stands at a building. Come near and its name shows above it; press it and a small card
 * opens with the name and a few words. The name is the slot's own label, else the title of what fills it; the words are the slot's `description` in the map. The card ends with a quiet "Built by <name>" when a maker is in the data; makers stay in Menu > Credits too.
 */
import { inRect, type Bundle, type Slot } from '@game/kernel';
import { slotContent } from './places';

export interface Building {
  slot: Slot;
  name: string;
  text: string;
  /** who built it, as that maker's own profile names them (else their handle); none when nobody made it */
  maker?: string;
}

/** How near she must be for the name to show, in tiles from the building's edge. */
export const BUILDING_REACH = 4;

export function buildingsOf(b: Bundle): Building[] {
  const out: Building[] = [];
  for (const slot of b.map.slots) {
    // an area is ground, not a building: the town's sign uses the town square's description, the square itself shows no name
    if (slot.kind === 'area') continue;
    const filled = slotContent(b, slot.id);
    // a building is a slot the map gives words to; a person, house or mended place a maker outside the core filled names itself too, from its own title
    // (the bundle carries a file's title and no description, so such a card holds the name and the maker line)
    const outside = slot.description === undefined && filled !== undefined && filled.creator !== 'core' && filled.kind !== 'resource' && filled.kind !== 'treasure';
    if (slot.description === undefined && !outside) continue;
    const name = slot.label ?? filled?.title;
    const handle = filled?.creator;
    const maker = handle === undefined ? undefined : (b.creators[handle]?.name ?? handle);
    if (name !== undefined) out.push({ slot, name, text: slot.description ?? '', maker });
  }
  return out;
}

/** The building whose tiles hold (x, y). */
export function buildingAt(list: readonly Building[], x: number, y: number): Building | undefined {
  return list.find((p) => inRect(x, y, p.slot));
}

/** Tiles from (x, y) to the nearest tile of the slot's rectangle (0 inside it). */
export function distanceToSlot(slot: Slot, x: number, y: number): number {
  const dx = Math.max(slot.x - x, 0, x - (slot.x + slot.w - 1));
  const dy = Math.max(slot.y - y, 0, y - (slot.y + slot.h - 1));
  return Math.max(dx, dy);
}
