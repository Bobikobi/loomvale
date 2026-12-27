/**
 * What `pnpm check` refuses in a node's rare find (docs/design/COLLECTING.md 2): each refusal is red once on a bad row, and
 * a good row passes. The core holds no such row yet, so every world here is the core's with one put on its bushes.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkSideFinds, runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';
import { digOnlyItems, itemSources } from '../src/play';
import { checkStarts } from '../src/starts';
import { loadBundle } from './helpers/world';

const BUSHES = 'core/berry-bushes';
const TRINKET = 'test/trinket';

let core: Bundle;
beforeAll(() => {
  core = structuredClone(loadBundle());
  core.items[TRINKET] = { ...core.items['core/pottery-shard']!, id: TRINKET, tier: 1 };
});

function refusals(find: Partial<NonNullable<Bundle['resources'][string]['find']>>, change: (b: Bundle) => void = () => undefined): string[] {
  const b = structuredClone(core);
  b.resources[BUSHES]!.find = { item: TRINKET, chance_bp: 150, share_pct: 8, ...find };
  change(b);
  return checkSideFinds(b, {}).map((i) => `${i.where}: ${i.message}`);
}

describe('a rare find of a node', () => {
  it('passes when nothing needs it, and counts as given', () => {
    expect(checkSideFinds(core, {})).toEqual([]);
    expect(refusals({})).toEqual([]);
    const b = structuredClone(core);
    b.resources[BUSHES]!.find = { item: TRINKET, chance_bp: 150, share_pct: 8 };
    expect([...itemSources(b).get(TRINKET)!]).toEqual(['found while gathering']);
  });

  it('is refused above the tier of its node', () => {
    const got = refusals({}, (b) => (b.items[TRINKET]!.tier = 2));
    expect(got).toHaveLength(1);
    expect(got[0]).toContain('is tier 2 and the node gives tier 1');
  });

  it('is refused over the ceiling, and passes on it', () => {
    expect(refusals({ chance_bp: core.params.find_chance_max_bp })).toEqual([]);
    const got = refusals({ chance_bp: core.params.find_chance_max_bp + 1 });
    expect(got).toHaveLength(1);
    expect(got[0]).toContain('over find_chance_max_bp');
  });

  it('is refused when it is what the node surely gives', () => {
    expect(refusals({ item: 'core/berry' }).some((m) => m.includes('is what the node surely gives'))).toBe(true);
  });

  it('is refused when it is a recipe\'s page', () => {
    const page = Object.values(core.items).find((i) => i.fragment && (i.tier ?? 1) === 1)!.id;
    const got = refusals({ item: page });
    expect(got).toHaveLength(1);
    expect(got[0]).toContain("is a recipe's page");
  });

  it('is refused as wood on a node that is not felled', () => {
    const wood = (source: string) => {
      const b = structuredClone(core);
      b.items[TRINKET]!.class = 'wood';
      b.resources[source]!.find = { item: TRINKET, chance_bp: 150, share_pct: 8 };
      return checkStarts(b, {}).filter((i) => i.where === 'node.find.item');
    };
    expect(wood(BUSHES)).toHaveLength(1);
    expect(wood('core/oak-trees')).toEqual([]);
  });

  it('ends the days of a dig-only item: gathering gives it too', () => {
    expect(digOnlyItems(core).has('core/old-coin')).toBe(true);
    const b = structuredClone(core);
    b.resources[BUSHES]!.find = { item: 'core/old-coin', chance_bp: 150, share_pct: 8 };
    expect(digOnlyItems(b).has('core/old-coin')).toBe(false);
  });

  describe('when it is the only source of something asked for', () => {
    const only = 'which only a rare find gives';

    it('by a recipe', () => {
      const got = refusals({}, (b) => (b.recipes['core/berry-mash']!.inputs = [{ item: TRINKET, qty: 1 }]));
      expect(got).toHaveLength(1);
      expect(got[0]).toContain(`core/berry-mash asks for "${TRINKET}", ${only}`);
    });

    it('by a camp part', () => {
      const id = Object.keys(core.camps)[0]!;
      const got = refusals({}, (b) => (b.camps[id]!.inputs = [{ item: TRINKET, qty: 1 }]));
      expect(got).toHaveLength(1);
      expect(got[0]).toContain(`${id} asks for "${TRINKET}", ${only}`);
    });

    it('by a quest', () => {
      const id = Object.keys(core.quests)[0]!;
      const got = refusals({}, (b) => (b.quests[id]!.steps = [{ kind: 'bring', item: TRINKET, qty: 1 }]));
      expect(got).toHaveLength(1);
      expect(got[0]).toContain(`${id} asks for "${TRINKET}", ${only}`);
    });

    it('through a thing made only of it', () => {
      const made = 'test/made';
      const got = refusals({}, (b) => {
        b.items[made] = { ...b.items[TRINKET]!, id: made };
        b.recipes['test/make'] = { ...b.recipes['core/berry-mash']!, id: 'test/make', inputs: [{ item: TRINKET, qty: 1 }], outputs: [{ item: made, qty: 1, share_pct: 100 }] };
        b.quests[Object.keys(b.quests)[0]!]!.steps = [{ kind: 'bring', item: made, qty: 1 }];
      });
      expect(got).toHaveLength(1);
      expect(got[0]).toContain(only);
    });

    it('and passes for one of the items that fit a template, while another of them can be had', () => {
      const variant = (b: Bundle, id: string, item: string) => {
        b.recipes[id] = { ...b.recipes['core/berry-mash']!, id, template: 'test/dried', inputs: [{ item, qty: 1 }] };
      };
      expect(refusals({}, (b) => variant(b, 'test/dried-trinket', TRINKET))).toHaveLength(1);
      expect(
        refusals({}, (b) => {
          variant(b, 'test/dried-trinket', TRINKET);
          variant(b, 'test/dried-berry', 'core/berry');
        }),
      ).toEqual([]);
    });

    it('and passes when a crossing gives it too', () => {
      const got = refusals({}, (b) => {
        b.recipes['core/berry-mash']!.inputs = [{ item: TRINKET, qty: 1 }];
        const event = Object.values(b.passages)[0]!.events[0]!;
        event.reward = { ...event.reward, items: [{ item: TRINKET, qty: 1 }] };
      });
      expect(got).toEqual([]);
    });

    it('and passes when a trader sells it too', () => {
      const got = refusals({}, (b) => {
        b.recipes['core/berry-mash']!.inputs = [{ item: TRINKET, qty: 1 }];
        const shop = Object.values(b.shops)[0]!;
        shop.sells = [...shop.sells, { ...shop.sells[0]!, item: TRINKET }];
      });
      expect(got).toEqual([]);
    });
  });

  it('is refused when it raises the chance of finds, itself or through what is made of it', () => {
    const itself = refusals({ item: 'core/remnant-amulet' });
    expect(itself).toHaveLength(1);
    expect(itself[0]).toContain('raises the chance of rare finds, and this find is it');

    const made = refusals({}, (b) => {
      b.recipes['test/amulet'] = { ...b.recipes['core/berry-mash']!, id: 'test/amulet', inputs: [{ item: TRINKET, qty: 1 }], outputs: [{ item: 'core/remnant-amulet', qty: 1, share_pct: 100 }] };
    });
    expect(made.some((m) => m.includes('"core/remnant-amulet" raises the chance of rare finds, and this find leads to it'))).toBe(true);
  });
});

describe('the whole check', () => {
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true });
  });

  function messages(find: object): string[] {
    const root = mkdtempSync(join(tmpdir(), 'loomvale-side-find-'));
    roots.push(root);
    for (const dir of ['core', 'kit']) cpSync(join(CONTENT_DIR, dir), join(root, dir), { recursive: true });
    const file = join(root, 'core/resources/berry-bushes.json');
    const data = JSON.parse(readFileSync(file, 'utf8')) as { node: object };
    writeFileSync(file, JSON.stringify({ ...data, node: { ...data.node, find } }));
    return runCheck(root).issues.filter((i) => i.level === 'error').map((i) => i.message);
  }

  it('reads the row from a file: the ceiling and an unknown item', () => {
    expect(messages({ item: 'core/old-coin', chance_bp: 1500, share_pct: 8 }).some((m) => m.includes('over find_chance_max_bp'))).toBe(true);
    expect(messages({ item: 'core/no-such-thing', chance_bp: 150, share_pct: 8 }).some((m) => m.includes('core/no-such-thing'))).toBe(true);
  });
});
