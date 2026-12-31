/**
 * Food on the fire (#2009, item 14): which try at the fire is food, and how it ends. What the flame, the steam and the hiss do with it is the fire's answer
 * (fire-answer.ts `cook*`), the same means a fed log and a heavy rain use. Pure; the rules know nothing of it, and no time of theirs changes.
 */
import type { Bundle, GameEvent } from '@game/kernel';

/** The camp part whose station is a fire: the one place of the game where food is cooked. The town's fire and one the player kindles take wood only. */
const FIRE = 'fire';

export interface Cook {
  /** the camp part it cooks on */
  camp: string;
  recipe: string;
  /** the item it makes */
  food: string;
  /** the tick it went on the fire and the tick it is ready */
  from: number;
  until: number;
  /** what the rules said came of it, told once the time is up */
  told?: 'ready' | 'lost';
}

/** The food that goes on a fire with this recipe, or undefined: another station's work, or a thing made at the fire that is no food (a split log). */
export function cookOn(b: Pick<Bundle, 'recipes' | 'camps' | 'items'>, built: Iterable<string>, recipe: string, from: number, until: number): Cook | undefined {
  const r = b.recipes[recipe];
  const food = r?.station === FIRE ? r.outputs.find((out) => b.items[out.item]?.kind === 'food')?.item : undefined;
  if (food === undefined) return undefined;
  for (const camp of built) if (b.camps[camp]?.provides === FIRE) return { camp, recipe, food, from, until };
  return undefined;
}

/** Reads the events of the rules for this food: the try is lost, or the food is there (in the bag, or beside a full one). */
export function cookTold(cook: Cook, events: readonly GameEvent[]): void {
  for (const e of events) {
    if (e.e === 'miss' && e.recipe === cook.recipe) cook.told = 'lost';
    else if ((e.e === 'gain' || e.e === 'bag_full') && e.item === cook.food) cook.told = 'ready';
  }
}

/**
 * How food leaves the fire, or undefined while it still cooks: ready, lost, or broken off. Broken off is a cook who fell before the time was up, and one whose news never came
 * (an online game that read its state again meanwhile): nobody can say then how it went. She does not walk away from it: no craft lets her move until it is done.
 */
export function cookEnd(cook: Cook, tick: number, busy: boolean): 'ready' | 'lost' | 'off' | undefined {
  if (tick < cook.until) return busy ? undefined : 'off';
  return cook.told ?? 'off';
}
