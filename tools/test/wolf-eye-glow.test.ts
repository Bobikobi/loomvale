import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { DRAWN_EYE, DRAWN_EYE_AT } from '../../game/src/predator';
import { REPO_ROOT } from '../src/load.js';

/**
 * The red point is drawn over the night on top of the sheet's own eye, so it has to sit on that eye: a point beside it reads as a red
 * smear. For every frame of the side and front walk and idle, the point the world lights is within one art px of the drawn eye's middle.
 */
interface Row {
  file: string;
  w: number;
  frames: number;
  scale: number;
  creature_clip: { head: [number, number] };
}
const core = join(REPO_ROOT, 'content', 'kit', 'core');
const sprites = (JSON.parse(readFileSync(join(core, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Row> } }).kit.sprites;
/** one art px of the rich sheets, in world px */
const ART = DRAWN_EYE.unit;

const eyesOf = (png: PNG, row: Row, f: number): { x: number; y: number }[] => {
  const red: { x: number; y: number }[] = [];
  const [hx, hy] = row.creature_clip.head;
  for (let y = hy - 8; y <= hy + 8; y++) {
    for (let x = hx - 10; x <= hx + 10; x++) {
      const i = (y * png.width + f * row.w + x) * 4;
      if (png.data[i + 3]! > 0 && png.data[i]! > 120 && png.data[i]! > 2 * png.data[i + 1]!) red.push({ x: x + 0.5, y: y + 0.5 });
    }
  }
  return red;
};

describe('the wolf eye point sits on the drawn eyes', () => {
  for (const name of ['idle_left', 'walk_left', 'idle_front', 'walk_front']) {
    test(name, () => {
      const row = sprites[`creatures/wolf_${name}`]!;
      const png = PNG.sync.read(readFileSync(join(core, row.file)));
      const table = DRAWN_EYE_AT[`wolf_${name}`]!;
      expect(table).toHaveLength(row.frames);
      // a sheet px in world px, and the half of the pair from the front in sheet px
      const sheet = ART * row.scale;
      const half = (((DRAWN_EYE.size + DRAWN_EYE.frontGap) / 2) * ART) / sheet;
      for (let f = 0; f < row.frames; f++) {
        const red = eyesOf(png, row, f);
        const [x, y] = table[f]!;
        const lit = name.endsWith('front') ? [x - half, x + half] : [x];
        for (const at of lit) {
          const own = red.filter((e) => Math.abs(e.x - at) < 3);
          expect(own.length, `frame ${f}`).toBeGreaterThan(0);
          const mid = { x: own.reduce((n, e) => n + e.x, 0) / own.length, y: own.reduce((n, e) => n + e.y, 0) / own.length };
          expect((Math.hypot(mid.x - at, mid.y - y) * sheet) / ART, `frame ${f}`).toBeLessThanOrEqual(1);
        }
      }
    });
  }
});
