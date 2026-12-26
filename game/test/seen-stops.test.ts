/**
 * What stops the player is seen (the owner, 26.12). The drawn foot lines of the painted valley are held to the drawing: every foot of a line lies within 8 art px of a drawn thing's own
 * pixels. The feet that stop are drawn 12 px above the soles, so a foot is judged from where it stands down to 12 px below.
 *
 * Only cut pieces can be measured. A line whose thing is painted into the ground picture stands in PAINTED_IN by name as not measured: a picture at the game's size judges it, never this
 * file. The list only shrinks.
 *
 * The map's shut tiles are held to the same 8 px where a walk from the first waking place comes to stand against them, the arch shut. The tiles that stop it on bare ground today are named in
 * BARE_TILES: a tile mended comes off the list, a new one is red. Water, banks and crowns are not measured, so the list also holds shore tiles whose stop is seen; a frame of the game says which.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, chainOf, landDiscs, standingBlocks } from '../src/painted-blocks';
import { BODY_BOX, type Disc, type Open, boxFree, canEnter } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const painted = <T>(name: string): T => JSON.parse(readFileSync(join(GAME, 'painted', `valley-v1.${name}.json`), 'utf8')) as T;
const blocks = painted<BlocksFile>('blocks');
const { lines } = blocks;
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as {
  width: number;
  height: number;
  feet: [number, number, number][];
  objects: { kind: string; x0: number; y0: number; w: number; h: number }[];
  tiles: { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] };
};

const FAR = 8;
const SOLES = 12;
/** Not measured: the thing is painted into the ground picture, whole or in part. */
const PAINTED_IN: readonly string[] = [
  'scarecrow-ring', 'well-fence', 'well-ring', 'hut-rail', 'ring-barrel', 'hut-table',
  'ruin-n-wall', 'ruin-col-1578', 'ruin-frag-sw', 'ruin-south-arc',
  'terr-path-wall', 'terr-step', 'terr-back', 'terr-L', 'terr-encl', 'terr-front',
  'yard-stone', 'ruin-gate-w', 'ruin-north-wall', 'branch-meadow-nw', 'branch-ruin-west', 'branch-ruin-east',
  'branch-reeds', 'branch-south', 'branch-lake', 'log-west', 'planks-shore', 'post-hut',
  'terr-low', 'reeds-river', 'terr-mid', 'bridge-south', 'bridge-north', 'water-1',
  'water-2', 'water-3', 'water-4',
];
/** Lines that stand on bare ground today, each with its reason. A line that is mended comes off. */
const BARE_LINES: Readonly<Record<string, string>> = {
  'ruin-post-nook': 'keeps whoever holds east on the road out of the corner behind the ring; stones are to stand on it',
  'ruin-ring-pocket': 'nobody can walk up to it: the ground inside is a closed box, shut for a jump and for a saved place',
};
const BARE_TILES: readonly string[] = [];
/** Not measured: the feet along the tops of the painted terrace walls and banks (radius 0.5 in the land's own list). */
const WALL_TOP_FEET = 261;

/** 1 where a cut thing is drawn; crowns and bushes are no reason for a line to stop anybody */
const drawn = new Uint8Array(scene.width * scene.height);
const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
scene.objects.forEach((o, i) => {
  if (/^(oak|pine|bush)$/.test(o.kind)) return;
  const [unit, sx, sy] = scene.tiles.pieces[i]!;
  const { wide, alpha } = sheets[unit]!;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const [px, py] = [o.x0 + x, o.y0 + y];
    if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) drawn[py * scene.width + px] = 1;
  }
});
const walls = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { runs: [x: number, y: number, n: number][] };
for (const [x, y, n] of walls.runs) drawn.fill(1, y * scene.width + x, y * scene.width + x + n);
const seenBy = (x: number, y: number): boolean => {
  for (let py = Math.floor(y - FAR); py <= y + SOLES + FAR; py++) for (let px = Math.floor(x - FAR); px <= x + FAR; px++) {
    if (px < 0 || py < 0 || px >= scene.width || py >= scene.height || !drawn[py * scene.width + px]) continue;
    if (Math.hypot(px - x, py - Math.min(Math.max(py, y), y + SOLES)) <= FAR) return true;
  }
  return false;
};
const unseen = (line: BlockLine): string[] => chainOf(line).filter(([x, y]) => !seenBy(x, y)).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);

test('every foot of a drawn foot line lies within 8 px of something drawn', () => {
  const over = Object.fromEntries(lines.filter((l) => !PAINTED_IN.includes(l.id)).map((l) => [l.id, unseen(l)] as const).filter(([, at]) => at.length > 0));
  expect(Object.keys(over).sort(), JSON.stringify(over)).toEqual(Object.keys(BARE_LINES).sort());
});

test('the list of what is not measured only shrinks', () => {
  const now = new Map(lines.map((l) => [l.id, unseen(l).length]));
  expect(PAINTED_IN.filter((id) => !now.get(id)), 'measured now, or gone: take the name off the list').toEqual([]);
  expect(scene.feet.filter(([, , r]) => r < 2).length).toBeLessThanOrEqual(WALL_TOP_FEET);
});

