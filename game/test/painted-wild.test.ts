/**
 * The animals' ground in the painted valley (game/src/painted-wild.ts): the land's closed cells and face discs are shut to a walking animal, and the roe still reaches the water and the grass
 * with them shut. The scene is the painted land itself, so a wall or face added by a later cut is shut without anyone listing it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

import { type State, SHELTER_RAIN, newState, step, tagAt, wildKindOf, wildStep, wildWorld } from '@game/kernel';

import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { DRINK_MUZZLE } from '../src/clips';
import { type DrawnWater, FISH_REACH, FISH_ROOM, SHELTER_TREE, SWIM_BODY, crownTiles, dryTiles, openWater, shutTiles, waterAtMuzzle } from '../src/painted-wild';

/** scene px a texel of the water field (painted.ts ART) */
const ART = 4;
const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8'));
let bundle: ReturnType<typeof loadBundle>;
beforeAll(() => { bundle = loadBundle(); });

describe('the painted valley shuts its walls and stone faces to the animals', () => {
  test('a closed cell and a face disc are shut, an open cell and a trunk disc are not', () => {
    const shut = new Set(shutTiles(scene, 1, 1, scene.cols + 2, scene.rows + 2));
    const w = scene.cols + 2;
    for (let cy = 0; cy < scene.rows; cy++) {
      for (let cx = 0; cx < scene.cols; cx++) {
        if (scene.cells[cy][cx] === '#') expect(shut.has((cy + 1) * w + cx + 1), `closed cell ${cx},${cy}`).toBe(true);
      }
    }
    const face = scene.feet.find((f: number[]) => f[2] === 0.5);
    expect(shut.has((Math.floor(face[1] / scene.cell) + 1) * w + Math.floor(face[0] / scene.cell) + 1)).toBe(true);
    expect(shut.has(1 * w + 1)).toBe(false);
  });

  test('a tile outside the map is skipped, not wrapped onto the next row', () => {
    const w = scene.cols + 2;
    expect(shutTiles(scene, 5, 1, w, scene.rows + 2).every((i) => i % w >= 5)).toBe(true);
  });

  test('with them shut no roe tile lands on one, and the roe still drinks and grazes', () => {
    const w = scene.cols + 2;
    const shut = shutTiles(scene, 1, 1, w, scene.rows + 2);
    const set = new Set(shut);
    const r = step(bundle, newState(bundle, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s: State = r.state;
    s.player.at = [4, 7];
    const world = wildWorld(bundle, shut);
    const anchors = new Set(bundle.map.creatures!.spots.map((sp) => sp.y * w + sp.x));
    const entered = new Set<number>();
    const states = new Set<string>();
    for (let ms = 50_000; ms < 50_000 + 40 * 60_000; ms += bundle.params.wild.tick_ms) {
      wildStep(bundle, world, s, { face: [0, 1], gait: 'still', asleep: true }, ms);
      for (const a of world.animals) {
        if (a.kind !== 'core/roe' || !a.stepped) continue;
        states.add(a.c.state);
        for (const t of a.path) entered.add(t[1] * bundle.map.width + t[0]);
      }
    }
    expect([...entered].filter((i) => set.has(i) && !anchors.has(i))).toEqual([]);
    expect(states.has('DRINK')).toBe(true);
    const tags = new Set([...entered].map((i) => tagAt(bundle.map, i % bundle.map.width, Math.floor(i / bundle.map.width))));
    expect(tags.has('meadow')).toBe(true);
    expect(tags.has('riverbank')).toBe(true);
  });
});

describe('a swimmer stays in the water the painting draws', () => {
  const field = readPng(join(LAND, 'tiles', 'still-field.png'));
  const water: DrawnWater = { alpha: Array.from({ length: field.width * field.height }, (_, i) => field.data[i * 4 + 3]!), gw: field.width, gh: field.height, cell: ART };
  const w = scene.cols + 2;
  const h = scene.rows + 2;
  const swimmers = () => bundle.map.creatures!.spots.filter((s) => wildKindOf(bundle, s.kind)?.flight === 'swim');

  test('every swimmer of the map lives on a tile whose drawn water holds its body', () => {
    const dry = new Set(dryTiles(water, scene.cell, 1, 1, w, h));
    expect(swimmers().length).toBeGreaterThan(0);
    expect(swimmers().filter((s) => dry.has(s.y * w + s.x))).toEqual([]);
  });

  test('every fishing tile of the map draws its fish and float on painted water near it', () => {
    const slots = bundle.map.slots.filter((q) => Object.values(bundle.resources).some((r) => r.game === 'fish' && r.place?.slot === q.id));
    expect(slots.length).toBeGreaterThan(0);
    for (const q of slots) {
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
        if (tagAt(bundle.map, x, y) !== 'water') continue;
        const mid = [(x - 0.5) * scene.cell, (y - 0.5) * scene.cell] as const;
        const at = openWater(water, ...mid);
        expect(at, `tile ${x},${y}`).toBeDefined();
        expect(Math.hypot(at![0] - mid[0], at![1] - mid[1])).toBeLessThanOrEqual(FISH_REACH);
        for (let dy = -FISH_ROOM.y; dy < FISH_ROOM.y; dy++) for (let dx = -FISH_ROOM.x; dx < FISH_ROOM.x; dx++) {
          expect(water.alpha[Math.floor((at![1] + dy) / ART) * water.gw + Math.floor((at![0] + dx) / ART)]!).toBeGreaterThanOrEqual(128);
        }
      }
    }
    expect(openWater(undefined, 100, 100)).toBeUndefined();
  });

  test('no swimmer is drawn past the water\'s edge, standing or between two tiles, while it grazes and while it flees', () => {
    const dry = dryTiles(water, scene.cell, 1, 1, w, h);
    const steps = new Set<string>();
    const moved = new Set<number>();
    for (const [at, asleep] of [[[7, 9], true], [[9, 13], false]] as [[number, number], boolean][]) {
      const r = step(bundle, newState(bundle, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
      if (!r.ok) throw new Error(r.error);
      const s: State = r.state;
      s.player.at = at;
      const world = wildWorld(bundle, undefined, dry);
      for (let ms = 50_000; ms < 50_000 + 8 * 60_000; ms += bundle.params.wild.tick_ms) {
        wildStep(bundle, world, s, { face: [0, 1], gait: 'still', asleep }, ms);
        for (const a of world.animals) {
          if (!a.stepped || wildKindOf(bundle, a.kind)?.flight !== 'swim') continue;
          if (a.path.length) moved.add(a.spot);
          [a.from, ...a.path].forEach((to, i, line) => steps.add([...line[Math.max(0, i - 1)]!, ...to].join()));
        }
      }
    }
    const wetAt = (px: number, py: number) => water.alpha[Math.floor(py / water.cell) * water.gw + Math.floor(px / water.cell)]! >= 128;
    const past = [...steps].filter((key) => {
      const [ax, ay, bx, by] = key.split(',').map(Number) as [number, number, number, number];
      for (let k = 0; k <= 16; k++) {
        const foot = [(ax + ((bx - ax) * k) / 16 - 0.5) * scene.cell, (ay + ((by - ay) * k) / 16) * scene.cell] as const;
        for (let dy = 1; dy <= SWIM_BODY.length; dy++) for (let dx = -SWIM_BODY.half; dx < SWIM_BODY.half; dx++) if (!wetAt(foot[0] + dx, foot[1] - dy)) return true;
      }
      return false;
    });
    expect(past).toEqual([]);
    expect(moved.size).toBeGreaterThan(1);
  });

  test('the drawn swimmers fit the body the tiles are read for', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'kit', 'core', 'creatures');
    for (const kind of new Set(swimmers().map((s) => s.kind.slice('core/'.length)))) for (const verb of ['walk', 'idle']) for (const view of ['left', 'front', 'back']) {
      const img = readPng(join(dir, `${kind}_${verb}_${view}.png`));
      const size = img.height;
      for (let f = 0; f < img.width / size; f++) {
        let [x0, x1, y0, y1] = [size, -1, size, -1];
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (img.data[(y * img.width + f * size + x) * 4 + 3]! > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        expect(x1 - x0 + 1, `${kind} ${verb} ${view} ${f} wide`).toBeLessThanOrEqual(SWIM_BODY.half * 2);
        expect(y1 - y0 + 1, `${kind} ${verb} ${view} ${f} long`).toBeLessThanOrEqual(SWIM_BODY.length);
      }
    }
  });

  test('until the water is read every tile is shut, and a swimmer keeps its place', () => {
    expect(dryTiles(undefined, scene.cell, 1, 1, w, h).length).toBe(w * h);
  });
});

describe('a drinking animal\'s ring', () => {
  // two texels of water beside eight of sand, 4 scene px each: water from 32 on
  const strip: DrawnWater = { alpha: [0, 0, 0, 0, 0, 0, 0, 0, 255, 255], gw: 10, gh: 1, cell: ART };

  test('lies at the muzzle over water, or just past it the way the animal faces, and nowhere else', () => {
    expect(waterAtMuzzle(strip, 35, 2, 1)).toEqual([35, 2]);
    expect(waterAtMuzzle(strip, 26, 2, 1)).toEqual([32, 2]);
    expect(waterAtMuzzle(strip, 26, 2, -1)).toBeUndefined();
    expect(waterAtMuzzle(strip, 10, 2, 1)).toBeUndefined();
    expect(waterAtMuzzle(undefined, 35, 2, 1)).toBeUndefined();
  });

  test('a roe on the painted land has such water at some of the banks it drinks from', () => {
    const field = readPng(join(LAND, 'tiles', 'still-field.png'));
    const water: DrawnWater = { alpha: Array.from({ length: field.width * field.height }, (_, i) => field.data[i * 4 + 3]!), gw: field.width, gh: field.height, cell: ART };
    const clip = bundle.sprites['core/base-kit:creatures/roe_drink_left'] as unknown as { scale: number; creature_clip: { anchor: [number, number] } };
    const [mx, my] = DRINK_MUZZLE['core/roe']!;
    const out = (clip.creature_clip.anchor[0] - mx) * clip.scale;
    const up = (clip.creature_clip.anchor[1] - my) * clip.scale;
    let wet = 0;
    for (let y = 0; y < scene.rows; y++) {
      for (let x = 0; x < scene.cols; x++) {
        if (scene.cells[y][x] !== '.') continue;
        for (const to of [-1, 1]) {
          if (scene.cells[y][x + to] === '~' && waterAtMuzzle(water, (x + 0.5) * scene.cell + to * out, (y + 1) * scene.cell - up, to)) wet++;
        }
      }
    }
    expect(wet).toBeGreaterThan(5);
  });
});

describe('the tiles with a drawn tree over them, where the animals shelter from the rain', () => {
  const W = 10;
  /** a tree whose foot stands `below` scene px under the foot of tile (x, y), its middle `aside` px beside the tile's */
  const tree = (x: number, y: number, over: Partial<{ kind: string; w: number; h: number; below: number; aside: number }> = {}) => {
    const { kind = 'oak', w = 80, h = 100, below = 0, aside = 0 } = over;
    const fy = (y + 1) * 64 + below;
    return { kind, w, h, x0: (x + 0.5) * 64 + aside - w / 2, y0: fy + 1 - h, fy };
  };
  const over = (...t: ReturnType<typeof tree>[]) => [...crownTiles(t, 64, 0, 0, W, W).keys()].sort((a, b) => a - b);

  test('an animal stands before the trunk with the leaves over it: not behind it, not beside the crown, not at a bush', () => {
    const here = 4 * W + 3;
    expect(over(tree(3, 4))).toEqual([here]);
    // the band is one tile deep, so a trunk belongs to one tile, and to both on its very edge
    expect(SHELTER_TREE.front + SHELTER_TREE.behind).toBe(64);
    expect(over(tree(3, 4, { below: 1 - SHELTER_TREE.front }))).toEqual([here]);
    expect(over(tree(3, 4, { below: SHELTER_TREE.behind - 1 }))).toEqual([here]);
    expect(over(tree(3, 4, { below: SHELTER_TREE.behind }))).toEqual([here, here + W]);
    expect(over(tree(3, 4, { below: SHELTER_TREE.behind + 1 }))).toEqual([here + W]);
    expect(over(tree(3, 4, { aside: 32 }))).toEqual([here, here + 1]);
    expect(over(tree(3, 4, { aside: 32, w: 60 }))).toEqual([]);
    expect(over(tree(3, 4, { kind: 'bush' }), tree(5, 5, { h: SHELTER_TREE.tall - 1 }))).toEqual([]);
  });

  test('the crown is the tallest tree over the tile, its foot the row the tree is drawn by, and the scene lies where the map says', () => {
    const [low, high] = [tree(3, 4, { h: 70, aside: 10 }), tree(3, 4, { h: 120, below: -10 })];
    for (const pieces of [[low, high], [high, low]]) {
      const crown = crownTiles(pieces, 64, 1, 2, W, W).get(6 * W + 4)!;
      expect(crown.x).toBeCloseTo(4.5);
      expect(crown.foot).toBeCloseTo(2 + (high.fy + 1) / 64);
      expect((crown.foot - crown.y) * 64).toBeCloseTo(120 * SHELTER_TREE.middle);
    }
  });

  test('a tree at the edge of the land names no tile off the map', () => {
    for (const t of [tree(0, 0, { w: 400 }), tree(9, 9, { w: 400 }), tree(-3, 2), tree(4, 12)]) {
      for (const i of over(t)) {
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(W * W);
        expect(Math.abs((i % W) - 4.5)).toBeLessThan(5);
      }
    }
    expect(over(tree(0, 0, { w: 400 }))).toEqual([0, 1, 2]);
  });

  test('the painted valley: enough grove tiles have one, and in the rain the animals that shelter are at them', () => {
    const { width, height } = bundle.map;
    const crowns = crownTiles(scene.objects, scene.cell, 1, 1, width, height);
    const grove = [...crowns.keys()].filter((i) => tagAt(bundle.map, i % width, Math.floor(i / width)) === 'grove');
    expect(grove.length).toBeGreaterThan(30);
    const r = step(bundle, newState(bundle, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s: State = r.state;
    const housed = new Map<number, string>();
    for (const at of [[20, 14], [4, 10], [31, 8]] as const) {
      s.player.at = [at[0], at[1]];
      const world = wildWorld(bundle, shutTiles(scene, 1, 1, width, height), undefined, [...crowns.keys()]);
      for (let ms = 1_100_000; ms < 1_160_000; ms += bundle.params.wild.tick_ms) wildStep(bundle, world, s, { face: [0, 1], gait: 'still', asleep: true, rain: SHELTER_RAIN }, ms);
      for (const a of world.animals) {
        if (!a.stepped || !a.c.cover) continue;
        expect(a.c.at, `${a.kind} at spot ${a.spot}`).toEqual(a.c.cover);
        expect(grove).toContain(a.c.at[1] * width + a.c.at[0]);
        housed.set(a.spot, a.kind);
      }
    }
    const count = (kind: string) => [...housed.values()].filter((k) => k === kind).length;
    // counted on 24.12: 9 of the 9 crows, 6 of the 7 deer, 7 of the 10 hares and 4 of the 10 sparrows. A deer and a hare find every tree in reach taken, and the rest have no grove tree in their roam;
    // the bounds leave room for a tree that moves
    for (const [kind, least] of [['core/crow', 7], ['core/roe', 5], ['core/hare', 5], ['core/sparrow', 3]] as const) expect(count(kind), kind).toBeGreaterThanOrEqual(least);
  });
});
