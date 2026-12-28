/**
 * A hidden find is a bonus and never a condition (docs/design/GAME_RULES.md G104). What only a find that comes `once` leads to is read from
 * the content (kernel/src/bonus.ts), and every other record that names one of those things is refused: a quest and its steps, a camp part, a
 * school's node, a trade, a door, another recipe, a character's line. It runs inside `checkSearch`.
 */
import { type BonusOnly, type Bundle, bonusOnly } from '@game/kernel';
import type { Issue } from './load';

/** The fields that name a recipe; an id anywhere else names an item. A recipe often carries the id of what it makes, so the two are told apart. */
const RECIPE_FIELDS = new Set(['recipe', 'recipes', 'unlocks']);

/** Where a record names one of the things, as a path in it ("steps.0.item"); its keys are read too, for a table by item. */
function naming(value: unknown, only: BonusOnly, path = '', field = ''): [where: string, id: string][] {
  if (typeof value === 'string') return (RECIPE_FIELDS.has(field) ? only.recipes : only.items).has(value) ? [[path, value]] : [];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => {
    const at = path === '' ? key : `${path}.${key}`;
    return [...(only.items.has(key) ? [[at, key] as [string, string]] : []), ...naming(inner, only, at, Array.isArray(value) ? field : key)];
  });
}

/** The records a player meets, by the word the message calls them. */
const ASKING = {
  quests: 'quest', expeditions: 'expedition', passages: 'passage', restores: 'restore', camps: 'camp', races: 'race', pockets: 'wake pocket',
  professions: 'profession', schools: 'school', shops: 'shop', reactions: 'reaction', npcs: 'character', recipes: 'recipe', resources: 'resource',
} as const satisfies Partial<Record<keyof Bundle, string>>;

export function checkBonus(b: Bundle, origin: Record<string, string>, only: BonusOnly = bonusOnly(b)): Issue[] {
  if (only.items.size === 0) return [];
  const issues: Issue[] = [];
  const rule = 'a hidden find is a bonus and never a condition (G104)';
  const tell = (file: string, word: string, record: unknown) => {
    for (const [where, named] of naming(record, only)) {
      if (where === 'id') continue;
      issues.push({ file, where: `${word}.${where}`, message: `"${named}" comes only from a find that is made once, and most players never see it: ${rule}`, level: 'error' });
    }
  };
  for (const [kind, word] of Object.entries(ASKING) as [keyof typeof ASKING, string][]) {
    for (const [id, record] of Object.entries(b[kind])) {
      if (kind === 'recipes' && only.recipes.has(id)) continue;
      tell(origin[id] ?? record.file, word, record);
    }
  }
  tell(b.map.file, 'map', b.map);
  return issues;
}
