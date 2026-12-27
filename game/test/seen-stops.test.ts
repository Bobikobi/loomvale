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

import { type Bundle, clearedKeys, makeWalkable, newState, step } from '@game/kernel';
import { beforeAll, expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, chainOf, clearedPieces, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { BODY_BOX, FOOT_DRAWN, type Disc, type Open, Walker, boxFree, canEnter } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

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
const WAY = 'core/arch-way';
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
  'ruin-ring-pocket': 'nobody can walk up to it: the ground inside is a closed box, shut for a jump and for a saved place',
};
/** Shut map tiles that stop a walk with nothing measured within 8 px (map tiles, x,y). Shore tiles and tiles under a crown are in it too. A tile that is mended comes off. */
const BARE_TILES: readonly string[] = [
  '8,6', '10,6', '17,6', '27,6', '39,6', '8,7', '10,7', '12,7', '14,7', '19,7', '20,7', '21,7', '22,7', '23,7', '27,7', '39,7',
  '8,8', '10,8', '26,8', '9,9', '13,9', '26,9', '1,10', '7,10', '9,10', '14,10', '15,10', '16,10', '18,10', '19,10', '20,10',
  '21,10', '22,10', '24,10', '25,10', '14,11', '18,11', '10,12', '7,13', '9,13', '19,13', '23,13', '24,13', '28,13', '7,14', '9,14', '11,14',
  '20,14', '22,14', '25,14', '30,14', '31,14', '32,14', '10,15', '13,15', '20,15', '21,15', '24,15', '29,15', '30,15',
  // 29,16 and 29,17: the ruins' road to the river, held about 40 px before the water; they took the place of 28,16 and 28,17, and open they give a jump across (jump-water.test.ts)
  '29,16', '30,16', '39,16', '29,17', '31,17', '9,18', '17,18', '25,18', '29,18', '30,18', '38,18', '9,19', '11,19',
  '39,19', '2,20', '3,20', '11,20', '14,20', '30,20', '39,20', '2,21', '4,21', '12,21', '32,21', '37,21', '39,21', '3,22', '11,22',
  '30,22', '31,22', '35,22', '36,22', '2,23', '11,23', '17,23', '31,23', '33,23', '35,23', '3,24', '4,24', '10,24', '24,24', '26,24', '34,24',
  '35,24', '5,25', '16,25', '38,25', '4,26', '39,26', '4,27', '11,27', '27,27', '4,28', '36,28', '37,28', '5,29', '13,29', '35,29', '6,30',
  '9,30', '36,30', '37,30', '6,31', '7,31', '8,31', '9,31', '38,31', '18,32', '38,32', '39,33',
];
/**
 * The dens whose wolf is drawn at night alone. The kernel keeps such a tile shut by day as well, so it stops a walk with no wolf to be seen: it is judged like bare ground. It comes off
 * when a den's tile is open while its wolf is away; a den that moves is red here until its new tile is named.
 */
const DAY_DENS: readonly string[] = ['14,21', '15,25'];
/** Not measured: the feet along the tops of the painted terrace walls and banks (radius 0.5 in the land's own list). */
const WALL_TOP_FEET = 261;

