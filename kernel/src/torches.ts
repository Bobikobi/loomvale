/**
 * The torch (DECISIONS.md, 2026-11-12 and the owner's word of 22.11 under 2026-10-19): a tool held in one hand, lit at any
 * burning fire and thrown with the charged throw, that burns where it fell. The readers here are shared by the actions and
 * the client. Nothing spreads from it, and it makes no ground safe: `isSafe` never reads it (G30, G34).
 */
import type { Bundle } from './bundle';
import { isSafeGround, isTownTile } from './danger';
import { mapFire, mapFires } from './fires';
import { type LyingTorch, OWN_FIRE, type PublicState, fireBurns } from './state';
import type { Tile } from './step';
import { type Rect, campTile, inRect } from './world';

/** Whether an item is a torch: a tool of that kind, in content that has the torch's numbers. */
export function isTorch(bundle: Bundle, itemId: string): boolean {
  return bundle.params.torch !== undefined && bundle.items[itemId]?.tool?.kind === 'torch';
}

/** The torch in the hand and whether it burns, if one is held. */
export function heldTorch(bundle: Bundle, state: PublicState): { item: string; lit: boolean } | undefined {
  const item = state.player.worn.hand;
  if (item === undefined || !isTorch(bundle, item)) return undefined;
  return { item, lit: state.player.torchLit === item };
}

/** The torches that still burn on the ground at this tick, oldest first. What a client draws and lights. */
export function lyingTorches(state: PublicState, tick: number): LyingTorch[] {
  return (state.player.torches ?? []).filter((torch) => torch.until > tick);
}

/** The burning torch a hand reaches from `at`: one on the tile itself first, then one beside it, so nobody must stand in the flame to take it. */
export function torchInReach(state: PublicState, at: readonly [number, number], tick: number, item?: string): LyingTorch | undefined {
  const away = (torch: LyingTorch): number => Math.max(Math.abs(torch.at[0] - at[0]), Math.abs(torch.at[1] - at[1]));
  const near = lyingTorches(state, tick).filter((torch) => (item === undefined || torch.item === item) && away(torch) <= 1);
  return near.find((torch) => away(torch) === 0) ?? near[0];
}

/** Where a fire that can light a torch stands, and whether it burns: a map fire, the player's own, a built campfire (it always burns) or a lying torch. */
export function lightingFire(bundle: Bundle, state: PublicState, id: string, tick: number, replay = false): { rect: Rect; burns: boolean } | undefined {
  const p = state.player;
  const camp = bundle.camps[id];
  if (camp?.provides === 'fire' && p.camp.includes(id)) {
    const tile = campTile(bundle, camp.slot);
    return tile && { rect: { x: tile[0], y: tile[1], w: 1, h: 1 }, burns: true };
  }
  const at = id === OWN_FIRE ? p.own?.at : p.torches?.find((torch) => torch.id === id)?.at;
  const rect = at ? { x: at[0], y: at[1], w: 1, h: 1 } : id === OWN_FIRE ? undefined : mapFire(bundle, id, replay);
  return rect && { rect, burns: fireBurns(state, id, tick) };
}

/** The id of a fire burning on a tile that a torch can be lit at, for the client's offer: `lightingFire` over every fire there is. */
export function burningFireOn(bundle: Bundle, state: PublicState, tile: Tile, tick: number): string | undefined {
  const p = state.player;
  const ids = [OWN_FIRE, ...p.camp, ...mapFires(bundle).flatMap((prop) => prop.id ?? []), ...(p.torches ?? []).map((torch) => torch.id)];
  return ids.find((id) => {
    const fire = lightingFire(bundle, state, id, tick);
    return fire?.burns === true && inRect(tile[0], tile[1], fire.rect);
  });
}

/** Why the ground takes no fire a player lights: the town has its own, and a slot is another thing's place. The one rule `kindle` and a thrown torch read. */
export function whyNoFireOn(bundle: Bundle, tile: Tile): string | undefined {
  if (isTownTile(bundle, tile)) return 'The town has its own fires.';
  if (bundle.map.slots.some((slot) => inRect(tile[0], tile[1], slot))) return 'A fire has no place here.';
  return undefined;
}

/** Why a burning torch may not come to rest on a tile: in the town and on safe ground (G30) the rule that keeps a player's fire off it answers. */
export function whyNoTorchOn(bundle: Bundle, state: PublicState, tile: Tile): string | undefined {
  return isSafeGround(bundle, tile, state.player.camp.length > 0) ? whyNoFireOn(bundle, tile) : undefined;
}
