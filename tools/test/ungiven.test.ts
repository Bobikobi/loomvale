/**
 * An extension's item that nothing gives: the check says so. The bad case is the file a newcomer writes first, an
 * `items` file on its own; the good ones are the same item with a recipe, and the core with its creators' items.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';

const item = {
  id: 'walker/whistle',
  name: 'Reed whistle',
  description: 'One clear note.',
  kind: 'material',
  rarity: 'common',
  class: 'fibre',
  tier: 1,
  sprite: 'core/base-kit:items/reed',
  weight: 1,
};
const head = { format: 1, id: 'walker/whistle', title: 'Reed whistle', creator: 'walker' };

describe('an extension item that nothing gives', () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-ungiven-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  const dir = join(root, 'extensions', 'walker');

  const said = (folder: string, record: object) => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, 'whistle.json'), JSON.stringify(record));
    return runCheck(root).issues.filter((i) => i.where.includes('walker/'));
  };

  it('is named in a warning when its file is all there is', () => {
    const found = said('items', { ...head, type: 'items', items: [item] });
    expect(found).toEqual([expect.objectContaining({ level: 'warning', where: 'items.walker/whistle' })]);
    expect(found[0]!.message).toContain('no player can get this item');
  });

  it('passes without a word once a recipe makes it', () => {
    const recipe = {
      station: 'workshop',
      active_ms: 4000,
      level: 1,
      inputs: [{ item: 'core/reed-cord', qty: 1 }, { item: 'core/branch', qty: 1 }],
      outputs: [{ item: 'walker/whistle', qty: 1, share_pct: 100 }],
      known: 'start',
    };
    expect(said('recipes', { ...head, type: 'recipe', items: [item], recipe })).toEqual([]);
  });
});
