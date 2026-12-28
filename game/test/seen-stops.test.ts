/**
 * What stops the player is seen (the owner, 26.12). The drawn foot lines of the painted valley are held to the drawing: every foot of a line lies within 8 art px of a drawn thing's own
 * pixels. The feet that stop are drawn 12 px above the soles, so a foot is judged from where it stands down to 12 px below.
 *
 * Only cut pieces can be measured. A line whose thing is painted into the ground picture stands in PAINTED_IN by name as not measured: a picture at the game's size judges it, never this
 * file. The list only shrinks.
 *
 * The map's shut tiles are held to the drawing at her lowest sole, 44 px under the body's point (SOLE_DRAWN): where a walk from the first waking place comes to stand against one, the arch
 * shut, something drawn lies within 16 px of that sole. A cut thing, a wall, a crown, the drawn water and every foot that stops her are drawn things here; what is painted into the ground
 * picture is not measured. A tile that stops her further from anything is named in STOPS with what holds her there: a tile mended comes off the list, a new one is red.
 * The step between two open tiles that the map's levels refuse is held to the same bar, and named in STEPS: nothing is shut there, so a walk that looked at shut tiles alone went past it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { type Bundle, hazardsOf, makeWalkable, newState, step, stepRuleFor, windowOpen } from '@game/kernel';
import { beforeAll, describe, expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { TEXEL, type WaterAlpha, wetMask } from '../../tools/src/painted-shore';
import { readPng } from '../../tools/src/pngcache';
import { loadCoreBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, chainOf, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { BODY_BOX, type Disc, FOOT_RADIUS, type Open, SOLE_DRAWN, Walker, boxFree, canEnter } from '../src/walking';
import named from '../src/body-ground.json';
import { type Names, bodyGroundOf, denShut } from '../src/body-ground';
import { FIGURE_ART_H } from '../src/contact';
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
/** Not measured: the thing is painted into the ground picture, whole or in part. */
const PAINTED_IN: readonly string[] = [
  'scarecrow-ring', 'well-fence', 'well-ring', 'hut-rail', 'ring-barrel', 'hut-table',
  'ruin-n-wall', 'ruin-col-1578', 'ruin-frag-sw', 'ruin-south-arc',
  'terr-path-wall', 'terr-step', 'terr-back', 'terr-L', 'terr-L-top', 'terr-encl', 'terr-front',
  'yard-stone', 'boulder-moor-wall', 'moor-wall-north', 'ruin-gate-w', 'ruin-north-wall', 'branch-meadow-nw', 'branch-ruin-west', 'branch-ruin-east',
  'branch-reeds', 'branch-south', 'branch-lake', 'log-west', 'planks-shore', 'post-hut',
  'terr-low', 'reeds-river', 'terr-mid', 'bridge-south', 'bridge-north', 'water-1',
  'water-2', 'water-3', 'water-4',
  'ruin-stub-east', 'ruin-north-break', 'ruin-fall-mid', 'boulder-fall-south', 'moor-wall-one', 'moor-fall', 'moor-wall-two', 'moor-wall-two-top', 'moor-wall-mid', 'moor-wall-join', 'moor-wall-south',
  'terr-fall', 'terr-low-east', 'terr-mid-east', 'terr-rim', 'terr-rim-bend', 'terr-rim-top', 'hut-walls', 'yard-rock-back', 'west-hut-stones',
  'knoll-cliff', 'knoll-lip', 'terr-slab-north', 'tongue-bank', 'tongue-reeds', 'bridge-wing-north-west', 'bridge-wing-north-east', 'bridge-end-south-west',
  'west-bank-low', 'west-bank-high', 'hall-north-ledge',
];
/** Lines that stand on bare ground today, each with its reason. A line that is mended comes off. */
const BARE_LINES: Readonly<Record<string, string>> = {
  'ruin-ring-pocket': 'nobody can walk up to it: the ground inside is a closed box, shut for a jump and for a saved place',
  'west-hut-yard-front': 'the hut\'s piece covers whoever stands past it, so she stops on the path until the piece is parted (decisions/2026-12-27-the-lake-huts-yard-covers-who-stands-behind-it.md)',
};
/** How far from her lowest sole the thing that stops her may be drawn, art px. */
const SEEN = 16;
/** From her middle to the outer edge of a sole, art px. */
const SOLE_HALF = 14;
/**
 * The painting's end is something she sees: the camera's bounds are the painting (painted.ts `frame`), so it is the edge of her screen. Her box is 28 px wide and stops with its side on the end, which
 * leaves her middle 14 px before it, left and right (measured in the held walks below); at the top her head, FIGURE_ART_H over her soles, reaches it, and at the bottom her soles do. (x, y): her sole in the painting's px.
 */
const atPaintingsEnd = (x: number, y: number): boolean => x <= SEEN || scene.width - x <= SEEN || y <= FIGURE_ART_H + SEEN || scene.height - y <= SEEN;
/** Shut map tiles that stop a walk further than that from anything measured (map tiles, x,y), by what holds her there. A tile that is mended comes off. */
const STOPS: Readonly<Record<string, readonly string[]>> = {
  'the fallen stones under the broken arch and the road they lie on: the tiles open with its quarrying (#2159). The furthest stop from anything drawn, by tile: 23,13 16.8 px, 24,13 16.8, 23,14 26.2, 24,14 35.9 (27.12)': ['23,13', '24,13', '23,14', '24,14'],
  'the sand past the end of the west bank: the map\'s height step is met there, up to 19 px from the water and further from the bank\'s tip (27.12)': ['8,6'],
};
/** Steps between two open tiles (x,y>x,y, the smaller first) the levels refuse further than that from anything measured, by what is drawn there. A step mended comes off. */
const STEPS: Readonly<Record<string, readonly string[]>> = {
  'the sand past the end of the west bank, the place of the shut tile 8,6 in STOPS: the same step, met from the open tile over it (28.12)': ['8,6>8,7'],
};
/** Not measured: the feet along the tops of the painted terrace walls and banks (radius 0.5 in the land's own list). */
const WALL_TOP_FEET = 261;

