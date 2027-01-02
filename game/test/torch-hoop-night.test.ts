/** The flame in the town's hoop is a light by night, never a body of the pool: as one, each step of its loop laid the shadows of two lights again (80 fills in 240 frames, 2.1.2027). */
import * as Phaser from 'phaser';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { TORCH_FLAME_SHEET, TORCH_SHEET } from '../src/scenes/lying-torches';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const LANTERN = 'core/base-kit:props/lantern_post';

let bundle: ReturnType<typeof loadBundle>;
beforeAll(() => {
  bundle = loadBundle();
}, 60_000);

afterEach(() => {
  delete app.painted;
  delete (app as Partial<typeof app>).bundle;
});

test('a burning flame sheet with the night lighting on is not listed among the bodies, and a lamp post is', () => {
  app.bundle = bundle as typeof app.bundle;
  app.painted = { baseMode: true, hold: new Set() } as unknown as typeof app.painted;
  const piece = (key: string) => Object.assign(new (Phaser.GameObjects.Image as unknown as new () => object)(), {
    visible: true, alpha: 1, lighting: true, x: 200, y: 200, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, texture: { key },
  });
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    noKitNormals: false, normals: { has: () => true }, time: { now: 0 }, signBoards: { empty: true }, player: {},
    cameras: { main: { worldView: { x: 100, y: 100, right: 340, bottom: 300 } } },
    children: { list: [piece(TORCH_FLAME_SHEET), piece(TORCH_SHEET), piece(LANTERN)] },
  }) as unknown as { kitCasters(): readonly { texture: { key: string } }[] };
  expect(world.kitCasters().map((g) => g.texture.key)).toEqual([LANTERN]);
});
