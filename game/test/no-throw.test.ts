/**
 * No walk throws her: in the scene (world.ts `walk`) a body on ground the map calls shut whose told tile it does not hold is taken for one the session put elsewhere, and is set down on that tile's
 * middle. So over all such ground, from every side and at a slant, each frame's told tile is one her body holds: no frame without a jump moves her further than her own step.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWalkable, newState, step } from '@game/kernel';
import { expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { type BodyGround, bodyGroundOf } from '../src/body-ground';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, blockFeet, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, Walker, boxFree, trunkDiscsOf } from '../src/walking';

type Tile = readonly [number, number];
type Holds = (x: number, y: number, at: Tile) => boolean;
const HERE = dirname(fileURLToPath(import.meta.url));
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, '..', ...p), 'utf8')) as T;
const b = loadBundle();
const walkable = makeWalkable(b, true);
const ground: BodyGround = bodyGroundOf(b, walkable);
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const player = { ...started.state.player, restored: ['core/old-bridge'] };
const land: Open = (x, y) => walkable(x, y, player);
const open: Open = (x, y, from) => ground.open(land, x, y, from);
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const discs: readonly Disc[] = trunkDiscsOf([...scene.feet, ...woods, ...blockFeet(standingBlocks(read<BlocksFile>('painted', 'valley-v1.blocks.json'), player.restored)!)], 1, 1 + PAINTED_TOP_ROWS);
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;
/** a body that takes over the outline already made of the land, as in painted-slant.test.ts */
let outline: unknown;
const walker = (): Walker => {
  const w = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  if (outline) w.outline = outline;
  else {
    w.learn(discs);
    outline = w.outline;
  }
  return w as unknown as Walker;
};
const near = (x: number, y: number): Disc[] => discs.filter((d) => Math.abs(d.x - x) < ART_PX && Math.abs(d.y - y) < ART_PX);

/** every place a held walk is set down at another tile by the rule each of `rules` stands for: `body tile told tile` */
function thrown(rules: readonly Holds[]): { sets: Set<string>[]; walks: number } {
  const sets = rules.map(() => new Set<string>());
  let walks = 0;
  const starts = new Map<string, Tile>();
  for (let ty = 0; ty < b.map.height; ty++) for (let tx = 0; tx < b.map.width; tx++) if (ground.beside(tx, ty)) {
    for (const [dx, dy] of DIRS) if (land(tx + dx, ty + dy, [tx + dx, ty + dy]) && !ground.beside(tx + dx, ty + dy)) starts.set(`${tx + dx},${ty + dy}`, [tx + dx, ty + dy]);
  }
  for (const [tx, ty] of starts.values()) for (const ox of [8, 24, 40, 56]) for (const oy of [8, 32, 56]) {
    const [x, y] = [tx * ART_PX + ox, ty * ART_PX + oy];
    if (!boxFree(x, y, open, near(x, y))) continue;
    for (const dir of DIRS) {
      walks++;
      const w = walker();
      [w.x, w.y] = [x, y];
      let pos: Tile = [tx, ty];
      for (let f = 0; f < 45; f++) {
        const was = w.tile();
        const entered = w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
        for (const to of [was, ...entered].some((t) => ground.beside(...t)) ? ground.told(w.x, w.y, pos) : entered) pos = to;
        const on = w.tile();
        if (on[0] === pos[0] && on[1] === pos[1]) continue;
        rules.forEach((holds, i) => { if (!holds(on[0], on[1], pos)) sets[i]!.add(`${on} told ${pos}`); });
      }
    }
  }
  return { sets, walks };
}

test('over all the ground the map calls shut, from every side and at a slant, no held walk sets her down on another tile', () => {
  const before: Holds = (x, y, at) => ground.beside(x, y)?.some((t) => t[0] === at[0] && t[1] === at[1]) ?? false;
  const { sets: [now, old], walks } = thrown([ground.holds, before]);
  console.log(`THROW ${walks} walks; by the rule before the mend, ${old!.size}: ${[...old!].sort().join(' | ')}; now ${now!.size}: ${[...now!].sort().join(' | ')}`);
  expect(walks).toBeGreaterThan(1000);
  expect([...now!]).toEqual([]);
  // the bridge's north parapet, 27.12: from the deck she was set down on 7,11
  expect([...old!]).toContain('8,10 told 8,11');
}, 240_000);
