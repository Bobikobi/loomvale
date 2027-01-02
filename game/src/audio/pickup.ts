import type { ItemInfo } from '@game/kernel';

export type PickupSound = 'pickup' | 'pickup-tool';

type PickupItem = Pick<ItemInfo, 'kind' | 'tool' | 'weapon' | 'wear'>;

/** Torches are tools in the item data. */
export function pickupSound(item: PickupItem | undefined): PickupSound {
  return item?.kind === 'tool' || item?.tool || item?.weapon || item?.wear ? 'pickup-tool' : 'pickup';
}