/** 1 where a cut thing is drawn; crowns and bushes are no reason for a line to stop anybody */
const drawn = new Uint8Array(scene.width * scene.height);
/** 1 where a crown or a bush is drawn */
const leaves = new Uint8Array(scene.width * scene.height);
const sheets = scene.tiles.units.map((u) => ({ wide: u.layers.find((l) => l.name === 'objects')!.w, alpha: inflateSync(readFileSync(join(LAND, u.alpha))) }));
scene.objects.forEach((o, i) => {
  const on = /^(oak|pine|bush)$/.test(o.kind) ? leaves : drawn;
  const [unit, sx, sy] = scene.tiles.pieces[i]!;
  const { wide, alpha } = sheets[unit]!;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const [px, py] = [o.x0 + x, o.y0 + y];
    if (px >= 0 && py >= 0 && px < scene.width && py < scene.height && alpha[(sy + y) * wide + sx + x]! > 127) on[py * scene.width + px] = 1;
  }
});
const walls = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-walls-alpha.json'), 'utf8')) as { runs: [x: number, y: number, n: number][] };
for (const [x, y, n] of walls.runs) drawn.fill(1, y * scene.width + x, y * scene.width + x + n);
/** the plate's own things alone, for the heaps as they were */
const plate = drawn.slice();
// the land's own stones laid again beside its trees (painted-woods.ts)
type Laid = { id: string; x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number };
const woods = painted<{ stones: Laid[]; trees: Laid[] }>('woods');
const stoneSheet = readPng(join(GAME, 'painted', 'valley-v1.woods.png'));
const lay = (s: Laid, on: Uint8Array): void => {
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (stoneSheet.data[((s.sy + y) * stoneSheet.width + s.sx + x) * 4 + 3]! > 127) on[(Math.round(s.y - s.fy) + y) * scene.width + Math.round(s.x - s.fx) + x] = 1;
  }
};
for (const s of woods.stones) lay(s, drawn);
for (const t of woods.trees) lay(t, leaves);
/** the same without the stones that go with a restore: what a line that stays is held to */
const stays = plate.slice();
const going = new Set(lines.filter((l) => l.until).flatMap((l) => l.pieces ?? []));
for (const s of woods.stones) if (!going.has(s.id)) lay(s, stays);
const seenBy = (x: number, y: number, on: Uint8Array = drawn): boolean => {
  // the painting's end is the edge of her screen
  if (x >= scene.width || y + SOLES >= scene.height) return true;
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

/**
 * The ground a walk from the waking place reaches, in points 4 px apart, and every shut tile, and every step between two open tiles, it comes to stand against there with nothing drawn within
 * `SEEN` px of her lowest sole. `only`: a walk from another place, inside a box (art px).
 */
function walked(file: BlocksFile = blocks, names: Names = named, only?: { from: readonly [number, number]; box: readonly [number, number, number, number] }): { bare: string[]; steps: string[]; reached: (x: number, y: number) => boolean; free: (x: number, y: number) => boolean; open: Open; discs: readonly Disc[] } {
  // core content alone: a creator's townsperson is drawn, so the stop at them is seen, and the pinned list does not grow with them
  const b: Bundle = loadCoreBundle();
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
  const ground = bodyGroundOf(b, walkable, names);
  const open: Open = (x, y, from) => ground.open(land, x, y, from);
  const footIn = (ref: string): Foot => {
    const info = b.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const data = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
    return footOf(data, info.w, info.h, 4 / info.density!)!;
  };
  const trees = painted<{ trees: { x: number; y: number; r: number }[] }>('woods').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
  const discs = kitFeetOf(b, footIn, {}, painted<{ feet: string[] }>('rests').feet)({ tick: 0, state } as never, landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(file, ['core/old-bridge'])!, [scene, () => scene.feet], [trees, () => trees]));
  const near = new Map<number, Disc[]>();
  const cell = (tx: number, ty: number): number => ty * 1000 + tx;
  for (const d of discs) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const k = cell(Math.floor(d.x / 64) + i, Math.floor(d.y / 64) + j);
    near.set(k, [...(near.get(k) ?? []), d]);
  }
  const by = (x: number, y: number): readonly Disc[] => near.get(cell(Math.floor(x / 64), Math.floor(y / 64))) ?? [];
  const free = (x: number, y: number): boolean => boxFree(x, y, open, by(x, y));
  // a kit thing that stands on its tile is seen there, but a wolf of the night is not drawn by day
  const things = new Set(b.map.props.filter((p) => p.solid && !p.hazard?.window?.every((w) => w === 'night')).flatMap((p) => Array.from({ length: p.w * p.h }, (_, i) => `${p.x + (i % p.w)},${p.y + Math.floor(i / p.w)}`)));
  const water = JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-shore-alpha.json'), 'utf8')) as WaterAlpha;
  const wet = wetMask(water);
  const ink = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < scene.width && y < scene.height &&
    (drawn[y * scene.width + x] === 1 || leaves[y * scene.width + x] === 1 || wet[Math.floor(y / TEXEL) * water.w + Math.floor(x / TEXEL)] === 1);
  /** whether anything is drawn, or a foot of a drawn thing stands, within `SEEN` px of the sole of a body at (x, y) */
  const seen = (x: number, y: number): boolean => {
    // a disc stands FOOT_DRAWN over its drawn foot and that drawing lies up to SOLES under it, FOOT_DRAWN + SOLES being SOLE_DRAWN: from her sole to it is the disc's own row
    if (by(x, y).some((d) => Math.hypot(d.x - x, d.y - y) <= SEEN + d.r)) return true;
    const [sx, sy] = [x - 64, y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS)];
    if (atPaintingsEnd(sx, sy)) return true;
    for (let dy = -SEEN; dy <= SEEN; dy++) for (let dx = -SEEN; dx <= SEEN; dx++) if (dx * dx + dy * dy <= SEEN * SEEN && ink(sx + dx, sy + dy)) return true;
    return false;
  };

  const STEP = 4;
  const [W, H] = [b.map.width * 64 / STEP, b.map.height * 64 / STEP];
  const reached = new Uint8Array(W * H);
  const queue: number[] = [];
  const within = ([x0, y0, x1, y1]: readonly number[], x: number, y: number): boolean => x >= x0! && y >= y0! && x < x1! && y < y1!;
  const visit = (k: number): void => {
    if (k < 0 || k >= W * H || reached[k] || (only && !within(only.box, (k % W) * STEP, Math.floor(k / W) * STEP)) || !free((k % W) * STEP, Math.floor(k / W) * STEP)) return;
    reached[k] = 1;
    queue.push(k);
  };
  const [sx, sy] = only?.from ?? [b.map.spawn.x * 64 + 32, b.map.spawn.y * 64 + 32];
  visit((sy / STEP) * W + sx / STEP);
  expect(queue.length, 'the waking place stands free').toBe(1);
  const bare = new Set<string>();
  const steps = new Set<string>();
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    for (const n of [k - 1, k + 1, k - W, k + W]) visit(n);
    const [x, y] = [(k % W) * STEP, Math.floor(k / W) * STEP];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nx, ny] = [x + dx * STEP, y + dy * STEP];
      if (boxFree(nx, ny, open, [])) continue;
      const span = (at: number, half: number): number[] => [...new Set([Math.floor((at - half + 0.01) / 64), Math.floor((at + half - 0.01) / 64)])];
      // the step her box would lie over: both tiles open to her, and no way from the one to the other
      for (const tx of span(nx, BODY_BOX.w / 2)) for (const ty of span(ny, BODY_BOX.h / 2)) for (const [bx, above] of [[tx - 1, ty], [tx, ty - 1]] as const) {
        const id = `${bx},${above}>${tx},${ty}`;
        if (steps.has(id) || !span(nx, BODY_BOX.w / 2).includes(bx) || !span(ny, BODY_BOX.h / 2).includes(above)) continue;
        if (!open(tx, ty, [tx, ty]) || !open(bx, above, [bx, above]) || open(tx, ty, [bx, above])) continue;
        if (!seen(x, y)) steps.add(id);
      }
      for (const tx of span(nx, BODY_BOX.w / 2)) for (const ty of span(ny, BODY_BOX.h / 2)) {
        const id = `${tx},${ty}`;
        if (walkable(tx, ty, state.player) || things.has(id) || bare.has(id)) continue;
        // ground the map calls shut and her body walks on stops nobody
        if (ground.beside(tx, ty) && open(tx, ty, [Math.floor(x / 64), Math.floor(y / 64)])) continue;
        // soles off the picture stand on nothing that can be judged: the world ends there, and that is seen
        const sole = y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS);
        if (x <= 64 || sole < 0 || x >= scene.width + 64 || sole >= scene.height) continue;
        if (!seen(x, y)) bare.add(id);
      }
    }
  }
  const at = (id: string): number => { const [x, y] = id.split(',').map(Number); return y! * 1000 + x!; };
  return { bare: [...bare].sort((p, q) => at(p) - at(q)), steps: [...steps].sort(), reached: (x, y) => reached[Math.round(y / STEP) * W + Math.round(x / STEP)] === 1, free, open, discs };
}
let ground: ReturnType<typeof walked>;
beforeAll(() => { ground = walked(); }, 240_000);

