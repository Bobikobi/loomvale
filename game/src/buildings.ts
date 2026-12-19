/**
 * Buildings name themselves (public #1517, the owner 19.12.2026): no sign stands at a building. Come near and its name shows above it; press it and a small card
 * opens with the name and a few words. The name is the slot's own label, else the title of what fills it; the card words are written here, one line a building,
 * until the map carries them. No maker is named: makers stay in Menu > Credits.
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

/** The buildings: the slot, the name when the map has none, and the words on its card. */
const BUILDINGS: Record<string, { name?: string; text: string }> = {
  'core/elder-house': { name: "Elder Maru's house", text: "Elder Maru lives here, at the north of the town." },
  'core/trader-stall': { name: "Pell's shop", text: 'Pell sells baskets, trowels and food, and buys what you find.' },
  'core/workshop-stall': { text: 'A stall with a bench for making things.' },
  'core/trainers-stall': { text: 'A stall where trainers meet.' },
  'core/town-edge': { text: 'A house at the edge of the town, its roof open to the sky.' },
  'core/old-bridge': { text: 'The way over the river into the valley.' },
  'core/arch-way': { name: 'Broken arch', text: 'An old arch at the head of the ruins.' },
};

export function buildingsOf(b: Bundle): Building[] {
  const out: Building[] = [];
  for (const slot of b.map.slots) {
    const filled = slotContent(b, slot.id);
    const card = BUILDINGS[slot.id];
    // a person, house or mended place a maker outside the core filled names itself too, from its own title; it has no card words yet (the bundle carries no description)
    const outside = card === undefined && filled !== undefined && filled.creator !== 'core' && filled.kind !== 'resource' && filled.kind !== 'treasure';
    if (!card && !outside) continue;
    const name = card?.name ?? slot.label ?? filled?.title;
    const handle = filled?.creator;
    const maker = handle === undefined ? undefined : (b.creators[handle]?.name ?? handle);
    if (name !== undefined) out.push({ slot, name, text: card?.text ?? '', maker });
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
