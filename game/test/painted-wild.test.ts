/**
 * The animals' ground in the painted valley (game/src/painted-wild.ts): the land's closed cells and face discs are shut to a walking animal, and the roe still reaches the water and the grass
 * with them shut. The scene is the painted land itself, so a wall or face added by a later cut is shut without anyone listing it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

import { type State, newState, step, tagAt, wildStep, wildWorld } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
import { shutTiles } from '../src/painted-wild';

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
