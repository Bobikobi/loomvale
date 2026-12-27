/**
 * The other half of "what stops the player is seen" (`seen-stops.test.ts`, DECISIONS 2026-12-27). That file judges the shut tiles. This one judges the edges between two OPEN tiles, two
 * levels with a step the rules refuse: held against such an edge from either side, something is drawn within `SEEN` art px of her lowest sole. What counts as drawn and the bar are the
 * same as there: a cut thing, a wall, a crown, the drawn water and every foot that stops her; a wall painted into the ground counts through its foot lines and plate feet.
 *
 * An edge is named by the two tiles, from the side she is held on to the side she cannot take: '25,27>25,28'. A stop against the end of an edge counts too, named by the side her point is on.
 * The side she comes from may be ground only her body walks on; the far tile is one the map holds open (a shut one is the other file's). The list of the bare ones only shrinks.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { beforeAll, expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { TEXEL, type WaterAlpha, wetMask } from '../../tools/src/painted-shore';
import { readPng } from '../../tools/src/pngcache';
import { loadCoreBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { BODY_BOX, type Disc, FOOT_RADIUS, type Open, SOLE_DRAWN, boxFree, canEnter } from '../src/walking';
import { bodyGroundOf } from '../src/body-ground';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

/** How far from her lowest sole the thing that holds her may be drawn, art px (as in seen-stops.test.ts). */
const SEEN = 16;
/** How far the report looks for the nearest drawn thing, art px. */
const LOOK = 96;

/** Edges that hold her with nothing drawn at the soles today, by what they are. An edge that is mended comes off. */
const BARE: Readonly<Record<string, readonly string[]>> = {
  'the hall: an edge across the paved floor, nothing drawn': ['25,27>25,28', '25,28>25,27', '26,27>26,28', '26,28>26,27'],
  'the west meadow: she stops in the grass short of the bank': [
    '1,11>1,12', '1,12>1,11', '2,10>2,11', '2,11>2,10', '2,11>1,11', '2,10>3,10', '3,10>2,10', '3,9>3,10', '3,10>3,9', '4,9>4,10', '4,10>4,9', '5,8>6,8', '6,8>5,8', '6,7>6,8', '6,8>6,7', '7,7>7,8', '7,8>7,7',
  ],
  'grass by the reeds': ['7,16>8,16', '7,17>8,17', '8,17>7,17', '8,17>8,18', '8,18>8,17'],
  'grass short of the town\'s low stone wall': ['12,8>13,8'],
  'the south paving: the painted kerb is farther than the bar': ['14,29>14,28', '15,29>15,28', '16,29>16,28', '17,28>17,29', '17,29>17,28', '18,28>18,29', '18,29>18,28'],
  'heather and path left of the east terrace wall': ['35,11>36,11', '36,11>35,11', '36,10>36,11', '36,11>36,10', '35,12>36,12', '35,13>36,13', '35,14>36,14', '36,15>36,14'],
  'the terrace: paving and grass short of its walls': ['36,8>37,8', '37,7>37,8', '37,8>37,7', '38,7>38,8', '37,15>38,15', '38,15>37,15', '38,15>38,16', '38,16>38,15'],
  'the terrace wall is painted close by, and no foot line of it reaches the bar': ['36,9>37,9'],
  'bare since a disc is counted over its drawn foot, not under it': ['10,12>9,12', '36,10>37,10'],
};

type Tile = readonly [number, number];

/** The edges between two open tiles that refuse her box at (x, y): each as 'held>other', the first tile on the side of the body's point (x0, y0), where she stands free. */
function refused(x: number, y: number, x0: number, y0: number, open: Open, openTile: (tx: number, ty: number) => boolean): string[] {
  const span = (at: number, half: number): number[] => [...new Set([Math.floor((at - half + 0.01) / 64), Math.floor((at + half - 0.01) / 64)])];
  const [xs, ys] = [span(x, BODY_BOX.w / 2), span(y, BODY_BOX.h / 2)];
  const found = new Set<string>();
  const ask = (to: Tile, from: Tile): void => {
    // `from` has to be ground she can stand on (open on the map, or her body's own): beside any other shut tile the stop is the other file's
    if (open(to[0], to[1], from) || !openTile(to[0], to[1]) || !open(from[0], from[1], from)) return;
    const axis = to[0] === from[0] ? 1 : 0;
    const [low, high] = from[axis] < to[axis] ? [from, to] : [to, from];
    const lowSide = (axis === 0 ? x0 : y0) < high[axis] * 64;
    found.add((lowSide ? [low, high] : [high, low]).map((t) => t.join(',')).join('>'));
  };
  // the step into a column or a row her box did not cover yet (one behind her is no edge she is held against), then the seams inside the box (`boxFree`)
  const [had, hadRows] = [span(x0, BODY_BOX.w / 2), span(y0, BODY_BOX.h / 2)];
  for (const tx of xs) for (const ty of ys) {
    if (!had.includes(tx)) ask([tx, ty], [tx - Math.sign(x - x0), ty]);
    if (!hadRows.includes(ty)) ask([tx, ty], [tx, ty - Math.sign(y - y0)]);
    if (tx > xs[0]!) ask([tx, ty], [tx - 1, ty]);
    if (ty > ys[0]!) ask([tx, ty], [tx, ty - 1]);
  }
  return [...found];
}

