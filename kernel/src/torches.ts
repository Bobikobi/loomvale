/**
 * The torch (DECISIONS.md, 2026-11-12 and the owner's word of 22.11 under 2026-10-19): a tool held in one hand, lit at any
 * burning fire and thrown with the charged throw, that burns where it fell. The readers here are shared by the actions and
 * the client. Nothing spreads from it, and it makes no ground safe: `isSafe` never reads it (G30, G34).
 */
import type { Bundle } from './bundle';
import { isSafeGround, isTownTile } from './danger';
import { mapFire, standingFires } from './fires';
import { whyNoFireOn } from './own-fire';
import { BURNING_BRANCH, type LyingTorch, OWN_FIRE, type PublicState, fireBurns, isTorchFire, unplacedWith } from './state';
import type { Tile } from './step';
import { type Rect, campTile, inRect } from './world';

/** Whether an item is a torch: a tool of that kind, in content that has the torch's numbers. */
export function isTorch(bundle: Bundle, itemId: string): boolean {
  return bundle.params.torch !== undefined && bundle.items[itemId]?.tool?.kind === 'torch';
}

/** The torch in the hand and whether it burns, if one is held. */
export function heldTorch(bundle: Bundle, state: PublicState, tick = state.tick): { item: string; lit: boolean } | undefined {
  const item = state.player.worn.hand;
  if (item === undefined || !isTorch(bundle, item)) return undefined;
  if (item === BURNING_BRANCH && (state.player.branchUntil ?? 0) <= tick) return undefined;
  return { item, lit: state.player.torchLit === item };
}

/** Whether putting a branch in the hand leaves room for the tools it displaces. */
export function hasRoomForBranch(bundle: Bundle, state: PublicState): boolean {
  const player = state.player;
  const then = { ...state, player: { ...player, worn: { ...player.worn, hand: BURNING_BRANCH } } };
  return unplacedWith(bundle, then, {}) <= unplacedWith(bundle, state, {});
}

/** Lying torches one player keeps burning at once: the oldest goes out when one more lands. Each is a light and three drawn things every frame. */
export const LYING_TORCHES = 4;

/** The torches that still burn on the ground at this tick, oldest first. What a client draws and lights. */
export function lyingTorches(state: PublicState, tick: number): LyingTorch[] {
  return (state.player.torches ?? []).filter((torch) => torch.until > tick);
}

/** The burning torches a hand reaches from `at`, on the tile itself or beside it, so nobody must stand in the flame to take one. */
export function torchesInReach(state: PublicState, at: readonly [number, number], tick: number): LyingTorch[] {
  return lyingTorches(state, tick).filter((torch) => Math.max(Math.abs(torch.at[0] - at[0]), Math.abs(torch.at[1] - at[1])) <= 1);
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

/** The id of a fire burning on a tile that a torch can be lit at, for the client's offer: `lightingFire` over every fire there is, asked of the tile first (the offer asks every frame). */
export function burningFireOn(bundle: Bundle, state: PublicState, tile: Tile, tick: number, standingOnly = false): string | undefined {
  const p = state.player;
  const [x, y] = tile;
  if (p.own && p.own.at[0] === x && p.own.at[1] === y && fireBurns(state, OWN_FIRE, tick)) return OWN_FIRE;
  for (const id of p.camp) {
    const fire = lightingFire(bundle, state, id, tick);
    if (fire?.burns && inRect(x, y, fire.rect)) return id;
  }
  for (const prop of standingFires(bundle)) if (prop.id !== undefined && inRect(x, y, prop) && fireBurns(state, prop.id, tick)) return prop.id;
  if (standingOnly) return undefined;
  for (const torch of p.torches ?? []) if (torch.at[0] === x && torch.at[1] === y && fireBurns(state, torch.id, tick)) return torch.id;
  return undefined;
}

/** A source that can give a branch. A thrown torch can be picked up in its own right. */
export function branchFire(bundle: Bundle, state: PublicState, id: string, tick: number) {
  if (isTorchFire(id)) return undefined;
  const fire = lightingFire(bundle, state, id, tick);
  return fire && !isTownTile(bundle, [fire.rect.x, fire.rect.y]) ? fire : undefined;
}

/** Why a burning torch may not come to rest on a tile: in the town and on safe ground (G30) the rule that keeps a player's fire off it answers. */
export function whyNoTorchOn(bundle: Bundle, state: PublicState, tile: Tile): string | undefined {
  return isSafeGround(bundle, tile, state.player.camp.length > 0) ? whyNoFireOn(bundle, tile) : undefined;
}
