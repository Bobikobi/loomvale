/**
 * The animals' ground in the painted valley (game/src/painted-wild.ts): the land's closed cells and face discs are shut to a walking animal, and the roe still reaches the water and the grass
 * with them shut. The scene is the painted land itself, so a wall or face added by a later cut is shut without anyone listing it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

import { type State, SHELTER_RAIN, newState, step, tagAt, wildKindOf, wildStep, wildWorld } from '@game/kernel';

import { REPO_ROOT } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { DRINK_MUZZLE } from '../src/clips';
import { type DrawnWater, FISH_REACH, FISH_ROOM, SWIM_BODY, crownTiles, dryTiles, openWater, perches, roofTiles, shutTiles, waterAtMuzzle } from '../src/painted-wild';
import { LEASH } from '../src/wild-motion';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

/** scene px a texel of the water field (painted.ts ART) */
const ART = 4;
/** the land's first row on the map: one ring, and the rows on top that wait for their paint */
const OY = 1 + PAINTED_TOP_ROWS;
const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8'));
let bundle: ReturnType<typeof loadBundle>;
beforeAll(() => { bundle = loadBundle(); });

describe('the painted valley shuts its walls and stone faces to the animals', () => {
  test('a closed cell and a face disc are shut, an open cell and a trunk disc are not', () => {
    const shut = new Set(shutTiles(scene, 1, 1, scene.cols + 2, scene.rows + 2)); // the land alone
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
    const shut = shutTiles(scene, 1, OY, w, scene.rows + 1 + OY);
    const set = new Set(shut);
    const r = step(bundle, newState(bundle, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s: State = r.state;
    s.player.at = [4, 12];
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
  const h = scene.rows + 1 + OY;
  const swimmers = () => bundle.map.creatures!.spots.filter((s) => wildKindOf(bundle, s.kind)?.flight === 'swim');

  test('every swimmer of the map lives on a tile whose drawn water holds its body', () => {
    const dry = new Set(dryTiles(water, scene.cell, 1, OY, w, h));
    expect(swimmers().length).toBeGreaterThan(0);
    expect(swimmers().filter((s) => dry.has(s.y * w + s.x))).toEqual([]);
  });

  test('every fishing tile of the map draws its fish and float on painted water near it', () => {
    const slots = bundle.map.slots.filter((q) => Object.values(bundle.resources).some((r) => r.game === 'fish' && r.place?.slot === q.id));
    expect(slots.length).toBeGreaterThan(0);
    for (const q of slots) {
      for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) {
        if (tagAt(bundle.map, x, y) !== 'water') continue;
        const mid = [(x - 0.5) * scene.cell, (y - PAINTED_TOP_ROWS - 0.5) * scene.cell] as const;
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
    const dry = dryTiles(water, scene.cell, 1, OY, w, h);
    const steps = new Set<string>();
    const moved = new Set<number>();
    for (const [at, asleep] of [[[7, 14], true], [[9, 18], false]] as [[number, number], boolean][]) {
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
        const foot = [(ax + ((bx - ax) * k) / 16 - 0.5) * scene.cell, (ay - PAINTED_TOP_ROWS + ((by - ay) * k) / 16) * scene.cell] as const;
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
    expect(dryTiles(undefined, scene.cell, 1, OY, w, h).length).toBe(w * h);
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

describe('the trees the animals shelter at from the rain', () => {
  const file = JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', 'valley-v1.shelter.json'), 'utf8'));
  const row = { cell: [3, 4], stand: [230, 330], crown: [220, 250], foot: 315, piece: 'oak #1' };

  test('a tree of the file lies where the map says, with its crown, its foot and the place before its trunk', () => {
    const crowns = crownTiles({ format: 1, scene: 'land', from: {}, trees: [row] }, 'land', 64, 1, 2, 10);
    expect([...crowns.keys()]).toEqual([6 * 10 + 4]);
    const crown = crowns.get(64)!;
    expect(crown.x).toBeCloseTo(1 + 220 / 64);
    expect(crown.y).toBeCloseTo(2 + 250 / 64);
    expect(crown.foot).toBeCloseTo(2 + 315 / 64);
    // the tile's own point is (224, 320) of the land
    expect(crown.lean![0]).toBeCloseTo(6 / 64);
    expect(crown.lean![1]).toBeCloseTo(10 / 64);
  });

  test('a bird sings from no tree that can be felled', () => {
    const crowns = crownTiles({ format: 1, scene: 'land', from: {}, trees: [row, { ...row, cell: [5, 4] }] }, 'land', 64, 1, 2, 10);
    expect(perches(crowns, new Set(), () => 'wood')).toHaveLength(2);
    expect(perches(crowns, new Set([64]), (at) => (at === 64 ? 'wood' : 'town'))).toEqual([{ x: 0.5 + 220 / 64, y: 1.5 + 250 / 64, area: 'town' }]);
  });

  test('a land without the file, or with another land\'s, has none', () => {
    const roof = { cell: [3, 2], top: [208, 96], foot: 180, piece: 'house #1' };
    expect([...roofTiles({ format: 1, scene: 'land', from: {}, trees: [], roofs: [roof] }, 'land', 64, 1, 2, 10)]).toEqual([[44, { x: 4.25, y: 3.5, foot: 4.8125 }]]);
    expect(roofTiles({ format: 1, scene: 'land', from: {}, trees: [row] }, 'land', 64, 1, 2, 10).size).toBe(0);
    for (const none of [undefined, null, {}, { format: 2, scene: 'land', trees: [row] }, { format: 1, scene: 'other', trees: [row] }, { format: 1, scene: 'land' }]) expect(crownTiles(none, 'land', 64, 1, 1, 10).size).toBe(0);
  });

  test('every tree of the valley stands on an open tile of the land, and its animal less than half a tile from the tile\'s own point', () => {
    const { width, height } = bundle.map;
    const shut = new Set(shutTiles(scene, 1, OY, width, height));
    const crowns = crownTiles(file, scene.id, scene.cell, 1, OY, width);
    expect(crowns.size).toBe(file.trees.length);
    for (const [i, c] of crowns) {
      expect(shut.has(i), `tile ${i % width},${Math.floor(i / width)}`).toBe(false);
      expect(Math.hypot(...c.lean!)).toBeLessThanOrEqual(LEASH);
      // the animal is drawn over its tree, and the leaves are over it
      const foot = Math.floor(i / width) + 1 + c.lean![1];
      expect(foot).toBeGreaterThan(c.foot);
      expect(c.y).toBeLessThan(foot - 0.5);
    }
  });

  test('the painted valley: in the rain the animals that shelter are at its drawn trees, in the grove and in the meadow', () => {
    const { width, height } = bundle.map;
    const crowns = crownTiles(file, scene.id, scene.cell, 1, OY, width);
    const tag = (i: number) => tagAt(bundle.map, i % width, Math.floor(i / width));
    for (const [ground, least] of [['grove', 12], ['meadow', 12]] as const) expect([...crowns.keys()].filter((i) => tag(i) === ground).length, ground).toBeGreaterThan(least);
    const r = step(bundle, newState(bundle, 916), { t: 'start', race: 'core/human', name: 'Watcher' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s: State = r.state;
    const housed = new Map<number, string>();
    for (const at of [[20, 19], [4, 15], [31, 13]] as const) {
      s.player.at = [at[0], at[1]];
      const world = wildWorld(bundle, shutTiles(scene, 1, OY, width, height), undefined, [...crowns.keys()]);
      for (let ms = 1_100_000; ms < 1_160_000; ms += bundle.params.wild.tick_ms) wildStep(bundle, world, s, { face: [0, 1], gait: 'still', asleep: true, rain: SHELTER_RAIN }, ms);
      for (const a of world.animals) {
        if (!a.stepped || !a.c.cover) continue;
        expect(a.c.at, `${a.kind} at spot ${a.spot}`).toEqual(a.c.cover);
        expect(crowns.has(a.c.at[1] * width + a.c.at[0])).toBe(true);
        housed.set(a.spot, a.kind);
      }
    }
    const count = (kind: string) => [...housed.values()].filter((k) => k === kind).length;
    // counted on 24.12: 9 of the 9 crows, 5 of the 7 deer, 10 of the 10 hares and 8 of the 10 sparrows; the other four have no drawn tree in reach or find it taken. The bounds leave room for a tree that moves
    for (const [kind, least] of [['core/crow', 7], ['core/roe', 4], ['core/hare', 7], ['core/sparrow', 6]] as const) expect(count(kind), kind).toBeGreaterThanOrEqual(least);
  });
});
