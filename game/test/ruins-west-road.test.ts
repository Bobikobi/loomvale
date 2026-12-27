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
import { PAINTED_TOP_ROWS } from '../src/map-shift';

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
function ground(shut: boolean, restored: string[]) {
  const state = { ...newcomer, player: { ...newcomer.player, restored } };
  const walkable = makeWalkable(b, true);
  const s = { tick: 0, pos: [23, 16] as [number, number], state };
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  const lines = standingBlocks(shut ? blocks : { ...blocks, lines: blocks.lines.filter((l) => l.id !== NOOK) }, restored)!;
  const all = kitFeetOf(b, footIn, {}, feet)({ tick: 0, state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(lines, [scene, () => scene.feet], [trees, () => trees]));
  const discs = all.filter((d) => d.x > 1000 && d.x < 1900 && d.y > 720 && d.y < 1420);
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
const ROAD = starts(1180, 1392, 1026, 1065);
const COURT = starts(1390, 1500, 1085, 1150);

describe.each([['shut', []], ['restored', ['core/arch-way']]] as [string, string[]][])('the arch %s', (_name, restored) => {
  const [before, now] = [ground(false, restored), ground(true, restored)];
  const through = (g: typeof now, from: Way[], way: Way, ms: number, there: (end: Way) => boolean) => {
    const free = from.filter(([x, y]) => g.free(x, y));
    return { of: free.length, made: free.filter(([x, y]) => there(g.walk(x, y, way, ms))) };
  };

  test.each(PACES)('held east on the west road leads into the court, at %i ms a tile', (ms) => {
    const court = (end: Way) => end[0] > 1450;
    const [was, is] = [through(before, ROAD, [1, 0], ms, court), through(now, ROAD, [1, 0], ms, court)];
    console.log(`held east: ${was.made.length} of ${was.of} without the line, ${is.made.length} of ${is.of} with it`);
    expect(was.made.length / was.of, 'the bad case').toBeLessThan(0.2);
    expect(is.of).toBeGreaterThan(200);
    expect(is.made.length / is.of).toBeGreaterThanOrEqual(0.9);
  });

  test.each(PACES)('no walk south-east in or north-west out is lost, at %i ms a tile', (ms) => {
    for (const [from, way, there] of [[ROAD, [1, 1], (e: Way) => e[1] > 1110], [COURT, [-1, -1], (e: Way) => e[0] < 1300]] as [Way[], Way, (e: Way) => boolean][]) {
      const was = through(before, from, way, ms, there).made.filter(([x, y]) => now.free(x, y));
      expect(was.length).toBeGreaterThan(100);
      expect(was.filter(([x, y]) => !there(now.walk(x, y, way, ms)))).toEqual([]);
    }
  });

  test('the line shuts the strip alone, and leaves no free place walled in behind it', () => {
    const flood = (g: typeof now) => {
      const seen = new Set(['1180,1040']);
      const queue: Way[] = [[1180, 1040]];
      for (const [x, y] of queue) for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 1090 || nx > 1800 || ny < 770 || ny > 1370 || seen.has(`${nx},${ny}`) || !g.free(nx, ny)) continue;
        seen.add(`${nx},${ny}`);
        queue.push([nx, ny]);
      }
      return seen;
    };
    const has = flood(now);
    const gone = [...flood(before)].filter((k) => !has.has(k)).map((k) => k.split(',').map(Number) as [number, number]);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.filter(([x, y]) => x < 1320 || x > 1390 || y > 1048)).toEqual([]);
    expect(gone.filter(([x, y]) => now.free(x, y))).toEqual([]);
  });
});
