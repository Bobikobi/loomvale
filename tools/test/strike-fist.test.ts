import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { STRIKES } from '../../game/src/fight-feel';
import { REPO_ROOT } from '../src/load.js';

/** The swing streak ends at the fist (fight-feel.ts STRIKES), so each sheet must hold an arm there on its contact frame. */
const kit = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', 'kit.json'), 'utf8')) as {
  kit: { sprites: Record<string, { file: string; w: number; h: number; frames: number }> };
};

describe('the strike sheets', () => {
  const strikes = Object.keys(kit.kit.sprites).filter((k) => /^chars\/[a-z]+_strike_[a-z]+$/.test(k));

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
