/** A character's one free dish (`npc.treat`): the build takes a dish that heals and refuses everything else. */
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/assemble';
import { loadAll } from '../src/load';

function withDish(dish: string) {
  const files = loadAll().files;
  const f = files.find((x) => x.rel.endsWith('npcs/elder.json'))!;
  const data = JSON.parse(JSON.stringify(f.data));
  data.npc.treat = { item: dish, offer: 'The first is free.', given: 'Eat.', full: 'Come back hungry.' };
  return assemble(files.map((x) => (x === f ? { ...f, data } : x))).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
}

describe("an NPC's free dish in the build", () => {
  it('passes with a dish that heals', () => {
    expect(withDish('core/berry-mash')).toEqual([]);
  });
  it('refuses an item that does not exist', () => {
    expect(withDish('core/nowhere').join('\n')).toContain('npc.treat.item');
  });
  it('refuses a tool, and medicine: a free dish is a food', () => {
    expect(withDish('core/axe').join('\n')).toContain('is no dish that heals');
    expect(withDish('core/first-aid-kit').join('\n')).toContain('is no dish that heals');
  });
});
