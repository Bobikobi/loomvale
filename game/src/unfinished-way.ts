import { type Bundle, type Slot, findSlot } from '@game/kernel';

/**
 * Whether an area lies in a way the player is still clearing (`restore.work`): its visit waits until the way is open. The threshold under the broken arch says "Past the arch the ruins go
 * on" and "The way stays open", which is untrue while stones stand there, and a player who works from the south steps on it with the first thing gone.
 */
export function onUnfinishedWay(b: Bundle, player: { readonly restored: readonly string[] }, area: Pick<Slot, 'x' | 'y' | 'w' | 'h'>): boolean {
  return Object.values(b.restores).some((r) => {
    if (!r.work || !r.passable || player.restored.includes(r.id)) return false;
    const way = findSlot(b.map, r.place.slot);
    return way !== undefined && area.x < way.x + way.w && way.x < area.x + area.w && area.y < way.y + way.h && way.y < area.y + area.h;
  });
}