test('no shut tile stops a walk with nothing drawn at the soles but the ones named, each with its reason, and that list only shrinks', () => {
  const now = ground.bare;
  const named = Object.values(STOPS).flat();
  expect(new Set(named).size, 'a tile is named once').toBe(named.length);
  expect({ bare: now.filter((id) => !named.includes(id)), mended: named.filter((id) => !now.includes(id)) }, 'bare: draw what stops there, or open the tile; mended: take the tile off the list').toEqual({ bare: [], mended: [] });
});

test('no step between two open tiles stops a walk with nothing drawn at the soles but the ones named, and that list only shrinks', () => {
  const named = Object.values(STEPS).flat();
  expect({ bare: ground.steps.filter((id) => !named.includes(id)), mended: named.filter((id) => !ground.steps.includes(id)) }, 'bare: draw what stops there, or give it a line; mended: take the step off the list').toEqual({ bare: [], mended: [] });
});

test('the south hall\'s north ledge as it was, a step of the map a row of slabs south of the drawn ledge, is found', () => {
  const was = walked({ ...blocks, lines: lines.filter((l) => l.id !== 'hall-north-ledge') }, { ...named, tiles: [...named.tiles, [13, 29]], cut: named.cut.filter(([x, y]) => !(y === 28 && x! >= 13 && x! <= 18) && !(x === 13 && y === 29)) },
    { from: [16 * 64 + 32, 27 * 64 + 32], box: [12 * 64, 26 * 64, 22 * 64, 32 * 64] });
  expect(was.steps.length, was.steps.join(' ')).toBeGreaterThan(2);
  expect(was.steps.every((id) => /^1[3-8],28>1[3-8],29$/.test(id)), was.steps.join(' ')).toBe(true);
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
 * The shut tiles that looked empty and are walked on (27.12), each walked by held keys as a player walks it: in from every side that is open and out again the other way. A leg is held until the
 * body's middle is past a line of the world (art px), and ends on the tile named.
 */
const OPENED: readonly (readonly [tile: string, from: readonly [number, number], legs: readonly (readonly [way: 'left' | 'right' | 'up' | 'down', past: number, on: string])[]])[] = [
  // the ground by the lamp post of the hut's yard
  ['33,23', [2080, 1504], [['right', 2150, '33,23'], ['up', 1426, '33,22'], ['down', 1495, '33,23'], ['left', 2084, '32,23']]],
  ['33,23', [2160, 1568], [['up', 1510, '33,23'], ['down', 1560, '33,24']]],
  // the ground below the boulder at the moor wall
  ['34,24', [2144, 1568], [['right', 2191, '34,24'], ['up', 1496, '34,23'], ['down', 1559, '34,24'], ['left', 2153, '33,24']]],
  ['34,24', [2190, 1632], [['up', 1574, '34,24'], ['down', 1624, '34,25']]],
  // the tiles her body alone walks on (body-ground.json)
  ['14,11', [872, 736], [['right', 944, '14,11'], ['left', 872, '13,11']]],
  ['14,11', [984, 736], [['left', 912, '14,11'], ['right', 984, '15,11']]],
  ['14,11', [928, 792], [['up', 720, '14,11'], ['down', 792, '14,12']]],
  ['10,12', [728, 800], [['left', 656, '10,12'], ['right', 728, '11,12']]],
  ['10,12', [672, 744], [['down', 816, '10,12'], ['up', 744, '10,11']]],
  ['10,12', [696, 856], [['up', 784, '10,12'], ['down', 856, '10,13']]],
  ['28,13', [1768, 840], [['right', 1840, '28,13'], ['left', 1768, '27,13']]],
  ['28,13', [1824, 920], [['up', 872, '28,13'], ['down', 920, '28,14']]],
  ['11,14', [680, 928], [['right', 752, '11,14'], ['left', 680, '10,14']]],
  ['11,14', [736, 872], [['down', 944, '11,14'], ['up', 872, '11,13']]],
  ['13,15', [808, 992], [['right', 880, '13,15'], ['left', 808, '12,15']]],
  ['13,15', [864, 936], [['down', 1008, '13,15'], ['up', 936, '13,14']]],
  ['17,18', [1064, 1184], [['right', 1136, '17,18'], ['left', 1064, '16,18']]],
  ['17,18', [1120, 1128], [['down', 1200, '17,18'], ['up', 1128, '17,17']]],
  ['38,18', [2408, 1184], [['right', 2480, '38,18'], ['left', 2408, '37,18']]],
  ['38,18', [2464, 1240], [['up', 1168, '38,18'], ['down', 1240, '38,19']]],
  // up to the wall that runs through it
  ['35,22', [2224, 1412], [['right', 2245, '35,22'], ['left', 2224, '34,22']]],
  ['35,29', [2216, 1888], [['right', 2288, '35,29'], ['left', 2216, '34,29']]],
  ['35,29', [2272, 1944], [['up', 1872, '35,29'], ['down', 1944, '35,30']]],
  ['13,29', [808, 1888], [['right', 880, '13,29'], ['left', 808, '12,29']]],
  // up to the foot of the hall's north ledge
  ['13,29', [881, 1912], [['up', 1870, '13,29'], ['down', 1912, '13,29'], ['left', 824, '12,29']]],
  ['1,10', [152, 672], [['left', 80, '1,10'], ['right', 152, '2,10']]],
  ['1,10', [88, 616], [['down', 688, '1,10'], ['up', 616, '1,9']]],
  ['14,20', [872, 1312], [['right', 944, '14,20'], ['left', 872, '13,20']]],
  ['14,20', [948, 1256], [['down', 1328, '14,20'], ['up', 1256, '14,19']]],
  ['30,20', [1896, 1312], [['right', 1968, '30,20'], ['left', 1896, '29,20']]],
  ['30,20', [1952, 1256], [['down', 1328, '30,20'], ['up', 1256, '30,19']]],
  ['12,21', [856, 1376], [['left', 784, '12,21'], ['right', 856, '13,21']]],
  ['12,21', [788, 1320], [['down', 1392, '12,21'], ['up', 1320, '12,20']]],
  ['30,22', [1896, 1452], [['right', 1968, '30,22'], ['left', 1896, '29,22']]],
  ['30,22', [1956, 1384], [['down', 1456, '30,22'], ['up', 1384, '30,21']]],
  ['17,23', [1064, 1504], [['right', 1136, '17,23'], ['left', 1064, '16,23']]],
  ['17,23', [1120, 1448], [['down', 1520, '17,23'], ['up', 1448, '17,22']]],
  ['24,24', [1512, 1568], [['right', 1584, '24,24'], ['left', 1512, '23,24']]],
  ['24,24', [1568, 1512], [['down', 1584, '24,24'], ['up', 1512, '24,23']]],
  ['26,24', [1640, 1568], [['right', 1712, '26,24'], ['left', 1640, '25,24']]],
  ['26,24', [1696, 1512], [['down', 1584, '26,24'], ['up', 1512, '26,23']]],
  // a crown of the grove
  ['16,25', [1056, 1568], [['down', 1640, '16,25'], ['up', 1568, '16,24']]],
  // the dens of the two wolves, by day
  ['14,21', [928, 1312], [['down', 1376, '14,21'], ['up', 1312, '14,20']]],
  ['15,25', [992, 1568], [['down', 1632, '15,25'], ['up', 1568, '15,24']]],
  // the point by the knoll and the lake's south shore
  ['8,15', [480, 1020], [['right', 530, '8,15'], ['left', 480, '7,15']]],
  // the sand under the bridge's south-east end
  ['9,12', [688, 808], [['left', 620, '9,12'], ['right', 688, '10,12']]],
  ['8,31', [544, 2080], [['up', 2040, '8,31'], ['down', 2080, '8,32']]],
  ['9,31', [608, 2080], [['up', 2030, '9,31'], ['down', 2080, '9,32']]],
  // the last column of the painting
  ...([[6, 404], [7, 448], [16, 1056], [18, 1208], [19, 1248], [20, 1312], [21, 1360]] as const).map(([y, at]) => [`39,${y}`, [2464, at], [['right', 2520, `39,${y}`], ['left', 2464, `38,${y}`]]] as const),
  ['39,33', [2520, 2090], [['down', 2114, '39,33'], ['up', 2090, '39,32']]],
  // the ruins: round the first broken wall, between the columns, before the broken arch and in the hall
  ['19,13', [1220, 920], [['up', 851, '19,13'], ['down', 920, '19,14']]],
  ['20,14', [1272, 932], [['right', 1324, '20,14'], ['left', 1272, '19,14']]],
  ['20,14', [1360, 900], [['left', 1300, '20,14'], ['right', 1360, '21,14']]],
  ['20,14', [1296, 880], [['down', 939, '20,14'], ['up', 880, '20,13']]],
  ['22,14', [1392, 912], [['right', 1451, '22,14'], ['left', 1392, '21,14']]],
  ['22,14', [1412, 880], [['down', 939, '22,14'], ['up', 880, '22,13']]],
  ['25,14', [1680, 936], [['left', 1620, '25,14'], ['right', 1680, '26,14']]],
  ['25,14', [1652, 872], [['down', 940, '25,14'], ['up', 872, '25,13']]],
  ['25,14', [1640, 976], [['up', 916, '25,14'], ['down', 976, '25,15']]],
  ['21,15', [1360, 928], [['down', 962, '21,15'], ['up', 928, '21,14']]],
  ['24,15', [1608, 968], [['left', 1555, '24,15'], ['right', 1608, '25,15']]],
  ['25,18', [1584, 1168], [['right', 1624, '25,18'], ['left', 1584, '24,18']]],
  ['25,18', [1604, 1128], [['down', 1196, '25,18'], ['up', 1128, '25,17']]],
  ['25,18', [1604, 1240], [['up', 1171, '25,18'], ['down', 1240, '25,19']]],
  ['29,18', [1840, 1160], [['right', 1898, '29,18'], ['left', 1840, '28,18']]],
  ['29,18', [1928, 1188], [['left', 1877, '29,18'], ['right', 1928, '30,18']]],
  ['29,18', [1880, 1136], [['down', 1196, '29,18'], ['up', 1136, '29,17']]],
  ['29,18', [1860, 1240], [['up', 1171, '29,18'], ['down', 1240, '29,19']]],
  ['27,27', [1712, 1764], [['right', 1771, '27,27'], ['left', 1712, '26,27']]],
  ['27,27', [1732, 1816], [['up', 1752, '27,27'], ['down', 1816, '27,28']]],
  ['18,32', [1136, 2072], [['right', 1194, '18,32'], ['left', 1136, '17,32']]],
  ['18,32', [1224, 2072], [['left', 1171, '18,32'], ['right', 1224, '19,32']]],
  ['18,32', [1168, 2120], [['up', 2069, '18,32'], ['down', 2120, '18,33']]],
  // the moor and the terraces, up to each wall
  ['37,21', [2360, 1368], [['right', 2399, '37,21'], ['left', 2360, '36,21']]],
  ['36,22', [2288, 1412], [['right', 2346, '36,22'], ['left', 2288, '35,22']]],
  ['35,24', [2224, 1544], [['right', 2247, '35,24'], ['left', 2224, '34,24']]],
  ['35,24', [2244, 1624], [['up', 1555, '35,24'], ['down', 1624, '35,25']]],
  ['36,28', [2288, 1796], [['right', 2346, '36,28'], ['left', 2288, '35,28']]],
  ['36,28', [2308, 1768], [['down', 1815, '36,28'], ['up', 1768, '36,27']]],
  ['36,30', [2288, 1924], [['right', 2348, '36,30'], ['left', 2288, '35,30']]],
  ['36,30', [2384, 1964], [['left', 2324, '36,30'], ['right', 2384, '37,30']]],
  ['36,30', [2308, 2008], [['up', 1939, '36,30'], ['down', 2008, '36,31']]],
  ['37,30', [2352, 1956], [['right', 2411, '37,30'], ['left', 2352, '36,30']]],
  ['37,30', [2380, 2008], [['up', 1963, '37,30'], ['down', 2008, '37,31']]],
  ['38,31', [2416, 1988], [['right', 2439, '38,31'], ['left', 2416, '37,31']]],
  ['38,31', [2436, 2072], [['up', 2003, '38,31'], ['down', 2072, '38,32']]],
  ['38,32', [2416, 2052], [['right', 2475, '38,32'], ['left', 2416, '37,32']]],
  ['38,32', [2436, 2118], [['up', 2067, '38,32'], ['down', 2118, '38,33']]],
  // the terraces' rim, up to it from below through the open tiles it runs in
  ['36,11', [2332, 690], [['down', 712, '36,11'], ['up', 690, '36,10']]],
  ['36,12', [2288, 780], [['right', 2304, '36,12'], ['left', 2288, '35,12']]],
  ['36,13', [2288, 860], [['right', 2304, '36,13'], ['left', 2288, '35,13']]],
  ['36,14', [2288, 900], [['right', 2347, '36,14'], ['left', 2288, '35,14']]],
  ['36,14', [2352, 992], [['up', 915, '36,14'], ['down', 992, '36,15']]],
  ['37,14', [2372, 1000], [['up', 957, '37,14'], ['down', 1000, '37,15']]],
  ['38,15', [2416, 984], [['right', 2476, '38,15'], ['left', 2416, '37,15']]],
  ['38,15', [2472, 1048], [['up', 1014, '38,15'], ['down', 1048, '38,16']]],
  ['31,14', [1988, 984], [['up', 917, '31,14'], ['down', 984, '31,15']]],
  ['37,8', [2384, 496], [['down', 516, '37,8'], ['up', 496, '37,7']]],
  // the huts and their yards
  ['2,21', [112, 1388], [['right', 172, '2,21'], ['left', 112, '1,21']]],
  ['2,21', [208, 1372], [['left', 147, '2,21'], ['right', 208, '3,21']]],
  ['2,21', [132, 1432], [['up', 1363, '2,21'], ['down', 1432, '2,22']]],
  ['3,21', [184, 1384], [['right', 234, '3,21'], ['left', 184, '2,21']]],
  ['31,17', [2064, 1092], [['left', 2004, '31,17'], ['right', 2064, '32,17']]],
  ['31,17', [1988, 1064], [['down', 1118, '31,17'], ['up', 1064, '31,16']]],
  ['31,23', [1968, 1476], [['right', 2003, '31,23'], ['left', 1968, '30,23']]],
  ['31,23', [1992, 1544], [['up', 1491, '31,23'], ['down', 1544, '31,24']]],
];
const HELD = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
test.each(OPENED)('the opened tile %s is walked into and out of again by held keys', (tile, [x, y], legs) => {
  expect(ground.reached(x, y), 'the start is on the walk').toBe(true);
  const w = new Walker();
  [w.x, w.y] = [x, y];
  let on = '';
  let been = false;
  for (const [way, past, end] of legs) {
    const [dx, dy] = HELD[way];
    const there = (): boolean => (dx ? (w.x - past) * dx : (w.y - past) * dy) >= 0;
    for (let f = 0; f < 240 && !there(); f++) w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
    on = `${Math.floor(w.x / 64)},${Math.floor(w.y / 64)}`;
    expect(on, `${way} ends at ${w.x.toFixed(1)},${w.y.toFixed(1)}`).toBe(end);
    expect(there(), `${way} is stopped at ${w.x.toFixed(1)},${w.y.toFixed(1)}`).toBe(true);
    been ||= on === tile;
  }
  expect(been, 'the walk stood on the tile').toBe(true);
  expect(on, 'the walk ends off the tile').not.toBe(tile);
});

test('her middle stops 14 px before the painting\'s end, left and right, and no further off', () => {
  for (const [x, y, way, end] of [[96, 1376, 'left', 64], [2464, 1248, 'right', scene.width + 64]] as const) {
    const w = new Walker();
    [w.x, w.y] = [x, y];
    for (let f = 0; f < 120; f++) w.frame([...HELD[way]], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
    expect(Math.abs(end - w.x), `${way} ends at ${w.x.toFixed(1)}`).toBeGreaterThanOrEqual(BODY_BOX.w / 2);
    expect(Math.abs(end - w.x), `${way} ends at ${w.x.toFixed(1)}`).toBeLessThanOrEqual(SEEN);
  }
});

describe('the den of a wolf that is out at night alone', () => {
  const b: Bundle = loadCoreBundle();
  const dens = bodyGroundOf(b, makeWalkable(b, true));
  const wolves = hazardsOf(b).filter((h) => dens.den(h.rect.x, h.rect.y) === h);
  /** the first hour from the start of the world at which the beast is out, or not */
  const hour = (h: (typeof wolves)[number], out: boolean): number => {
    for (let tick = 0; tick < 1e8; tick += 10_000) if (windowOpen(b, h, tick) === out) return tick;
    throw new Error(`${h.id} is never ${out ? 'out' : 'in'}`);
  };
  const nights = new Map(wolves.map((h) => [h, hour(h, true)]));
  const touches = (w: Walker, { x, y }: { x: number; y: number }): boolean =>
    Math.abs(w.x - x * 64 - 32) < 32 + BODY_BOX.w / 2 && Math.abs(w.y - y * 64 - 32) < 32 + BODY_BOX.h / 2;
  /** holds a key for two seconds with the wolf out and says whether her box was ever on the tile once it had been clear of it */
  const learnt = new Walker() as unknown as { outline: unknown };
  const held = (w: Walker, h: (typeof wolves)[number], [dx, dy]: readonly [number, number], frames = 120): boolean => {
    // the outline of the land's feet is made once for all walkers
    (w as unknown as { outline: unknown }).outline = learnt.outline;
    const night = nights.get(h)!;
    let [clear, back] = [!touches(w, h.rect), false];
    for (let f = 0; f < frames; f++) {
      w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, (x, y, from) => ground.open(x, y, from) && !denShut(b, dens, x, y, night, w), ground.discs);
      if (!touches(w, h.rect)) clear = true;
      else if (clear) back = true;
    }
    return back;
  };

  test('is the ground of the two wolves of the valley, and open to her body by day', () => {
    expect(wolves.map((h) => `${h.rect.x},${h.rect.y}`).sort()).toEqual(['14,21', '15,25']);
    for (const h of wolves) expect(denShut(b, dens, h.rect.x, h.rect.y, hour(h, false), { x: 0, y: 0 })).toBe(false);
  });

  test('stops her at night: a key held towards the wolf from any side never takes her onto its tile', () => {
    let walks = 0;
    for (const h of wolves) for (const [dx, dy] of Object.values(HELD)) for (let off = -28; off <= 28; off += 4) {
      const w = new Walker();
      [w.x, w.y] = [h.rect.x * 64 + 32 - dx * 72 + (dx ? 0 : off), h.rect.y * 64 + 32 - dy * 72 + (dy ? 0 : off)];
      if (!ground.reached(w.x, w.y) || !ground.free(w.x, w.y)) continue;
      walks++;
      expect(held(w, h, [dx, dy]), `${h.id}: held ${dx},${dy}, she stands at ${w.x.toFixed(0)},${w.y.toFixed(0)}`).toBe(false);
      expect(touches(w, h.rect)).toBe(false);
    }
    expect(walks).toBeGreaterThan(40);
  });

  test('lets her walk off when the night finds her on it, from every place on it, and not back', () => {
    let places = 0;
    for (const h of wolves) for (let x = h.rect.x * 64 - 12; x < h.rect.x * 64 + 76; x += 8) for (let y = h.rect.y * 64 - 4; y < h.rect.y * 64 + 72; y += 8) {
      if (!ground.reached(x, y)) continue;
      places++;
      const off = Object.values(HELD).filter((way) => {
        const w = new Walker();
        [w.x, w.y] = [x, y];
        const back = held(w, h, way);
        if (touches(w, h.rect)) return false;
        return !back && !held(w, h, [-way[0], -way[1]]);
      });
      expect(off.length, `${h.id}: from ${x},${y}`).toBeGreaterThan(0);
    }
    expect(places).toBeGreaterThan(100);
  }, 120_000);
});

// where the still water's field leaves the water out (the reeds by the tongue) no water line holds her: her soles are read at their outer edges, against the furthest scene px they may show at
test.each([
  // the tip of the grass tongue by the knoll: the grass ends at y779 at x530 and at y784 at x548
  ['down', [588, 1096], 780],
  ['down', [596, 1096], 784],
  // the beach of the ruins' river: the drawn water starts at x1826
  ['right', [1824, 1056], 1832],
] as const)('%s held from %j ends with both soles on the ground, at their outer edges too', (way, [x, y], end) => {
  expect(ground.reached(x, y), 'the start is on the walk').toBe(true);
  const w = new Walker();
  [w.x, w.y] = [x, y];
  for (let f = 0; f < 200; f++) w.frame([...HELD[way]], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
  const edge = way === 'down' ? w.y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS) : w.x - 64 + SOLE_HALF;
  expect(edge, `it stands at ${w.x.toFixed(1)},${w.y.toFixed(1)}`).toBeLessThanOrEqual(end);
});

test('each tile the shore, the bridge and the painting\'s end gave her is walked onto and off again by held keys', () => {
  const given = [
    '39,6', '39,7', '39,15', '39,16', '39,18', '39,19', '39,20', '39,21', '39,32', '39,33', '7,10', '9,10', '7,13', '9,13', '9,12',
    '8,15', '30,17', '11,21', '3,23', '5,24', '5,28', '6,29', '8,31', '9,31', '9,17', '14,21', '15,25', '16,25',
  ];
  const on = (w: Walker, x: number, y: number): boolean => Math.floor(w.x / 64) === x && Math.floor(w.y / 64) === y;
  const never = given.filter((tile) => {
    const [x, y] = tile.split(',').map(Number) as [number, number];
    for (const [dx, dy] of Object.values(HELD)) for (const back of [4, 12, 24, 40]) for (let off = -28; off <= 28; off += 4) {
      const w = new Walker();
      [w.x, w.y] = [x * 64 + 32 - dx * (32 + back) + (dx ? 0 : off), y * 64 + 32 - dy * (32 + back) + (dy ? 0 : off)];
      if (!ground.reached(w.x, w.y)) continue;
      for (let f = 0; f < 60 && !on(w, x, y); f++) w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
      if (!on(w, x, y)) continue;
      for (let f = 0; f < 60 && on(w, x, y); f++) w.frame([-dx, -dy], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
      if (!on(w, x, y)) return false;
    }
    return true;
  });
  expect(never).toEqual([]);
}, 120_000);

test('her soles stay in the picture at its south end', () => {
  for (let x = 352; x < 2400; x += 64) {
    const w = new Walker();
    [w.x, w.y] = [x, 2080];
    if (!ground.reached(x, 2080)) continue;
    for (let f = 0; f < 90; f++) w.frame([0, 1], 1000 / 60, LIGHT_STEP_MS, ground.open, ground.discs);
    expect(w.y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS), `from ${x}`).toBeLessThanOrEqual(scene.height);
    if (x === 352 || x === 1376) expect(Math.floor(w.y / 64), 'the gates in the row below are used from the last row of tiles').toBe(33);
  }
});

/** Ground a named tile (body-ground.json) holds on the far side of what is drawn in it: a body would stand free there (world art px), and no walk may come to it. */
const BEHIND: readonly (readonly [what: string, at: readonly [number, number]])[] = [
  ['the scattered stones east of the ruins\' middle heap', [1400, 1000]],
  ['the pocket north of the stone ring', [1440, 992]],
  ['the hall\'s heap', [1688, 1200]],
  ['the scarecrow\'s fence', [2032, 1160]],
  ['the upper hut', [2096, 928]],
  ['the hut in the yard, its roof', [2088, 1384]],
  ['the hut in the yard, behind its fence', [2008, 1440]],
  ['the hut by the lake', [216, 1312]],
  ['the moor walls, between the second and the third', [2280, 1496]],
  ['the moor walls, beside the path', [2280, 1560]],
  ['the moor walls, past the fallen stones of 37,21', [2392, 1456]],
  ['the lower moor wall behind the pines', [2448, 1632]],
  ['the terrace walls, past the fallen stones of 36,29', [2328, 1888]],
  ['the lower terrace wall', [2472, 1944]],
];
test.each(BEHIND)('no walk comes behind %s', (_, [x, y]) => {
  expect(ground.free(x, y), 'a body stands free there: the bar can fail').toBe(true);
  expect(ground.reached(x, y)).toBe(false);
});

test('the ground her body alone walks on leads to no open tile the map\'s own ways do not lead to: the arch shut, nobody comes past it by the tiles beside it', () => {
  const b = loadCoreBundle();
  const { player } = newState(b, 6);
  const walkable = makeWalkable(b, true);
  const goes = stepRuleFor(b);
  const at = { ...player, restored: ['core/old-bridge'] };
  const led = new Set([`${b.map.spawn.x},${b.map.spawn.y}`]);
  for (const id of led) {
    const [x, y] = id.split(',').map(Number) as [number, number];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (walkable(x + dx, y + dy, at) && goes(x, y, x + dx, y + dy)) led.add(`${x + dx},${y + dy}`);
  }
  const past = new Set<string>();
  // an open tile with no way onto it in the map (the grass tongue by the knoll) is stood on from the bank, and she is told there (`told`)
  const rims = new Set([...named.cut.map((c) => c.join(',')), ...named.told.map(([x, y]) => `${x},${y}`)]);
  const stood = new Set<string>();
  for (let y = 0; y < b.map.height * 64; y += 4) for (let x = 0; x < b.map.width * 64; x += 4) if (ground.reached(x, y)) {
    const id = `${Math.floor(x / 64)},${Math.floor(y / 64)}`;
    stood.add(id);
    // an open tile a terrace's rim runs through (`cut`) is stood on below its rim: nothing leads on from there, or the tiles past it were in the list too
    if (walkable(Math.floor(x / 64), Math.floor(y / 64), at) && !led.has(id) && !rims.has(id)) past.add(id);
  }
  expect([...past]).toEqual([]);
  // the tile beside the arch is walked on, and the arch's own ground is not
  expect(stood.has('25,14')).toBe(true);
  for (const id of ['23,12', '24,12', '23,13', '24,13', '23,14', '24,14', '23,15']) expect(led.has(id) || !stood.has(id), id).toBe(true);
  // a jump, a throw and a save start from the tile she is told on: beside the arch these are open tiles the map's ways lead to
  for (const id of ['25,14', '24,15', '22,14']) for (const t of bodyGroundOf(b, walkable).beside(...(id.split(',').map(Number) as [number, number]))!) expect(led.has(t.join(',')), `${id} is told on ${t}`).toBe(true);
});

/** The things painted into the ground picture have no pixels of their own: their outlines are read off the picture once, by the line that stops her there. A new or moved line brings its outline. */
const OUTLINES = (JSON.parse(readFileSync(join(GAME, 'test', 'fixtures', 'valley-painted-in-outlines.json'), 'utf8')) as { outlines: Record<string, [number, number][][]> }).outlines;
/** Lines that hold her further than `SEEN` from their outline, art px, each with its reason. A line that is mended comes off, and none may hold her further than here. */
const HELD_FAR: Readonly<Record<string, readonly [px: number, why: string]>> = {
  'terr-rim': [18.3, 'the terrace\'s rim: judged by walked stills on 27.12, and it stays'],
  'terr-rim-top': [16.6, 'the terrace\'s rim: judged by walked stills on 27.12, and it stays'],
};
/** Lines no held key ends at. */
const NOT_HELD: readonly string[] = ['bridge-wing-north-west', 'ruin-stones-west', 'terr-L-top', 'terr-rim-bend', 'west-hut-lamp'];
const toOutline = (x: number, y: number, outline: readonly (readonly [number, number])[]): number => {
  let [inside, near] = [false, Infinity];
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!;
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const at = long ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    near = Math.min(near, Math.hypot(x - ax - at * (bx - ax), y - ay - at * (by - ay)));
  });
  return inside ? 0 : near;
};
/** The furthest from anything whose outline is read (her own line's thing or one beside it) that a line holds the middle of her lowest sole, in walks with each held key; undefined when no walk ends at it. */
const furthest = (line: BlockLine, outlines: readonly (readonly (readonly [number, number])[])[] = Object.values(OUTLINES).flat()): number | undefined => {
  const mine = landDiscs(1, 1 + PAINTED_TOP_ROWS)({ ...blocks, lines: [line] }, [{}, () => []], [{}, () => []]);
  const xs = mine.map((d) => d.x);
  const ys = mine.map((d) => d.y);
  const own = new Set(mine.map((d) => `${d.x},${d.y}`));
  const near = [...mine, ...ground.discs.filter((d) => !own.has(`${d.x},${d.y}`) && d.x > Math.min(...xs) - 200 && d.x < Math.max(...xs) + 200 && d.y > Math.min(...ys) - 200 && d.y < Math.max(...ys) + 200)];
  const touch = (list: readonly Disc[], x: number, y: number): boolean => list.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);
  const snap = (v: number): number => Math.round(v / 8) * 8;
  let most: number | undefined;
  for (const [dx, dy] of Object.values(HELD)) {
    const done = new Set<string>();
    for (const d of mine) {
      const starts = [24, 32, 40, 48, 56, 64].map((far) => [snap(d.x - dx * far), snap(d.y - dy * far)] as const);
      const from = starts.find(([x, y]) => ground.reached(x, y) && !touch(near, x, y));
      if (!from || done.has(from.join(','))) continue;
      done.add(from.join(','));
      const w = new Walker();
      [w.x, w.y] = from;
      let still = 0;
      for (let f = 0; f < 150 && still < 12; f++) {
        const [px, py] = [w.x, w.y];
        w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, ground.open, near);
        still = Math.hypot(w.x - px, w.y - py) < 0.01 ? still + 1 : 0;
      }
      const [nx, ny] = [w.x + dx * 2, w.y + dy * 2];
      if (still < 12 || !touch(mine, nx, ny)) continue;
      const sole = [w.x - 64, w.y + SOLE_DRAWN - 64 * (1 + PAINTED_TOP_ROWS)] as const;
      most = Math.max(most ?? 0, Math.min(...outlines.map((o) => toOutline(...sole, o))));
    }
  }
  return most;
};