/** 1 where a cut thing is drawn; crowns and bushes are no reason for a line to stop anybody */
const drawn = new Uint8Array(scene.width * scene.height);
const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
const walls = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { runs: [x: number, y: number, n: number][] };
const layPieces = (on: Uint8Array, stands: (i: number) => boolean = () => true): void => {
 scene.objects.forEach((o, i) => {
  if (/^(oak|pine|bush)$/.test(o.kind) || !stands(i)) return;
  const [unit, sx, sy] = scene.tiles.pieces[i]!;
  const { wide, alpha } = sheets[unit]!;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const [px, py] = [o.x0 + x, o.y0 + y];
    if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) on[py * scene.width + px] = 1;
  }
 });
 for (const [x, y, n] of walls.runs) on.fill(1, y * scene.width + x, y * scene.width + x + n);
};
layPieces(drawn);
/** the plate's own things alone, for the heaps as they were */
const plate = drawn.slice();
// the land's own stones laid again beside its trees (painted-woods.ts)
const woods = painted<{ stones: { id: string; x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number }[] }>('woods');
const stoneSheet = readPng(join(GAME, 'painted', 'valley-v1.woods.png'));
const lay = (s: (typeof woods.stones)[number], on: Uint8Array): void => {
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (stoneSheet.data[((s.sy + y) * stoneSheet.width + s.sx + x) * 4 + 3]! > 127) on[(Math.round(s.y - s.fy) + y) * scene.width + Math.round(s.x - s.fx) + x] = 1;
  }
};
for (const s of woods.stones) lay(s, drawn);
/** the same without the stones that go with a restore: what a line that stays is held to */
const stays = plate.slice();
const going = new Set(lines.filter((l) => l.until).flatMap((l) => l.pieces ?? []));
for (const s of woods.stones) if (!going.has(s.id)) lay(s, stays);
/** what is drawn once these pieces and stones have gone */
const drawnWithout = (left: ReadonlySet<string>): Uint8Array => {
  const on = new Uint8Array(scene.width * scene.height);
  const { pieces } = painted<{ pieces: Record<string, string> }>('pieces');
  layPieces(on, (i) => !left.has(pieces[i]!));
  for (const s of woods.stones) if (!left.has(s.id)) lay(s, on);
  return on;
};
const seenBy = (x: number, y: number, on: Uint8Array = drawn): boolean => {
  for (let py = Math.floor(y - FAR); py <= y + SOLES + FAR; py++) for (let px = Math.floor(x - FAR); px <= x + FAR; px++) {
    if (px < 0 || py < 0 || px >= scene.width || py >= scene.height || !on[py * scene.width + px]) continue;
    if (Math.hypot(px - x, py - Math.min(Math.max(py, y), y + SOLES)) <= FAR) return true;
  }
  return false;
};
const unseen = (line: BlockLine, on = line.until ? drawn : stays): string[] => chainOf(line).filter(([x, y]) => !seenBy(x, y, on)).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);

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
  const laid = (pts: [number, number][], closed = false): number => unseen({ id: 'laid', kind: 'heap', height: 20, r: 3, closed, pts }, plate).length;
  expect(laid([[1900, 1210], [1940, 1210]])).toBeGreaterThan(5);
  expect(laid([[1252, 606], [1263, 592], [1293, 591], [1295, 615], [1284, 637], [1257, 639]], true), 'ruin-heap-c').toBeGreaterThan(0);
  expect(laid([[1206, 735], [1215, 711], [1249, 705], [1267, 723], [1264, 746], [1240, 762], [1213, 755]], true), 'ruin-hole-heap').toBeGreaterThan(0);
  expect(laid([[1420, 553], [1445, 545], [1475, 538], [1503, 530], [1520, 520], [1527, 520], [1527, 569], [1505, 572], [1475, 573], [1445, 580], [1422, 572]], true), 'ruin-heap-nw').toBeGreaterThan(0);
});

/** The ground a walk from the waking place reaches, in points 4 px apart, and every shut tile it comes to stand against there with nothing drawn within 8 px of the edge it touches. */
function walked(): { bare: string[]; reached: (x: number, y: number) => boolean; free: (x: number, y: number) => boolean; open: Open; discs: readonly Disc[] } {
  const b: Bundle = loadBundle();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
  const footIn = (ref: string): Foot => {
    const info = b.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    return footOf(data, info.w, info.h, 4 / info.density!)!;
  };
  const trees = painted<{ trees: { x: number; y: number; r: number }[] }>('woods').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = kitFeetOf(b, footIn, {}, painted<{ feet: string[] }>('rests').feet)({ tick: 0, state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks, ['core/old-bridge'])!, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  const cell = (tx: number, ty: number): number => ty * 1000 + tx;
  for (const d of discs) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const k = cell(Math.floor(d.x / 64) + i, Math.floor(d.y / 64) + j);
    near.set(k, [...(near.get(k) ?? []), d]);
  }
  const by = (x: number, y: number): readonly Disc[] => near.get(cell(Math.floor(x / 64), Math.floor(y / 64))) ?? [];
  const free = (x: number, y: number): boolean => boxFree(x, y, open, by(x, y));
  // a kit thing that stands on its tile is seen there, but a wolf of the night is not drawn by day; a trunk of the land is seen at its foot
  const things = new Set(b.map.props.filter((p) => p.solid && !p.hazard?.window?.every((w) => w === 'night')).flatMap((p) => Array.from({ length: p.w * p.h }, (_, i) => `${p.x + (i % p.w)},${p.y + Math.floor(i / p.w)}`)));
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
        // the land's picture begins one tile in, below the rows that wait for their paint; at its own edge the world ends, and that is seen
        const cx = (dx ? x + dx * (BODY_BOX.w / 2 + 2) : within(x, tx)) - 64;
        const cy = (dy ? y + dy * (BODY_BOX.h / 2 + 2) : within(y, ty)) - 64 * (1 + PAINTED_TOP_ROWS);
        if (cx <= 0 || cy < 0 || cx >= scene.width || cy + SOLES >= scene.height) continue;
        if (!seen(cx, cy)) bare.add(id);
      }
    }
  }
  const at = (id: string): number => { const [x, y] = id.split(',').map(Number); return y! * 1000 + x!; };
  return { bare: [...bare].sort((p, q) => at(p) - at(q)), reached: (x, y) => reached[Math.round(y / STEP) * W + Math.round(x / STEP)] === 1, free, open, discs };
}
let ground: ReturnType<typeof walked>;
beforeAll(() => { ground = walked(); }, 240_000);

