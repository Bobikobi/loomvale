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
import { type Disc, type Open, Walker, boxFree, canEnter } from '../src/walking';

type Way = readonly [number, number];
const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(GAME, ...p), 'utf8')) as T;
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const { feet } = read<{ feet: string[] }>('painted', 'valley-v1.rests.json');
const NOOK = 'ruin-post-nook';
/** a tile's time at a walk and at a run, ms */
const PACES = [364, 182];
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
function ground(out: string[], restored: string[]) {
  const state = { ...newcomer, player: { ...newcomer.player, restored } };
  const walkable = makeWalkable(b, true);
  const s = { tick: 0, pos: [23, 11] as [number, number], state };
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  const lines = standingBlocks({ ...blocks, lines: blocks.lines.filter((l) => !out.includes(l.id)) }, restored)!;
  const all = kitFeetOf(b, footIn, {}, feet)({ tick: 0, state } as never, landDiscs(1, 1)(lines, [scene, () => scene.feet], [trees, () => trees]));
  const discs = all.filter((d) => d.x > 1000 && d.x < 1900 && d.y > 400 && d.y < 1100);
  // the outline of the land is made once and taken over by every body
  const first = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  first.learn(discs);
  const free = (x: number, y: number) => boxFree(x, y, open, discs);
  const walk = (x: number, y: number, way: Way, ms: number): Way => {
    const w = new Walker();
    (w as unknown as { outline: unknown }).outline = first.outline;
    [w.x, w.y] = [x, y];
    for (let f = 0; f < 240; f++) w.frame(way, 1000 / 60, ms, open, discs);
    return [w.x, w.y];
  };
  return { free, walk };
}

/** The starts of a box, in the world's art px: every 8 px across and 3 down. */
const starts = (x0: number, x1: number, y0: number, y1: number): Way[] => {
  const all: Way[] = [];
  for (let x = x0; x <= x1; x += 8) for (let y = y0; y <= y1; y += 3) all.push([x, y]);
  return all;
};
const ROAD = starts(1180, 1392, 706, 745);
const COURT = starts(1390, 1500, 765, 830);


test('rig', () => {
  for (const restored of [[], ['core/arch-way']]) for (const out of [[], [NOOK], ['ruin-ring-pocket'], [NOOK, 'ruin-ring-pocket']]) {
    const g = ground(out, restored);
    const seen = new Set(['1180,720']);
    const queue: Way[] = [[1180, 720]];
    for (const [x, y] of queue) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx < 1090 || nx > 1800 || ny < 450 || ny > 1050 || seen.has(`${nx},${ny}`) || !g.free(nx, ny)) continue;
      seen.add(`${nx},${ny}`); queue.push([nx, ny]);
    }
    console.log(`MAP out=${out.join('+')} restored=${restored.length} reach=${seen.size}`);
    for (let y = 520; y <= 800; y += 6) { let r = ''; for (let x = 1230; x <= 1620; x += 4) r += seen.has(`${x},${y}`) ? '.' : g.free(x, y) ? 'o' : '#'; console.log(`ROW ${y} ${r}`); }
    for (const [name, from, way] of [['east', ROAD, [1, 0]], ['northeast', ROAD, [1, -1]], ['west from court', COURT, [-1, 0]], ['northwest', COURT, [-1, -1]]] as [string, Way[], Way][]) {
      const ends = new Map<string, number>();
      for (const [x, y] of from.filter(([x, y]) => g.free(x, y))) { const e = g.walk(x, y, way, 364); const k = `${Math.round(e[0] / 16) * 16},${Math.round(e[1] / 16) * 16}`; ends.set(k, (ends.get(k) ?? 0) + 1); }
      console.log(`END ${name} ${[...ends].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, n]) => `${k}:${n}`).join('  ')}`);
    }
  }
}, 600_000);
