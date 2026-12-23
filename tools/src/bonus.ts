/**
 * A hidden find is a bonus and never a condition (docs/design/GAME_RULES.md G104). A searchable that comes `once`
 * may give what nothing else in the world gives: a page, the recipe it teaches, what that recipe makes. This finds
 * those things from the content itself, so no file marks them by hand, and refuses every other record that names one:
 * a quest and its steps, a camp part, a school's node, a trade, a door, another recipe, a character's line.
 * `Bundle` only; it runs inside `checkSearch`.
 */
import type { Bundle } from '@game/kernel';
import type { Issue } from './load';
import { rewardItems, soldItems } from './play';

/** The ids, of items and of recipes, that only finds which come once lead to. */
export function bonusOnly(b: Bundle): Set<string> {
  const only = new Set<string>();
  const once = Object.values(b.searchables).filter((sr) => sr.once);
  if (once.length === 0) return only;
  const rewards = [...Object.values(b.quests), ...Object.values(b.expeditions)].map((x) => x.reward);
  const elsewhere = new Set([
    ...soldItems(b),
    ...rewardItems(rewards),
    ...Object.values(b.resources).map((r) => r.output),
    ...Object.values(b.treasures).flatMap((t) => t.finds.map((f) => f.item)),
    ...Object.values(b.searchables).filter((sr) => !sr.once).flatMap((sr) => sr.rows.map((r) => r.item)),
  ]);
  const rewarded = new Set(Object.values(b.quests).flatMap((q) => q.reward.recipes ?? []));
  const made = (item: string) => Object.values(b.recipes).some((r) => !only.has(r.id) && r.outputs.some((o) => o.item === item));
  // a page leads to its recipe, a recipe to what it makes, and that may be a page again: until nothing more is reached
  let reach = once.flatMap((sr) => sr.rows.map((r) => r.item));
  while (reach.length > 0) {
    const items = reach.filter((item) => !only.has(item) && !elsewhere.has(item) && !made(item));
    for (const item of items) only.add(item);
    const taught = items.flatMap((item) => b.items[item]?.fragment?.unlocks ?? []);
    const recipes = taught.filter((id) => {
      const others = Object.values(b.items).some((o) => o.fragment?.unlocks === id && !only.has(o.id));
      return b.recipes[id]?.known === 'found' && !only.has(id) && !others && !rewarded.has(id);
    });
    for (const id of recipes) only.add(id);
    reach = recipes.flatMap((id) => b.recipes[id]!.outputs.map((o) => o.item));
  }
  return only;
}

/** Where a record names one of the ids, as a path in it ("steps.0.item"); its keys are read too, for a table by item. */
function naming(value: unknown, ids: ReadonlySet<string>, path = ''): [where: string, id: string][] {
  if (typeof value === 'string') return ids.has(value) ? [[path, value]] : [];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    const at = path === '' ? key : `${path}.${key}`;
    return [...(ids.has(key) ? [[at, key] as [string, string]] : []), ...naming(inner, ids, at)];
  });
}

/** The records a player meets, by the word the message calls them; the find itself and the things it leads to are left out below. */
const ASKING = {
  quests: 'quest', expeditions: 'expedition', passages: 'passage', restores: 'restore', camps: 'camp', races: 'race', pockets: 'wake pocket',
  professions: 'profession', schools: 'school', shops: 'shop', reactions: 'reaction', npcs: 'character', recipes: 'recipe', resources: 'resource',
} as const satisfies Partial<Record<keyof Bundle, string>>;

export function checkBonus(b: Bundle, origin: Record<string, string>, only: ReadonlySet<string> = bonusOnly(b)): Issue[] {
  if (only.size === 0) return [];
  const issues: Issue[] = [];
  const rule = 'a hidden find is a bonus and never a condition (G104)';
  for (const [kind, word] of Object.entries(ASKING) as [keyof typeof ASKING, string][]) {
    for (const [id, record] of Object.entries(b[kind])) {
      if (only.has(id)) continue;
      for (const [where, named] of naming(record, only)) {
        issues.push({ file: origin[id] ?? id, where: `${word}.${where}`, message: `"${named}" comes only from a find that is made once, so this ${word} would ask for a thing most players never saw: ${rule}`, level: 'error' });
      }
    }
  }
  for (const [where, named] of naming(b.map, only)) {
    issues.push({ file: b.map.file, where: `map.${where}`, message: `"${named}" comes only from a find that is made once: ${rule}`, level: 'error' });
  }
  return issues;
}
