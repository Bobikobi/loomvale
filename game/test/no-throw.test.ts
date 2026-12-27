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

test('someone the session really puts elsewhere is set down there at once, wherever her body stood on that ground', () => {
  const named = read<{ lean: [number, number, number, number][] }>('src', 'body-ground.json');
  const leant = [...new Set(named.lean.flatMap(([x, y, tx, ty]) => [`${x},${y}`, `${tx},${ty}`]))].map((id) => id.split(',').map(Number) as [number, number]);
  const opens: Tile[] = Array.from({ length: b.map.width * b.map.height }, (_, i): Tile => [i % b.map.width, Math.floor(i / b.map.width)]).filter(([x, y]) => land(x, y, [x, y]));
  let moves = 0;
  const kept = new Map<string, string[]>();
  for (const [x, y] of leant) for (const to of opens) {
    const w = new Walker();
    [w.x, w.y] = [(x + 0.5) * ART_PX, (y + 0.5) * ART_PX];
    // the scene's own rule (world.ts walk and besideTold)
    const moved = !ground.holds(x, y, to) && w.follow(to);
    if (moved) {
      moves++;
      expect(w.tile()).toEqual([...to]);
    } else if (x !== to[0] || y !== to[1]) kept.set(`${x},${y}`, [...(kept.get(`${x},${y}`) ?? []), `${to}`]);
  }
  // she is kept where she is only for the tiles she is told on from there, next door or one further; a waking place is never one
  console.log(`KEPT ${[...kept].map(([at, to]) => `${at}: ${to.join(' ')}`).join(' | ')}`);
  for (const [at, tos] of kept) for (const to of tos) {
    const [[x, y], [tx, ty]] = [at, to].map((id) => id.split(',').map(Number)) as [[number, number], [number, number]];
    expect(Math.max(Math.abs(x - tx), Math.abs(y - ty)), `${at} kept for ${to}`).toBeLessThanOrEqual(2);
  }
  const wakes = [b.map.spawn, ...Object.values(b.pockets).map((p) => p.wake)].map(({ x, y }) => `${x},${y}`);
  expect(wakes.filter((at) => [...kept.values()].flat().includes(at)), 'she wakes there, whatever ground she fell on').toEqual([]);
  expect(moves).toBeGreaterThan(5000);
});
