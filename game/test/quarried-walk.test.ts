/**
 * The way under the broken arch while the player clears it (`restore.work`), walked on the painted land from both sides, in every state it can be left in: what still stands holds her, by its
 * own drawn line; what is gone lets her on; and where she comes to stand the next thing is in reach of a blow.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Bundle, type Tile, clearedKeys, findSlot, makeWalkable, near, newState, nextStage, stageRect, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { ART_PX, type Disc, FOOT_DRAWN, type Open, Walker, boxFree, canEnter } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

type P = readonly [number, number];
const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(GAME, ...p), 'utf8')) as T;
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const { feet } = read<{ feet: string[] }>('painted', 'valley-v1.rests.json');
const WAY = 'core/arch-way';
/** a tile's time at a walk, ms */
const PACE = 364;
const b: Bundle = loadBundle();
const def = b.restores[WAY]!;
const { stages } = def.work!;
const slot = findSlot(b.map, WAY)!;
/** How far from a standing thing's line her feet may stop, px. */
const REACH = 40;
const OY = 1 + PAINTED_TOP_ROWS;

function footIn(ref: string): Foot {
  const info = b.sprites[ref]!;
  const [, creator, , ...file] = info.url.split('/');
  const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const data = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
  return footOf(data, info.w, info.h, 4 / info.density!)!;
}

const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const newcomer = started.state;

/** The drawn feet of a body, in the land's own px. */
const drawn = (x: number, y: number): P => [x - ART_PX, y + FOOT_DRAWN - OY * ART_PX];
const sides = (l: BlockLine): [P, P][] => {
  const pts = l.pts as P[];
  return pts.slice(0, -1).map((p, i): [P, P] => [p, pts[i + 1]!]).concat(l.closed ? [[pts[pts.length - 1]!, pts[0]!]] : []);
};
const crosses = (a: P, z: P, [c, d]: [P, P]): boolean => {
  const s = (p: P, q: P, r: P): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, z, c) * s(a, z, d) < 0 && s(c, d, a) * s(c, d, z) < 0;
};
const apart = ([x, y]: P, [[ax, ay], [bx, by]]: [P, P]): number => {
  const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
};

/** The ground about the arch with this much gone from each end. */
function ground(gone: [number, number]) {
  const player = { ...newcomer.player, restored: ['core/old-bridge'], ...(gone[0] + gone[1] > 0 ? { quarried: { [WAY]: gone } } : {}) };
  const state = { ...newcomer, player };
  const walkable = makeWalkable(b, true);
  const s = { tick: 0, pos: [23, 12] as [number, number], state };
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  const lines = standingBlocks(blocks, clearedKeys(b.restores, player))!;
  const all = kitFeetOf(b, footIn, {}, feet)({ tick: 0, state } as never, landDiscs(1, OY)(lines, [scene, () => scene.feet], [trees, () => trees]));
  const discs = all.filter((d) => d.x > 1200 && d.x < 1800 && d.y > 600 && d.y < 1300);
  const first = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  first.learn(discs);
  const body = (x: number, y: number): Walker => {
    const w = new Walker();
    (w as unknown as { outline: unknown }).outline = first.outline;
    [w.x, w.y] = [x, y];
    return w;
  };
  return { open, discs, body, free: (x: number, y: number) => boxFree(x, y, open, discs), stand: lines.lines.filter((l) => l.until?.startsWith(`${WAY}#`)) };
}

const STATES = Array.from({ length: stages.length }, (_, first) => Array.from({ length: stages.length - first }, (_, last): [number, number] => [first, last])).flat();
const SIDES = [
  { from: 'north', y0: slot.y - 1, way: [[0, 1], [-1, 1], [1, 1]] },
  { from: 'south', y0: slot.y + slot.h - 1, way: [[0, -1], [-1, -1], [1, -1]] },
] as const;

describe.each(STATES)('%i gone from the north and %i from the south', (first, last) => {
  const g = ground([first, last]);

  test('every thing of the way that stands has its line, and none that is gone', () => {
    const left = stages.slice(first, stages.length - last).map((st) => `${WAY}#${st.id}`);
    expect([...new Set(g.stand.map((l) => l.until!))].sort()).toEqual([...left].sort());
  });

  test.each(SIDES)('from the $from: no standing line is crossed, and she comes to stand at the next thing', ({ y0, way }) => {
    const crossed: string[] = [];
    const bare: string[] = [];
    let walks = 0;
    let straight = 0;
    for (let x = slot.x * ART_PX + 8; x < (slot.x + slot.w) * ART_PX; x += 8) for (let y = y0 * ART_PX + 4; y < (y0 + 1) * ART_PX; y += 12) {
      if (!g.free(x, y)) continue;
      for (const dir of way) {
        walks++;
        const w = g.body(x, y);
        let prev = drawn(w.x, w.y);
        for (let f = 0; f < 240; f++) {
          w.frame(dir, 1000 / 60, PACE, g.open, g.discs);
          const now = drawn(w.x, w.y);
          const hit = g.stand.find((l) => sides(l).some((q) => crosses(prev, now, q)));
          if (hit) { crossed.push(`${x},${y} ${dir}: ${hit.id}`); break; }
          prev = now;
        }
        if (dir[0] !== 0) continue;
        straight++;
        const at: Tile = [Math.floor(w.x / ART_PX), Math.floor(w.y / ART_PX)];
        const next = nextStage(def, slot, [first, last], at)!;
        const far = Math.round(Math.min(...g.stand.flatMap((l) => sides(l).map((q) => apart(prev, q)))));
        if (!near(at, stageRect(slot, next.stage)) || far > REACH) bare.push(`${x},${y} stands at ${at} (feet ${prev.map(Math.round)}), ${far} px from a line, ${next.stage.id} next`);
      }
    }
    expect(walks).toBeGreaterThan(20);
    expect(straight).toBeGreaterThan(5);
    expect(crossed).toEqual([]);
    expect(bare).toEqual([]);
  });
});