test('no shut tile stops a walk on bare ground but the ones named, and that list only shrinks', () => {
  const now = ground.bare;
  expect(now.filter((id) => !BARE_TILES.includes(id) && !DAY_DENS.includes(id)), 'a new stop on bare ground: draw what stops there, or open the tile').toEqual([]);
  expect([...BARE_TILES, ...DAY_DENS].filter((id) => !now.includes(id)), 'mended: take the tile off the list').toEqual([]);
});

/** Where a player who held a key was stopped with nothing drawn at the feet (26.12): the tile that was shut, a place before it, the way held, and how far the walk goes now at the least, art px. */
const PLAYED: readonly (readonly [tile: string, from: readonly [number, number], way: readonly [number, number], far: number])[] = [
  // round the log's west end and on down, and under the log from side to side
  ['13,14', [828, 868], [0, 1], 40],
  ['13,14', [880, 904], [-1, 0], 44],
  ['21,18', [1312, 1192], [1, 0], 72],
  // what stops this one is the heap itself: the way ends with the soles right before its stones
  ['22,18', [1430, 1260], [0, -1], 46],
  ['23,18', [1520, 1260], [0, -1], 72],
  ['23,18', [1556, 1200], [-1, 1], 32],
  ['24,19', [1560, 1192], [0, 1], 72],
  ['24,19', [1524, 1228], [1, -1], 24],
  // onto the tile; its own next step touches the corner of 25,18, where a column stands: the held key below goes on past it
  ['24,19', [1612, 1244], [-1, -1], 20],
  // the hall's grass east to its wall, and its floor from the columns to the walls on both sides
  ['28,14', [1778, 954], [1, 0], 40],
  ['28,15', [1778, 992], [1, 0], 28],
  ['28,16', [1778, 1058], [1, 0], 60],
  ['28,18', [1778, 1142], [1, 0], 8],
  ['26,18', [1742, 1152], [-1, 0], 4],
  // up to the stub at the long wall's end
  ['21,18', [1324, 1160], [1, 0], 4],
];
test.each(PLAYED)('the bare ground of tile %s is walked on: from %j the way %j is free', (_, [x, y], [dx, dy], far) => {
  expect(ground.reached(x, y), 'the place is on the walk').toBe(true);
  let gone = 0;
  while (gone <= far && ground.free(x + dx * (gone + 2), y + dy * (gone + 2))) gone += 2;
  expect(gone).toBeGreaterThanOrEqual(far);
});

