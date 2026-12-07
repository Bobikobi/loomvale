import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { DRAWN_EYE } from '../../game/src/predator';
import { REPO_ROOT } from '../src/load.js';

/**
 * The red glow is drawn over the night on top of the sheet's own eye, so it has to sit on that eye: a glow beside it reads as a red
 * blob on the muzzle. For every frame of the side and front walk and idle, each drawn eye is near the point the world lights.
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

describe('the wolf glow sits on the drawn eyes', () => {
  for (const name of ['idle_left', 'walk_left', 'idle_front', 'walk_front']) {
    test(name, () => {
      const row = sprites[`creatures/wolf_${name}`]!;
      const png = PNG.sync.read(readFileSync(join(core, row.file)));
      const [hx, hy] = row.creature_clip.head;
      // a sheet px in world px, and the lit points in sheet px: one from the side, a pair either side of `head` from the front
      const sheet = ART * row.scale;
      const half = (((DRAWN_EYE.size + DRAWN_EYE.frontGap) / 2) * ART) / sheet;
      const lit = name.endsWith('front') ? [hx - half, hx + half] : [hx];
      for (let f = 0; f < row.frames; f++) {
        const eyes = eyesOf(png, row, f);
        expect(eyes.length).toBeGreaterThan(0);
        for (const e of eyes) {
          const away = Math.min(...lit.map((x) => Math.hypot(e.x - x, e.y - hy)));
          expect((away * sheet) / ART).toBeLessThanOrEqual(3);
        }
      }
    });
  }
});
