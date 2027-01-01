import { type Bundle, type Slot, findSlot } from '@game/kernel';

type Rect = Pick<Slot, 'x' | 'y' | 'w' | 'h'>;

/** The ways opened by the player's own work (`restore.work`), made once for a bundle: shared by its visit checks. */
const ways = new WeakMap<Bundle, readonly { readonly id: string; readonly slot: Slot }[]>();
function workedWays(b: Bundle): readonly { readonly id: string; readonly slot: Slot }[] {
  let list = ways.get(b);
  if (!list) {
    list = Object.values(b.restores).flatMap((r) => {
      const slot = r.work && r.passable ? findSlot(b.map, r.place.slot) : undefined;
      return slot ? [{ id: r.id, slot }] : [];
    });
    ways.set(b, list);
  }
  return list;
}

/**
 * Whether an area lies in a way the player is still clearing: its visit waits until the way is open. The threshold under the broken arch says "Past the arch the ruins go
 * on" and "The way stays open", which is untrue while stones stand there, and a player who works from the south steps on it with the first thing gone.
 */
export function onUnfinishedWay(b: Bundle, player: { readonly restored: readonly string[] }, area: Rect): boolean {
  return workedWays(b).some(({ id, slot }) => !player.restored.includes(id) && area.x < slot.x + slot.w && slot.x < area.x + area.w && area.y < slot.y + slot.h && slot.y < area.y + area.h);
}
