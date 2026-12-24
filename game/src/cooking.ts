/**
 * Food on the fire (#2009, item 14): which try at the fire is food, and how it ends. What the flame, the steam and the hiss do with it is the fire's answer
 * (fire-answer.ts `cook*`), the same means a fed log and a heavy rain use. Pure; the rules know nothing of it, and no time of theirs changes.
 */
import type { Bundle } from '@game/kernel';

/** The camp part whose station is a fire: the one place of the game where food is cooked. The town's fire and one the player kindles take wood only. */
const FIRE = 'fire';

export interface Cook {
  /** the camp part it cooks on */
  camp: string;
  recipe: string;
  /** the tick it went on the fire and the tick it is ready */
  from: number;
  until: number;
  /** the rules said this try is lost (their `miss`, told once the time is up) */
  missed: boolean;
}

/** The food that goes on a fire with this recipe, or undefined: another station's work, or a thing made at the fire that is no food (a split log). */
export function cookOn(b: Pick<Bundle, 'recipes' | 'camps' | 'items'>, built: Iterable<string>, recipe: string, from: number, until: number): Cook | undefined {
  const r = b.recipes[recipe];
  if (r?.station !== FIRE || !r.outputs.some((out) => b.items[out.item]?.kind === 'food')) return undefined;
  for (const camp of built) if (b.camps[camp]?.provides === FIRE) return { camp, recipe, from, until, missed: false };
  return undefined;
}

/** How food leaves the fire: ready, lost, or left there because the player walked off, fell or was taken away. Undefined while it still cooks. */
export function cookEnd(cook: Cook, tick: number, busy: boolean): 'done' | 'burnt' | 'left' | undefined {
  if (tick < cook.until) return busy ? undefined : 'left';
  return cook.missed ? 'burnt' : 'done';
}