/** How far from her lowest sole the nearest drawn thing is, for a body at (x, y); `ink` takes a pixel of the world in art px from the point's own frame. */
function gapAt(x: number, y: number, discs: readonly Disc[], ink: (dx: number, dy: number) => boolean, look = LOOK): number {
  let best = Infinity;
  // a disc stands FOOT_DRAWN over its drawn foot and the drawing lies up to 12 px under it, together SOLE_DRAWN: from her sole to it is the disc's own row (as in seen-stops.test.ts)
  for (const d of discs) best = Math.min(best, Math.max(0, Math.hypot(d.x - x, d.y - y) - d.r));
  for (let dy = -look; dy <= look; dy++) for (let dx = -look; dx <= look; dx++) {
    const far = Math.hypot(dx, dy);
    if (far < best && far <= look && ink(dx, dy)) best = far;
  }
  return best;
}

interface Edge { gap: number; at: string }

function walked(): { bare: Map<string, Edge>; seen: Map<string, Edge> } {
  const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
  const LAND = join(GAME, 'public', 'painted', 'valley-v1');
  const painted = <T>(name: string): T => JSON.parse(readFileSync(join(GAME, 'painted', `valley-v1.${name}.json`), 'utf8')) as T;
  const blocks = painted<BlocksFile>('blocks');
  const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as {
    width: number;
    height: number;
    feet: [number, number, number][];
    objects: { kind: string; x0: number; y0: number; w: number; h: number }[];
    tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
  };

  // one mask of everything drawn
  const drawn = new Uint8Array(scene.width * scene.height);
  const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
  scene.objects.forEach((o, i) => {
    const [unit, sx, sy] = scene.tiles.pieces[i]!;
    const { wide, alpha } = sheets[unit]!;
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const [px, py] = [o.x0 + x, o.y0 + y];
      if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) drawn[py * scene.width + px] = 1;
    }
  });
  const walls = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { runs: [x: number, y: number, n: number][] };
  for (const [x, y, n] of walls.runs) drawn.fill(1, y * scene.width + x, y * scene.width + x + n);
  type Laid = { x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number };
  const woods = painted<{ stones: Laid[]; trees: (Laid & { r: number })[] }>('woods');
  const stoneSheet = readPng(join(GAME, 'painted', 'valley-v1.woods.png'));
  for (const s of [...woods.stones, ...woods.trees]) {
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      if (stoneSheet.data[((s.sy + y) * stoneSheet.width + s.sx + x) * 4 + 3]! > 127) drawn[(Math.round(s.y - s.fy) + y) * scene.width + Math.round(s.x - s.fx) + x] = 1;
    }
  }
  const water = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-shore-alpha.json'), 'utf8')) as WaterAlpha;
  const wet = wetMask(water);

  // the world as seen-stops.test.ts walks it
  const b: Bundle = loadCoreBundle();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
  const ground = bodyGroundOf(b, walkable);
  const open: Open = (x, y, from) => ground.open(land, x, y, from);
  const footIn = (ref: string): Foot => {
    const info = b.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    return footOf(data, info.w, info.h, 4 / info.density!)!;
  };
  const trees = woods.trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = kitFeetOf(b, footIn, {}, painted<{ feet: string[] }>('rests').feet)({ tick: 0, state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks, ['core/old-bridge'])!, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  const cell = (tx: number, ty: number): number => ty * 1000 + tx;
  for (const d of discs) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const k = cell(Math.floor(d.x / 64) + i, Math.floor(d.y / 64) + j);
    near.set(k, [...(near.get(k) ?? []), d]);
  }
  const by = (x: number, y: number): readonly Disc[] => near.get(cell(Math.floor(x / 64), Math.floor(y / 64))) ?? [];
  const openTile = (tx: number, ty: number): boolean => walkable(tx, ty, state.player);

  const STEP = 4;
  const [W, H] = [b.map.width * 64 / STEP, b.map.height * 64 / STEP];
  const reached = new Uint8Array(W * H);
  const queue: number[] = [];
  const visit = (k: number): void => {
    if (k < 0 || k >= W * H || reached[k] || !boxFree((k % W) * STEP, Math.floor(k / W) * STEP, open, by((k % W) * STEP, Math.floor(k / W) * STEP))) return;
    reached[k] = 1;
    queue.push(k);
  };
  const { x: sx, y: sy } = b.map.spawn;
  visit(((sy * 64 + 32) / STEP) * W + (sx * 64 + 32) / STEP);
  expect(queue.length, 'the waking place stands free').toBe(1);

  const bare = new Map<string, Edge>();
  const seen = new Map<string, Edge>();
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    for (const n of [k - 1, k + 1, k - W, k + W]) visit(n);
    const [x, y] = [(k % W) * STEP, Math.floor(k / W) * STEP];
    let gap: number | undefined;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nx, ny] = [x + dx * STEP, y + dy * STEP];
      if (boxFree(nx, ny, open, [])) continue;
      const edges = refused(nx, ny, x, y, open, openTile);
      if (!edges.length) continue;
      // soles off the picture stand on nothing that can be judged (as in seen-stops.test.ts)
      const sole = y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS);
      if (x <= 64 || sole < 0 || x >= scene.width + 64 || sole >= scene.height) continue;
      const [ox, oy] = [x - 64, sole];
      const ink = (i: number, j: number): boolean => {
        const [px, py] = [ox + i, oy + j];
        return px >= 0 && py >= 0 && px < scene.width && py < scene.height && (drawn[py * scene.width + px] === 1 || wet[Math.floor(py / TEXEL) * water.w + Math.floor(px / TEXEL)] === 1);
      };
      // the bar first, the whole look only for what is past it
      gap ??= gapAt(x, y, by(x, y), ink, SEEN);
      if (gap > SEEN) gap = gapAt(x, y, by(x, y), ink);
      const into = gap > SEEN ? bare : seen;
      for (const edge of edges) if ((into.get(edge)?.gap ?? -1) < gap) into.set(edge, { gap, at: `${x},${y}` });
    }
  }
  // an edge with one bare place is bare
  for (const edge of bare.keys()) seen.delete(edge);
  return { bare, seen };
}