test('a held key ends within 16 px of what is painted into the ground, at every line whose outline is read', () => {
  const far: string[] = [];
  const never: string[] = [];
  const mended: string[] = [];
  for (const id of Object.keys(OUTLINES)) {
    const line = lines.find((l) => l.id === id);
    if (!line) { far.push(`${id}: no such line`); continue; }
    const px = furthest(line);
    const named = HELD_FAR[id];
    if (px === undefined) never.push(id);
    else if (px > (named?.[0] ?? SEEN)) far.push(`${id}: ${px.toFixed(1)}`);
    if (named && (px === undefined || px <= SEEN)) mended.push(id);
  }
  expect({ far, mended }, 'far: move the line to what is drawn; mended: take it off HELD_FAR').toEqual({ far: [], mended: [] });
  expect(never.sort(), 'no walk ends at these').toEqual([...NOT_HELD].sort());
}, 240_000);

test('the bridge\'s north side with its foot 14 px lower, as it stood once, is found', () => {
  const now = lines.find((l) => l.id === 'bridge-north')!;
  const low = { ...now, pts: now.pts.map(([x, y]) => [x, y! > 326 ? 343 : y] as [number, number]) };
  expect(furthest(now, OUTLINES['bridge-north'])).toBeLessThanOrEqual(SEEN);
  expect(furthest(low as BlockLine, OUTLINES['bridge-north'])).toBeGreaterThan(SEEN + 8);
});
