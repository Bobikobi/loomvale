/**
 * What A offers for a torch (DECISIONS.md, 2026-11-12): held unlit, it is lit at a burning fire, by the action that feeds a fire;
 * one that burns on the ground is taken up, from its tile or from beside it. Pure: the kernel's own readers decide both.
 */
import { type Action, type Bundle, type PublicState, type Tile, BURNING_BRANCH, branchFire, burningFireOn, hasRoomForBranch, heldTorch, isTownTile, torchesInReach, torchHoopAt } from '@game/kernel';

/** The wall's offer stands on the steps under her feet, in any facing. Its branch waits behind a torch that burns on the ground in reach, as another fire's does: the hoop's flame stays, that one goes out. */
export function hoopOfferAt(b: Bundle, state: PublicState, tick: number, pos: Tile): { label: string; action: Action } | undefined {
  const hoop = torchHoopAt(b, pos);
  if (!hoop || !branchFire(b, state, hoop, tick)?.burns) return undefined;
  const held = heldTorch(b, state, tick);
  if (held && !held.lit) return { label: 'Light the torch', action: { t: 'feed', fire: hoop, item: held.item, at: pos } };
  if (held?.lit || (state.player.torches && torchesInReach(state, pos, tick).length > 0)) return undefined;
  return branchOffer(b, state, pos, hoop);
}

// The offer can be read every frame. Packing only needs to run for a new session state.
const branchRoom = new WeakMap<PublicState, { bundle: Bundle; fits: boolean }>();

export function torchTargetAt(b: Bundle, state: PublicState, tick: number, pos: Tile, tile: Tile, id?: string): { label: string; action: Action } | undefined {
  if (isTownTile(b, pos)) return undefined;
  const held = heldTorch(b, state, tick);
  if (id === undefined && held && !held.lit) {
    const fire = burningFireOn(b, state, tile, tick);
    if (fire !== undefined) return { label: 'Light the torch', action: { t: 'feed', fire, item: held.item, at: pos } };
  }
  if (held?.lit || !state.player.torches) return undefined;
  const torch = torchesInReach(state, pos, tick).find((t) => t.at[0] === tile[0] && t.at[1] === tile[1] && (id === undefined || t.id === id));
  return torch && { label: torch.item === BURNING_BRANCH ? 'Pick up the burning branch' : 'Pick up the torch', action: { t: 'pickup', item: torch.id, at: pos } };
}

/** A standing fire offers a branch after the other interactions in reach. */
export function burningBranchTargetAt(b: Bundle, state: PublicState, tick: number, pos: Tile, tile: Tile): { label: string; action: Action } | undefined {
  if (!b.items[BURNING_BRANCH] || heldTorch(b, state, tick)?.lit || isTownTile(b, pos) || isTownTile(b, tile)) return undefined;
  const fire = burningFireOn(b, state, tile, tick, true);
  if (fire !== undefined && branchFire(b, state, fire, tick)?.burns) return branchOffer(b, state, pos, fire);
  return undefined;
}

function branchOffer(b: Bundle, state: PublicState, pos: Tile, fire: string): { label: string; action: Action } | undefined {
  if (!b.items[BURNING_BRANCH]) return undefined;
  let room = branchRoom.get(state);
  if (room?.bundle !== b) {
    room = { bundle: b, fits: hasRoomForBranch(b, state) };
    branchRoom.set(state, room);
  }
  if (room.fits) return { label: 'Take a burning branch', action: { t: 'feed', fire, item: BURNING_BRANCH, at: pos } };
  return undefined;
}
