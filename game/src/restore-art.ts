/**
 * Whether the pixel art of a restore (its before-tile and, once it is mended, its after-tile) is drawn.
 *
 * On the pixel ground the tiles are the place: the before-tile until the restore is done, the after-tile after it.
 * Where a painting covers the restore's slot, the painting's own layer stands for the place both before and after,
 * so neither pixel tile is laid over it (the arch's purple rubble, the bridge tiles, then the ruin floor over the
 * painted arch). A slot the painting does not cover keeps its pixel tiles: nothing else draws it. What a restore does
 * in the game (the walk, the quest flags, the world lock) is the kernel's and does not read this.
 */
import { PAINTED_TOP_ROWS } from './map-shift';

export function restoreArtShown(covered: boolean): boolean {
  return !covered;
}

/** A slot's tiles, as the map gives them. */
export type SlotRect = { x: number; y: number; w: number; h: number };

/** True when the painting covers every tile of the slot (`covers` is the painted scene's `coversTile`; none on the pixel ground). */
export function slotCovered(slot: SlotRect, covers: ((x: number, y: number) => boolean) | undefined): boolean {
  if (!covers) return false;
  for (let y = slot.y; y < slot.y + slot.h; y++) for (let x = slot.x; x < slot.x + slot.w; x++) if (!covers(x, y)) return false;
  return true;
}

/**
 * The painted valley (`base=1`) lies below the reserved rows on a map one ring wider than the scene (painted-presence.ts baseOf), so the
 * painting covers every tile but the outer ring and reserved top. The ids of the restores whose slot reaches outside it: with one there, the
 * pixel tile is the only art the place has, and it is drawn.
 */
export function restoresOutsideBase(width: number, height: number, slots: Record<string, SlotRect>): string[] {
  const inside = (x: number, y: number): boolean => x >= 1 && x < width - 1 && y >= 1 + PAINTED_TOP_ROWS && y < height - 1;
  return Object.entries(slots).filter(([, s]) => !slotCovered(s, inside)).map(([id]) => id);
}
