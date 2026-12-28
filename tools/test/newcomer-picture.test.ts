/**
 * The guide's "One item of your own" with a newcomer's own picture: draw at 64 px, `kit:import`, `kit:ink`, `pnpm check`. The
 * picture is drawn here, so no file of it is committed, and the content is a copy: nothing is written into the repository.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterAll, describe, expect, it } from 'vitest';

import { runCheck } from '../src/check';
import { importSprite } from '../src/kit/import';
import { applyInk } from '../src/kit/ink';
import { CORE_PALETTE, hexToRgb } from '../src/kit/palette';
import { CONTENT_DIR } from '../src/load';

/** A slanted whistle in two shades of wood, as drawn by hand: palette colours, clear background, 64 px. */
function whistle(): Buffer {
  const image = new PNG({ width: 64, height: 64 });
  image.data.fill(0);
  for (let y = 0; y < 64; y += 1) {
    for (let x = 0; x < 64; x += 1) {
      const across = x + y - 63;
      if (Math.abs(across) > 6 || Math.abs(x - y) > 40) continue;
      image.data.set([...hexToRgb(CORE_PALETTE[across < 0 ? 13 : 12] ?? '#000000'), 255], (y * 64 + x) * 4);
    }
  }
  return PNG.sync.write(image);
}

const put = (file: string, value: unknown): void => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

describe("a newcomer's own picture", () => {
  const root = mkdtempSync(join(tmpdir(), 'loomvale-newcomer-picture-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
  cpSync(join(CONTENT_DIR, 'world.lock.json'), join(root, 'world.lock.json'));

  const who = 'walk-newcomer';
  const kit = join(root, 'kit', who);
  mkdirSync(join(kit, 'items'), { recursive: true });
  mkdirSync(join(root, 'extensions', who, 'recipes'), { recursive: true });
  const imported = importSprite(whistle(), { width: 64, height: 64, palette: CORE_PALETTE });
  writeFileSync(join(kit, 'items', 'reed-whistle.png'), applyInk(imported.png, 64));
  put(join(kit, 'kit.json'), {
    format: 1,
    type: 'kit',
    id: `${who}/kit`,
    title: 'Whistle art',
    creator: who,
    kit: { sprites: { 'items/reed-whistle': { file: 'items/reed-whistle.png', w: 64, h: 64, density: 4 } } },
  });
  put(join(kit, 'sounds.json'), {
    format: 1,
    type: 'sounds',
    id: `${who}/sounds`,
    title: 'What the whistle sounds like',
    creator: who,
    sounds: { 'items/reed-whistle': { acted: 'sfx:pickup', falls: 'sfx:drop' } },
  });
  put(join(root, 'extensions', who, 'recipes', 'reed-whistle.json'), {
    format: 1,
    type: 'recipe',
    id: `${who}/reed-whistle`,
    title: 'Reed whistle',
    creator: who,
    items: [{
      id: `${who}/reed-whistle`, name: 'Reed whistle', description: 'One clear note, for calling across the water.',
      kind: 'material', rarity: 'common', class: 'fibre', tier: 1, sprite: `${who}/kit:items/reed-whistle`, weight: 1,
    }],
    recipe: {
      station: 'workshop', active_ms: 4000, level: 1,
      inputs: [{ item: 'core/reed-cord', qty: 1 }, { item: 'core/branch', qty: 1 }],
      outputs: [{ item: `${who}/reed-whistle`, qty: 1, share_pct: 100 }],
      known: 'start',
    },
  });
  const result = runCheck(root);

  it('passes the check with no error and no line under the newcomer\'s folders', () => {
    expect(result.issues.filter((issue) => issue.level === 'error')).toEqual([]);
    expect(result.issues.filter((issue) => issue.file.includes(who))).toEqual([]);
    expect(result.assembled.bundle?.items[`${who}/reed-whistle`]?.sprite).toBe(`${who}/kit:items/reed-whistle`);
  });
});
