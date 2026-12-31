/**
 * What A offers for a torch (DECISIONS.md, 2026-11-12): held unlit, it is lit at a burning fire, by the action that feeds a fire;
 * one that burns on the ground is taken up, from its tile or from beside it. Pure: the kernel's own readers decide both.
 */
import { type Action, type Bundle, type PublicState, type Tile, burningFireOn, heldTorch, torchesInReach } from '@game/kernel';

export function torchTargetAt(b: Bundle, state: PublicState, tick: number, pos: Tile, tile: Tile): { label: string; action: Action } | undefined {
  const held = heldTorch(b, state);
  if (held && !held.lit) {
    const fire = burningFireOn(b, state, tile, tick);
    if (fire !== undefined) return { label: 'Light the torch', action: { t: 'feed', fire, item: held.item, at: pos } };
  }
  if (held?.lit || !state.player.torches) return undefined;
  const torch = torchesInReach(state, pos, tick).find((t) => t.at[0] === tile[0] && t.at[1] === tile[1]);
  return torch && { label: 'Pick up the torch', action: { t: 'pickup', item: torch.id, at: pos } };
}
