import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { clipFor, type ClipSprites } from '../../game/src/clips';
import { STRIKES, WINDUP_MARK, strikeOf } from '../../game/src/fight-feel';
import { CORE_PALETTE, coreRamp } from '../src/kit/palette.js';
import { REPO_ROOT } from '../src/load.js';
import { loadBundle } from './helpers/world.js';

/** The swing streak ends at the fist (fight-feel.ts STRIKES), so each sheet must hold an arm there on its contact frame. */
const kit = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', 'kit.json'), 'utf8')) as {
  kit: { sprites: Record<string, { file: string; w: number; h: number; frames: number }> };
};

describe('the strike sheets', () => {
  const strikes = Object.keys(kit.kit.sprites).filter((k) => /^chars\/[a-z]+_strike_[a-z]+$/.test(k));

  test('the sheet the game picks for a strike is one with a fist: the bundle’s key, not the kit file’s name', () => {
    const sprites = loadBundle().sprites as ClipSprites;
    for (const race of ['core/elf', 'core/human', 'core/skeleton'])
      for (const facing of ['left', 'right', 'up', 'down'] as const) {
        const found = clipFor(sprites, 'strike', race, facing, 0);
        expect(found && strikeOf(found.key), `${race} ${facing}`).toBeDefined();
      }
  });

  test('each has its fist measured', () => {
    expect(Object.keys(STRIKES).sort()).toEqual(strikes.sort());
  });

  test.each(Object.entries(STRIKES))('%s: the fist is drawn where the streak ends, further out than where it began', (key, { contact, path }) => {
    const sprite = kit.kit.sprites[key]!;
    expect(contact).toBeLessThan(sprite.frames);
    const png = PNG.sync.read(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', sprite.file)));
    const cols = png.width / sprite.w;
    const [x, y] = path.at(-1)!;
    const px = (contact % cols) * sprite.w + x;
    const py = Math.floor(contact / cols) * sprite.h + y;
    expect(png.data[(py * png.width + px) * 4 + 3]).toBeGreaterThan(200);
    expect(x).toBeLessThan(path[0]![0]);
  });
});

test('the wind-up mark is drawn in the game’s blood red and its outline, both of the core palette', () => {
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
  expect(coreRamp('red')!.steps).toContain(hex(WINDUP_MARK.fill));
  expect(CORE_PALETTE).toContain(hex(WINDUP_MARK.edge));
});
