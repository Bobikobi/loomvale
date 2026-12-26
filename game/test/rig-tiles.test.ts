/**
 * The road that comes to the ruins from the west leads into the court. A player who holds east on it goes round the ring of stones and in; they are not led behind the west stone post of the
 * arch, where a strip of grass between the road's edge, the post and the ring ends in a corner (`ruin-post-nook` in valley-v1.blocks.json shuts it).
 * Bad case: the land without that line, where 233 of 265 starts end in the corner.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { type Disc, type Open, boxFree, canEnter } from '../src/walking';

type Way = readonly [number, number];
const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(GAME, ...p), 'utf8')) as T;
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const { feet } = read<{ feet: string[] }>('painted', 'valley-v1.rests.json');
const NOOK = 'ruin-post-nook';
/** a tile's time at a walk and at a run, ms */
export const PACES = [364, 182];
const b: Bundle = loadBundle();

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

/** The ground about the ruins' west side; `shut`: with the nook's line. */
function ground(shut: boolean, restored: string[]) {
  const state = { ...newcomer, player: { ...newcomer.player, restored } };
  const walkable = makeWalkable(b, true);
  const s = { tick: 0, pos: [23, 11] as [number, number], state };
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  const lines = standingBlocks(shut ? blocks : { ...blocks, lines: blocks.lines.filter((l) => l.id !== NOOK) }, restored)!;
  const all = kitFeetOf(b, footIn, {}, feet)({ tick: 0, state } as never, landDiscs(1, 1)(lines, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  for (const d of all) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = (Math.floor(d.y / 64) + j) * 1000 + Math.floor(d.x / 64) + i; (near.get(k) ?? near.set(k, []).get(k)!).push(d); }
  const at = (x: number, y: number) => near.get(Math.floor(y / 64) * 1000 + Math.floor(x / 64)) ?? [];
  return { open, at, can: (x: number, y: number) => walkable(x, y, state.player), free: (x: number, y: number) => boxFree(x, y, open, at(x, y)) };
}


test('rig', () => {
  const g = ground(true, []);
  const W = b.map.width * 16, H = b.map.height * 16;
  const seen = new Uint8Array(W * H);
  let start = -1;
  for (let k = 0; k < W * H && start < 0; k++) if (k % W === 1330 / 4 | 0) if (Math.floor(k / W) > 180 && g.free((k % W) * 4, Math.floor(k / W) * 4)) start = k;
  seen[start] = 1;
  const queue = [start];
  while (queue.length) {
    const k = queue.pop()!;
    for (const n of [k - 1, k + 1, k - W, k + W]) if (n >= 0 && n < W * H && !seen[n] && g.free((n % W) * 4, Math.floor(n / W) * 4)) { seen[n] = 1; queue.push(n); }
  }
  let size = 0;
  const out = new Map<string, number[]>();
  for (let k = 0; k < W * H; k++) {
    if (!seen[k]) continue;
    size++;
    const [x, y] = [(k % W) * 4, Math.floor(k / W) * 4];
    for (const [d, dx, dy] of [['R', 1, 0], ['L', -1, 0], ['D', 0, 1], ['U', 0, -1]] as const) {
      const [nx, ny] = [x + dx * 4, y + dy * 4];
      if (g.free(nx, ny) || boxFree(nx, ny, g.open, [])) continue;
      // the tiles ahead that hold her: found by walking on a little further on both sides of her own line
      const here = [Math.floor(x / 64), Math.floor(y / 64)] as const;
      const held = new Set<string>();
      for (const off of [-12, 0, 12]) {
        const [tx, ty] = [Math.floor((x + dx * 20 + (dy ? off : 0)) / 64), Math.floor((y + dy * 20 + (dx ? off : 0)) / 64)];
        if (tx === here[0] && ty === here[1]) continue;
        if (!g.can(tx, ty)) held.add(`${tx},${ty}:shut`); else if (Math.abs(tx - here[0]) + Math.abs(ty - here[1]) === 1 && !g.open(tx, ty, [here[0], here[1]] as never)) held.add(`${tx},${ty}:level`);
      }
      for (const t of held.size ? held : ['?']) { const key = `${t}:${d}`; (out.get(key) ?? out.set(key, []).get(key)!).push(x, y); }
    }
  }
  console.log(`SIZE ${size} keys ${out.size} start ${start}`);
  for (const [k, v] of out) console.log(`HOLD ${k} ${v.join(' ')}`);
}, 900_000);
