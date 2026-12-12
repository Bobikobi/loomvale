import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import barkData from '../../game/src/painted-bark.json';
import { BARK_PLANS, classOf, readBarkSet, recolour, type RawBarkSet } from '../../game/src/painted-bark-core';
import { REPO_ROOT } from '../src/load';

const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);

/** Bark pixels that stand alone (no bark among the 8 neighbours) with leaf colour on most sides: the dot grid a crown must not show. */
function dots(piece: string): number[] {
  const { width: w, height: h, data } = PNG.sync.read(readFileSync(join(REPO_ROOT, `content/kit/core/props/${piece}.png`)));
  const trunk = new Set(recolour(new Uint8ClampedArray(data), w, h, piece, set).trunk);
  return [...trunk].filter((i) => {
    let bark = 0;
    let leaf = 0;
    let opaque = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = (i % w) + dx;
        const y = Math.floor(i / w) + dy;
        if ((!dx && !dy) || x < 0 || y < 0 || x >= w || y >= h) continue;
        const q = y * w + x;
        if (data[q * 4 + 3]! < 8) continue;
        opaque++;
        if (trunk.has(q)) bark++;
        else if (classOf(data[q * 4]!, data[q * 4 + 1]!, data[q * 4 + 2]!) === 'leaf') leaf++;
      }
    }
    return bark === 0 && 2 * leaf >= opaque;
  });
}

describe('the kit\'s crowns in the painting\'s colours', () => {
  // the pieces that hold both a crown and a trunk
  for (const piece of ['tree_oak', 'young_tree', 'sapling']) {
    it(`${piece}: no bark-coloured dot among the leaves`, () => {
      expect(Object.keys(BARK_PLANS)).toContain(piece);
      expect(dots(piece)).toHaveLength(0);
    });
  }
});
