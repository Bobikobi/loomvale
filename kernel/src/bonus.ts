/**
 * What only a hidden find leads to (docs/design/GAME_RULES.md G104: a hidden find is a bonus and never a condition). A searchable that
 * comes `once` may give what nothing else in the world gives: a page, the recipe it teaches, what that recipe makes. Read from the content
 * itself, so no file marks these things by hand: the check (tools/src/bonus.ts) refuses a record that asks for one.
 */
import type { Bundle } from './bundle';

/** Items and recipes apart: a recipe often carries the id of what it makes. */
export interface BonusOnly {
  items: ReadonlySet<string>;
  recipes: ReadonlySet<string>;
}

export function bonusOnly(b: Bundle): BonusOnly {
  const items = new Set<string>();
  const recipes = new Set<string>();
  const once = Object.values(b.searchables).filter((sr) => sr.once);
  if (once.length === 0) return { items, recipes };
  const quests = Object.values(b.quests);
  const events = Object.values(b.passages).flatMap((p) => p.events);
  const rewards = [...quests, ...Object.values(b.expeditions), ...events].flatMap((x) => x.reward.items ?? []);
  const elsewhere = new Set<string>([
    ...Object.values(b.shops).flatMap((s) => s.sells.map((o) => o.item)),
    ...rewards.flatMap((r) => (r.instead === undefined ? [r.item] : [r.item, r.instead])),
    ...Object.values(b.resources).map((r) => r.output),
    ...Object.values(b.reactions).flatMap((r) => ('appear' in r.then ? [r.then.appear.output] : [])),
    ...Object.values(b.races).flatMap((r) => (r.outfit ?? []).map((o) => o.item)),
    ...Object.values(b.treasures).flatMap((t) => t.finds.map((f) => f.item)),
    ...Object.values(b.searchables).filter((sr) => !sr.once).flatMap((sr) => sr.rows.map((r) => r.item)),
  ]);
  const rewarded = new Set(quests.flatMap((q) => q.reward.recipes ?? []));
  const made = (item: string) => Object.values(b.recipes).some((r) => !recipes.has(r.id) && r.outputs.some((o) => o.item === item));
  // a page leads to its recipe, a recipe to what it makes, and that may be a page again: until nothing more is reached
  let reach = once.flatMap((sr) => sr.rows.map((r) => r.item));
  while (reach.length > 0) {
    const found = reach.filter((item) => !items.has(item) && !elsewhere.has(item) && !made(item));
    for (const item of found) items.add(item);
    const taught = found.flatMap((item) => b.items[item]?.fragment?.unlocks ?? []);
    const learned = taught.filter((id) => {
      const others = Object.entries(b.items).some(([item, def]) => def.fragment?.unlocks === id && !items.has(item));
      return b.recipes[id]?.known === 'found' && !recipes.has(id) && !others && !rewarded.has(id);
    });
    for (const id of learned) recipes.add(id);
    reach = learned.flatMap((id) => b.recipes[id]!.outputs.map((o) => o.item));
  }
  return { items, recipes };
}