let found: ReturnType<typeof walked>;
beforeAll(() => { found = walked(); }, 240_000);

const text = (edges: Map<string, Edge>): string => [...edges]
  .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  .map(([edge, { gap, at }]) => `${edge} gap ${Number.isFinite(gap) ? Math.round(gap) : `over ${LOOK}`} at ${at}`)
  .join('\n');

test('no edge between two open tiles holds her with nothing drawn at the soles but the ones named, each with its reason, and that list only shrinks', () => {
  const named = Object.values(BARE).flat();
  expect(new Set(named).size, 'an edge is named once').toBe(named.length);
  const now = [...found.bare.keys()];
  console.log(`held edges between open tiles: ${found.bare.size} bare, ${found.seen.size} drawn\n${text(found.bare)}\nthe drawn ones:\n${text(found.seen)}`);
  expect({ bare: now.filter((e) => !named.includes(e)).sort(), mended: named.filter((e) => !now.includes(e)).sort() }, 'bare: draw the edge where she is held, or move it to where the drawing is; mended: take the edge off the list')
    .toEqual({ bare: [], mended: [] });
});

test('an edge of the valley with the terrace wall drawn at her soles passes', () => {
  expect(found.seen.get('37,8>36,8')?.gap).toBeLessThanOrEqual(SEEN);
});

test('a level edge on a bare floor is found from both sides, and one with its bank drawn at the soles passes', () => {
  // two open tiles, 0,0 over 0,1, and a step between them that the rules refuse
  const open: Open = (_, y, from) => y === from[1];
  const openTile = (x: number, y: number): boolean => x === 0 && (y === 0 || y === 1);
  expect(refused(32, 60, 32, 56, open, openTile), 'held from above').toEqual(['0,0>0,1']);
  expect(refused(32, 68, 32, 72, open, openTile), 'held from below').toEqual(['0,1>0,0']);
  expect(refused(32, 36, 32, 32, open, openTile), 'no edge in the middle of a tile').toEqual([]);
  // a row of open tiles with two refused steps: -1 into 0 lies behind a walk to the right, 1 into 2 ahead of it
  const row: Open = (x, _, from) => !(x === 0 && from[0] === -1) && !(x === 2 && from[0] === 1);
  const rowTile = (x: number, y: number): boolean => y === 0 && x >= -1 && x <= 2;
  expect(refused(74, 32, 70, 32, row, rowTile), 'her box over two tiles, the refused step behind her').toEqual([]);
  expect(refused(116, 32, 112, 32, row, rowTile), 'the refused step ahead of her').toEqual(['1,0>2,0']);
  // from ground only her body walks on (a tile the map holds shut) into an open one
  expect(refused(116, 32, 112, 32, row, (x, y) => rowTile(x, y) && x !== 1), 'the side she comes from is shut on the map and her body walks it').toEqual(['1,0>2,0']);
  const shut: Open = (x, y, from) => x !== 1 && row(x, y, from);
  expect(refused(116, 32, 112, 32, shut, (x, y) => rowTile(x, y) && x !== 1), 'nobody stands in a shut tile: its stop is not an edge').toEqual([]);
  expect(gapAt(32, 56, [], () => false), 'nothing drawn').toBeGreaterThan(SEEN);
  // the bank drawn 10 px under her sole
  expect(gapAt(32, 56, [], (_, dy) => dy >= 10)).toBe(10);
  // or a drawn line holding her: she touches it from the south, her round foot against one of its feet
  expect(gapAt(32, 56 + 4 + FOOT_RADIUS, [{ x: 32, y: 56, r: 4 }], () => false)).toBeLessThanOrEqual(SEEN);
  // a line one tile south of a body that does not touch it is not seen
  expect(gapAt(32, 56, [{ x: 32, y: 56 + 64, r: 4 }], () => false)).toBeGreaterThan(SEEN);
});
