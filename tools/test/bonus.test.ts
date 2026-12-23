/**
 * A hidden find is a bonus and never a condition (tools/src/bonus.ts; docs/design/GAME_RULES.md G104): what only a find that comes once
 * leads to is found from the content, and every record that asks for it is refused by name.
 */
import { type Bundle, bonusOnly } from '@game/kernel';
import { beforeAll, describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { checkSearch } from '../src/search';

let core: Bundle;
beforeAll(() => {
  core = runCheck().assembled.bundle!;
});

const PAGE = 'x/burnt-page';
const SOUP = 'x/fish-soup';
/** The core with a page in a basket of Maru's room: it teaches a soup nothing else teaches or gives. */
function withFind(): Bundle {
  const b = structuredClone(core);
  const scrap = b.items['core/stew-scrap']!;
  b.items[PAGE] = { ...scrap, id: PAGE, fragment: { unlocks: SOUP } };
  b.items[SOUP] = { ...b.items['core/herb-stew']!, id: SOUP };
  b.recipes[SOUP] = { ...b.recipes['core/herb-stew']!, id: SOUP, known: 'found', outputs: [{ item: SOUP, qty: 1, share_pct: 100 }] };
  b.searchables['x/basket'] = { ...b.searchables['core/hollow-log']!, id: 'x/basket', once: true, rows: [{ item: PAGE, chance_pct: 100 }], place: { home: 'core/elder', piece: 'wood_basket' } };
  return b;
}
const messages = (b: Bundle) => checkSearch(b, {}, { 'core/elder': ['wood_basket'] }).map((i) => `${i.where}: ${i.message}`);

describe('a find that comes once', () => {
  it('leads to its page, the recipe and the soup, and the page needs no value of its own', () => {
    const b = withFind();
    expect(bonusOnly(b)).toEqual({ items: new Set([PAGE, SOUP]), recipes: new Set([SOUP]) });
    expect(b.values[PAGE]).toBeUndefined();
    expect(messages(b)).toEqual([]);
    // the same page in a searchable that refills is what the older rule refuses
    delete b.searchables['x/basket']!.once;
    expect(messages(b)).toContainEqual(expect.stringContaining(`${PAGE} has no value`));
  });

  it('the bad case: a quest step that asks for the soup is refused', () => {
    const b = withFind();
    const quest = Object.values(b.quests)[0]!;
    quest.steps[0] = { kind: 'bring', item: SOUP, qty: 1 } as (typeof quest.steps)[number];
    expect(messages(b)).toContainEqual(expect.stringContaining(`quest.steps.0.item: "${SOUP}" comes only from a find that is made once`));
  });

  it('a camp, a trade, a door, another recipe and a character\'s line are refused the same way', () => {
    const asks: [string, (b: Bundle) => void][] = [
      ['camp.inputs.0.item', (b) => void (Object.values(b.camps)[0]!.inputs[0]!.item = SOUP)],
      ['character.home.when.has.0', (b) => void (b.npcs['core/elder']!.home!.when = { has: [PAGE] })],
      ['recipe.inputs.0.item', (b) => void (b.recipes['core/grilled-fish']!.inputs[0]!.item = SOUP)],
      ['character.remarks.0.when.has.0', (b) => void (b.npcs['core/elder']!.remarks![0]!.when = { has: [SOUP] })],
    ];
    for (const [where, ask] of asks) {
      const b = withFind();
      ask(b);
      expect(messages(b), where).toContainEqual(expect.stringContaining(`${where}: `));
    }
  });

  it('what another road gives too is no bonus: a second page dug from the ground, or a quest that teaches it', () => {
    const dug = withFind();
    Object.values(dug.treasures)[0]!.finds[0]!.item = PAGE;
    expect(bonusOnly(dug).items.size).toBe(0);
    const taught = withFind();
    Object.values(taught.quests)[0]!.reward.recipes = [SOUP];
    expect(bonusOnly(taught)).toEqual({ items: new Set([PAGE]), recipes: new Set() });
    const grown = withFind();
    const reaction = Object.values(grown.reactions).find((r) => 'appear' in r.then)!;
    if ('appear' in reaction.then) reaction.then.appear.output = PAGE;
    expect(bonusOnly(grown).items.size).toBe(0);
    const worn = withFind();
    const race = Object.values(worn.races).find((r) => r.outfit?.length)!;
    race.outfit![0]!.item = PAGE;
    expect(bonusOnly(worn).items.size).toBe(0);
  });

  it('a hidden recipe does not make a bonus of a thing sold under the same id', () => {
    const b = withFind();
    Object.values(b.shops)[0]!.sells[0]!.item = SOUP;
    const quest = Object.values(b.quests)[0]!;
    quest.steps[0] = { kind: 'bring', item: SOUP, qty: 1 } as (typeof quest.steps)[number];
    expect(messages(b).filter((m) => m.includes('G104'))).toEqual([]);
    // to ask for the recipe itself is still refused
    quest.steps[0] = { kind: 'make', recipe: SOUP };
    expect(messages(b)).toContainEqual(expect.stringContaining(`quest.steps.0.recipe: "${SOUP}"`));
  });

  it('the core holds no such find yet', () => {
    expect(bonusOnly(core).items.size).toBe(0);
  });
});