test('up-left held from the grass below the column goes on past the shut corner of 25,18 and through the doorway', () => {
  const w = new Walker();
  [w.x, w.y] = [1612, 1244];
  for (let f = 0; f < 90; f++) w.frame([-1, -1], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
  expect(w.x, `it stands at ${Math.round(w.x)},${Math.round(w.y)}`).toBeLessThan(1550);
  expect(w.y, `it stands at ${Math.round(w.x)},${Math.round(w.y)}`).toBeLessThan(1190);
});

/**
 * The way under the broken arch while it is quarried (`restore.work`), measured as the shut tiles above are, in each of its half-way states and from both sides: how far the drawing nearest to
 * her lies from where a shut tile stops her, art px. `down`: how far under the body's point her feet are drawn.
 */
function stopsOnTheWay(gone: [number, number], from: readonly [number, number], down: number): Record<string, { px: number; at: string }> {
  const b: Bundle = loadBundle();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const player = { ...started.state.player, restored: ['core/old-bridge'], quarried: { [WAY]: gone } };
  const state = { ...started.state, player };
  const keys = clearedKeys(b.restores, player);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, f) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, f, true);
  const standing = standingBlocks(blocks, keys)!;
  const trees = painted<{ trees: { x: number; y: number; r: number }[] }>('woods').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standing, [scene, () => scene.feet], [trees, () => trees]).filter((d) => d.x > 1200 && d.x < 1800 && d.y > 550 && d.y < 1350);
  // what is drawn now: the cut pieces and the stones without what has gone
  const left = new Set(clearedPieces(blocks, keys));
  const now = drawnWithout(left);
  const others = [...scene.feet, ...trees, ...standing.lines.filter((l) => PAINTED_IN.includes(l.id)).flatMap(chainOf).map(([x, y]): [number, number, number] => [x, y, 0])].filter(([x, y]) => x > 1200 && x < 1750 && y > 250 && y < 950);
  const far = (x: number, y: number): number => {
    let best = Math.min(99, ...others.map(([fx, fy, r]) => Math.hypot(fx - x, fy - Math.min(Math.max(fy, y), y + SOLES)) - r));
    for (let py = Math.floor(y - best); py <= y + SOLES + best; py++) for (let px = Math.floor(x - best); px <= x + best; px++) {
      if (now[py * scene.width + px]) best = Math.min(best, Math.hypot(px - x, py - Math.min(Math.max(py, y), y + SOLES)));
    }
    return best;
  };
  const STEP = 4;
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  const visit = (x: number, y: number): void => {
    if (x < 21 * 64 || x > 26 * 64 || y < 11 * 64 || y > 18 * 64 || seen.has(`${x},${y}`) || !boxFree(x, y, open, discs)) return;
    seen.add(`${x},${y}`);
    queue.push([x, y]);
  };
  visit(from[0], from[1]);
  expect(queue.length, 'the start stands free').toBe(1);
  const out: Record<string, { px: number; at: string }> = {};
  for (let q = queue.pop(); q; q = queue.pop()) {
    const [x, y] = q;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nx, ny] = [x + dx * STEP, y + dy * STEP];
      visit(nx, ny);
      if (boxFree(nx, ny, open, [])) continue;
      const span = (at: number, half: number): number[] => [...new Set([Math.floor((at - half + 0.01) / 64), Math.floor((at + half - 0.01) / 64)])];
      for (const tx of span(nx, BODY_BOX.w / 2)) for (const ty of span(ny, BODY_BOX.h / 2)) {
        if (walkable(tx, ty, player) || tx < 22 || tx > 24 || ty < 13 || ty > 15) continue;
        const within = (at: number, t: number): number => Math.min(Math.max(at, t * 64 + 2), t * 64 + 62);
        const cx = (dx ? x + dx * (BODY_BOX.w / 2 + 2) : within(x, tx)) - 64;
        const cy = (dy ? y + dy * (BODY_BOX.h / 2 + 2) : within(y, ty)) - 64 * (1 + PAINTED_TOP_ROWS) + down;
        const px = Math.round(far(cx, cy) * 10) / 10;
        const id = `${tx},${ty}`;
        if (px > (out[id]?.px ?? -1)) out[id] = { px, at: `${Math.round(cx)},${Math.round(cy)}` };
      }
    }
  }
  return out;
}
test('MEASURE', () => {
  for (const [side, from] of [['north', [1504, 736]], ['south', [1568, 1120]]] as const) for (let a = 0; a < 4; a++) for (let z = 0; a + z < 4; z++) for (const down of [0, FOOT_DRAWN]) {
    console.log(`MEASURE ${side} gone ${a}/${z} down ${down} ${JSON.stringify(stopsOnTheWay([a, z], from, down))}`);
  }
}, 240_000);