test('a line on bare grass is found, and the three heaps as they were are too', () => {
  const laid = (pts: [number, number][], closed = false): number => unseen({ id: 'laid', kind: 'heap', height: 20, r: 3, closed, pts }).length;
  expect(laid([[1900, 1210], [1940, 1210]])).toBeGreaterThan(5);
  expect(laid([[1252, 606], [1263, 592], [1293, 591], [1295, 615], [1284, 637], [1257, 639]], true), 'ruin-heap-c').toBeGreaterThan(0);
  expect(laid([[1206, 735], [1215, 711], [1249, 705], [1267, 723], [1264, 746], [1240, 762], [1213, 755]], true), 'ruin-hole-heap').toBeGreaterThan(0);
  expect(laid([[1420, 553], [1445, 545], [1475, 538], [1503, 530], [1520, 520], [1527, 520], [1527, 569], [1505, 572], [1475, 573], [1445, 580], [1422, 572]], true), 'ruin-heap-nw').toBeGreaterThan(0);
});

/** Every shut tile a walk comes to stand against with nothing drawn within 8 px of the edge it touches. */
function bareTiles(): string[] {
  const b: Bundle = loadBundle();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 11], state }, x, y, from, true);
  const footIn = (ref: string): Foot => {
    const info = b.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    return footOf(data, info.w, info.h, 4 / info.density!)!;
  };
  const trees = painted<{ trees: { x: number; y: number; r: number }[] }>('woods').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = kitFeetOf(b, footIn, {}, painted<{ feet: string[] }>('rests').feet)({ tick: 0, state } as never, landDiscs(1, 1)(standingBlocks(blocks, ['core/old-bridge'])!, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  const cell = (tx: number, ty: number): number => ty * 1000 + tx;
  for (const d of discs) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const k = cell(Math.floor(d.x / 64) + i, Math.floor(d.y / 64) + j);
    near.set(k, [...(near.get(k) ?? []), d]);
  }
  const by = (x: number, y: number): readonly Disc[] => near.get(cell(Math.floor(x / 64), Math.floor(y / 64))) ?? [];
  const free = (x: number, y: number): boolean => boxFree(x, y, open, by(x, y));
  // a kit thing that stands on its tile is seen there; a trunk of the land is seen at its foot
  const things = new Set(b.map.props.filter((p) => p.solid).flatMap((p) => Array.from({ length: p.w * p.h }, (_, i) => `${p.x + (i % p.w)},${p.y + Math.floor(i / p.w)}`)));
  const measuredNot = lines.filter((l) => PAINTED_IN.includes(l.id)).flatMap(chainOf);
  const trunk = [...scene.feet, ...trees];
  const seen = (x: number, y: number): boolean => {
    const reach = ([fx, fy, r]: readonly [number, number, number]): boolean => Math.hypot(fx - x, fy - Math.min(Math.max(fy, y), y + SOLES)) <= FAR + r;
    return seenBy(x, y) || trunk.some(reach) || measuredNot.some(([fx, fy]) => reach([fx, fy, 0]));
  };

  const STEP = 4;
  const [W, H] = [b.map.width * 64 / STEP, b.map.height * 64 / STEP];
  const reached = new Uint8Array(W * H);
  const queue: number[] = [];
  const visit = (k: number): void => {
    if (k < 0 || k >= W * H || reached[k] || !free((k % W) * STEP, Math.floor(k / W) * STEP)) return;
    reached[k] = 1;
    queue.push(k);
  };
  const { x: sx, y: sy } = b.map.spawn;
  visit(((sy * 64 + 32) / STEP) * W + (sx * 64 + 32) / STEP);
  expect(queue.length, 'the waking place stands free').toBe(1);
  const bare = new Set<string>();
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    for (const n of [k - 1, k + 1, k - W, k + W]) visit(n);
    const [x, y] = [(k % W) * STEP, Math.floor(k / W) * STEP];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nx, ny] = [x + dx * STEP, y + dy * STEP];
      if (boxFree(nx, ny, open, [])) continue;
      const span = (at: number, half: number): number[] => [...new Set([Math.floor((at - half + 0.01) / 64), Math.floor((at + half - 0.01) / 64)])];
      for (const tx of span(nx, BODY_BOX.w / 2)) for (const ty of span(ny, BODY_BOX.h / 2)) {
        const id = `${tx},${ty}`;
        if (walkable(tx, ty, state.player) || things.has(id) || bare.has(id)) continue;
        const within = (at: number, t: number): number => Math.min(Math.max(at, t * 64 + 2), t * 64 + 62);
        // the land's picture begins one tile in
        const cx = (dx ? x + dx * (BODY_BOX.w / 2 + 2) : within(x, tx)) - 64;
        const cy = (dy ? y + dy * (BODY_BOX.h / 2 + 2) : within(y, ty)) - 64;
        if (cx < 0 || cy < 0 || cx >= scene.width || cy + SOLES >= scene.height) continue;
        if (!seen(cx, cy)) bare.add(id);
      }
    }
  }
  const at = (id: string): number => { const [x, y] = id.split(',').map(Number); return y! * 1000 + x!; };
  return [...bare].sort((p, q) => at(p) - at(q));
}

test('no shut tile stops a walk on bare ground but the ones named, and that list only shrinks', () => {
  const now = bareTiles();
  expect(now.filter((id) => !BARE_TILES.includes(id)), 'a new stop on bare ground: draw what stops there, or open the tile').toEqual([]);
  expect(BARE_TILES.filter((id) => !now.includes(id)), 'mended: take the tile off the list').toEqual([]);
}, 240_000);
