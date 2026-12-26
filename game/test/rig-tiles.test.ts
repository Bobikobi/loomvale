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
import { BODY_BOX, type Disc, type Open, boxFree, canEnter } from '../src/walking';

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



test.each([['shut', ['core/old-bridge']], ['open', ['core/old-bridge', 'core/arch-way']]] as [string, string[]][])('the arch %s', (name, restored) => {
  const g = ground(true, restored);
  const W = b.map.width * 16, H = b.map.height * 16;
  const N = W * H;
  const free = new Uint8Array(N);
  for (let k = 0; k < N; k++) free[k] = g.free((k % W) * 4, Math.floor(k / W) * 4) ? 1 : 0;
  const near = (tx: number, ty: number): number => {
    let best = -1, far = 40;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) {
      const [cx, cy] = [tx * 16 + 8 + i, ty * 16 + 8 + j];
      if (cx < 0 || cy < 0 || cx >= W || cy >= H || !free[cy * W + cx]) continue;
      if (Math.hypot(i, j) < far) { far = Math.hypot(i, j); best = cy * W + cx; }
    }
    return best;
  };
  const flood = (from: number): { order: Int32Array; n: number; back: Int32Array } => {
    const order = new Int32Array(N), back = new Int32Array(N).fill(-1);
    let n = 1;
    order[0] = from; back[from] = from;
    for (let i = 0; i < n; i++) {
      const k = order[i]!;
      const x = k % W;
      for (const m of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (m >= 0 && m < N && free[m] && back[m] === -1) { back[m] = k; order[n++] = m; }
    }
    return { order, n, back };
  };
  const places = [...new Set(b.map.slots.map((s) => near(s.x + Math.floor(s.w / 2), s.y + Math.floor(s.h / 2))))].filter((k) => k >= 0);
  const home = near(b.map.spawn.x, b.map.spawn.y);
  const all = flood(home);
  const traffic = new Int32Array(N);
  for (const from of places) {
    if (all.back[from] === -1) continue;
    const { back } = flood(from);
    for (const to of places) for (let k = to; back[k] !== -1 && k !== from; k = back[k]!) traffic[k] = traffic[k]! + 1;
  }
  console.log(`SIZE ${name} ${all.n} of ${free.reduce((a, v) => a + v, 0)} places ${places.length} reached ${places.filter((k) => all.back[k] !== -1).length}`);
  const out = new Map<string, number[]>();
  for (let i = 0; i < all.n; i++) {
    const k = all.order[i]!;
    const [x, y] = [(k % W) * 4, Math.floor(k / W) * 4];
    for (const [d, dx, dy] of [['R', 1, 0], ['L', -1, 0], ['D', 0, 1], ['U', 0, -1]] as const) {
      const [nx, ny] = [x + dx * 4, y + dy * 4];
      if (g.free(nx, ny) || boxFree(nx, ny, g.open, [])) continue;
      const held = new Set<string>();
      const span = (at: number, half: number): [number, number] => [Math.floor((at - half + 0.01) / 64), Math.floor((at + half - 0.01) / 64)];
      const [l, r] = span(nx, BODY_BOX.w / 2);
      const [t, u] = span(ny, BODY_BOX.h / 2);
      for (let tx = l; tx <= r; tx++) for (let ty = t; ty <= u; ty++) if (!g.can(tx, ty)) held.add(`${tx},${ty}:shut`);
      let most = 0;
      for (let j = -6; j <= 6; j++) for (let q = -6; q <= 6; q++) most = Math.max(most, traffic[k + j * W + q] ?? 0);
      for (const h of held.size ? held : ['0,0:level']) { const key = `${h}:${d}`; (out.get(key) ?? out.set(key, []).get(key)!).push(x, y, most); }
    }
  }
  for (const [k, v] of out) console.log(`HOLD ${name} ${k} ${v.join(' ')}`);
}, 900_000);
