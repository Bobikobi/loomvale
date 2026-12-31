import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { EFFECTS, cellOf } from '../../src/effects';
import { flameWood } from '../../src/flame-outline';

const requireTools = createRequire(new URL('../../../tools/package.json', import.meta.url));
const { PNG } = requireTools('pngjs') as typeof import('../../../tools/node_modules/@types/pngjs');
const def = EFFECTS.campfire;
const [width, height] = def.frame;
const sheet = PNG.sync.read(readFileSync(new URL('../../public/fx/pvfx/campfire.png', import.meta.url)));

/** The camp fire's drawings as the game's sheet holds them, one frame's RGBA each. */
export const flameStills = Array.from({ length: def.frames }, (_, i) => {
  const [col, row] = cellOf(def, i);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const at = ((row * height + y) * sheet.width + col * width) * 4;
    pixels.set(sheet.data.subarray(at, at + width * 4), y * width * 4);
  }
  return pixels;
});

/** The logs of those drawings, which the flame stands on. */
export const sheetWood = flameWood(flameStills);
