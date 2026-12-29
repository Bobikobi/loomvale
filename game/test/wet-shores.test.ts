import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { plateCrop } from '../../tools/src/painted-plate';
import { openPaintedScene } from '../../tools/src/painted-store';
import { houseHash } from '../src/light';
import { GRASS, ROUND, groundHeights, openBeside, spotWater, waterDepth } from '../src/puddle-core';
import { WetField, wholeDay } from '../src/wet-core';
import { NO_PUDDLE, PATCH_ART, SET_SPOTS, patchKind } from '../src/wet-view-core';

vi.mock('phaser', () => ({ default: {} }));

const LAND = 'valley-v1';
/** The longest a shore may run dead straight, art px, at the end of a full rain: what the valley's own shores do away from the rectangles. */
const STRAIGHT = 16;
/** art px looked at round a rectangle, at least: the piece read is square, and never cut, for a cut through a puddle is itself a straight line */
const PAD = 40;
/** the rain's whole length in the trial, ms */
const FULL_RAIN = 435_000;
const DAY = 1_200_000;

type Rect = readonly [number, number, number, number];
type Open = (rects: readonly Rect[], x: number, y: number) => number;

const smooth = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
/** The margin there was before: a plain 8 px round the rectangle. */
const plain: Open = (rects, x, y) => rects.reduce((open, [x0, y0, x1, y1]) => open * smooth((Math.max(x0 - x, x - x1, y0 - y, y - y1) + 2) / 10), 1);

/** The longest straight piece of the line between wet and dry, upright or level. */
function straightest(wet: Uint8Array, side: number): number {
  let most = 0;
  for (const [step, along] of [[1, side], [side, 1]] as const) {
    for (let i = 1; i < side; i++) {
      for (let j = 0, run = 0; j < side; j++) {
        const at = i * step + j * along;
        run = wet[at] !== wet[at - step] ? run + 1 : 0;
        most = Math.max(most, run);
      }
    }
  }
  return most;
}

describe('the shores beside what takes no puddle, on the valley as it is painted', () => {
  test(`at the end of a full rain none runs straight for more than ${STRAIGHT} art px`, { timeout: 300_000 }, async () => {
    const read = openPaintedScene(LAND);
    const { width, height, tiles } = JSON.parse(Buffer.from(await read('scene.json')).toString());
    const ground = JSON.parse(readFileSync(fileURLToPath(new URL(`../painted/${LAND}.ground.json`, import.meta.url)), 'utf8'));
    const units = tiles.units.map((u: { layers: { name: string }[] }) => ({ ...u, layers: u.layers.filter((l) => l.name === 'ground') }));

    const seed = houseHash(LAND, 0);
    const [w, h] = [Math.ceil(width / PATCH_ART), Math.ceil(height / PATCH_ART)];
    const field = new WetField(seed, { x: 0, y: 0, w, h }, (x, y) => patchKind(ground, seed, x, y), () => 0, { dayMs: DAY, falls: (d) => wholeDay(d === 0 ? 1 : 0, DAY) }, SET_SPOTS[LAND]);
    field.advance(FULL_RAIN);
    const water = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : field.puddle[y * w + x]!);

    const rects = NO_PUDDLE[LAND]!;
    const now: number[] = [];
    const before: number[] = [];
    let pools = 0;
    for (const [x0, y0, x1, y1] of rects) {
      const side = Math.max(x1 - x0, y1 - y0) + 2 * PAD;
      const S = side + 2 * ROUND;
      const [left, top] = [x0 - PAD, y0 - PAD];
      const crop = await plateCrop(read, units, { x: left - ROUND, y: top - ROUND, w: S, h: S });
      const own = Int32Array.from({ length: S }, (_, i) => i);
      const high = groundHeights(new Uint8ClampedArray(crop.data), side, own, own);
      const pool = (open: Open): Uint8Array => Uint8Array.from(high, (height, k) => {
        const [x, y] = [left + (k % side) + 0.5, top + Math.floor(k / side) + 0.5];
        if (height === GRASS) return 0;
        const wet = spotWater(water, x, y);
        const share = smooth(wet / 0.05) * open(rects, x, y);
        // the painted shader's own rule, with its shore soft
        return share > 0.02 && waterDepth(wet, x, y, height) * share - (1 - share) > 0 ? 1 : 0;
      });
      const drawn = pool(openBeside);
      pools += drawn.reduce((a, b) => a + b, 0);
      now.push(straightest(drawn, side));
      before.push(straightest(pool(plain), side));
    }
    console.log(`wet-shores: straightest beside each rectangle, art px: ${now.join(' ')} (with the plain margin ${before.join(' ')})`);
    expect(pools).toBeGreaterThan(1000);
    expect(Math.max(...now)).toBeLessThanOrEqual(STRAIGHT);
    // the check refuses the margin there was
    expect(Math.max(...before)).toBeGreaterThan(STRAIGHT);
  });
});
