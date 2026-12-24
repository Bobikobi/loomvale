/**
 * The hand that holds a work tool (DECISIONS 2026-12-20, "Work clips can carry their action's tool on the existing hand track"): every frame
 * of a fell sheet names a point of the drawn hand, so the axe is never hung on air. A point is held when the 3 x 3 px round it are all drawn
 * and at least 9 px of lit skin or bone lie within 3 px of it. It cannot tell a hand from a lit chest, and it does not judge the lean or the layer: those were read by
 * eye, frame by frame. It catches a point that a changed sheet leaves on air or on the outline.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kit } from '@game/schema';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load';
import { readPng } from '../src/pngcache';

const KIT = join(REPO_ROOT, 'content', 'kit', 'core');
const sprites = (JSON.parse(readFileSync(join(KIT, 'kit.json'), 'utf8')) as { kit: Kit }).kit.sprites;
/** The man's sheets give way to the woman's (#1817); her points come with them, and this line goes. */
const WAITING = ['core/human'];
const fell = Object.entries(sprites).filter(([, s]) => s.clip?.verb === 'fell' && !WAITING.includes(s.clip.race));

/** Frames whose point is not on lit, drawn skin or bone; `hand` stands in for the sheet's own points. */
function empty(name: string, hand = sprites[name]!.clip?.hand): number[] {
  const s = sprites[name]!;
  const png = readPng(join(KIT, s.file));
  const frames = s.frames ?? 1;
  const cols = s.cols ?? frames;
  const px = (f: number, x: number, y: number) => ((Math.floor(f / cols) * s.h + y) * png.width + (f % cols) * s.w + x) * 4;
  const out: number[] = [];
  for (let f = 0; f < frames; f++) {
    const at = hand?.[f];
    if (!at || !s.clip?.hand_tool?.[f]) { out.push(f); continue; }
    let drawn = 0;
    let lit = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = at[0] + dx;
        const y = at[1] + dy;
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        const i = px(f, x, y);
        if (png.data[i + 3] !== 255) continue;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) drawn++;
        if (0.3 * png.data[i]! + 0.59 * png.data[i + 1]! + 0.11 * png.data[i + 2]! >= 90) lit++;
      }
    }
    if (drawn < 9 || lit < 9) out.push(f);
  }
  return out;
}

describe('the fell sheets hold their tool in the drawn hand', () => {
  test('two races, three views each', () => expect(fell.map(([name]) => name)).toHaveLength(6));
  for (const [name, s] of fell) test(`${name}: ${s.frames} frames`, () => expect(empty(name)).toEqual([]));
  test('refuses a point one pixel off the fist, and one on air', () => {
    const name = 'chars/skeleton_fell_front';
    const hand = sprites[name]!.clip!.hand!.map(([x, y]) => [x, y] as [number, number]);
    hand[2] = [40, 69]; // the first reading of this frame: 8 of its 9 px are drawn
    hand[5] = [2, 2];
    expect(empty(name, hand)).toEqual([2, 5]);
  });
});
