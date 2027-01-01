import * as Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { LYING_TURN, TORCH_SHEET } from '../src/scenes/lying-torches';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  class Image {}
  class Sprite {}
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => (key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub),
    apply: () => stub,
  });
  const GameObjects = new Proxy({ Image, Sprite } as Record<string | symbol, unknown>, { get: (target, key) => target[key] ?? stub });
  return new Proxy({ default: stub, GameObjects } as Record<string | symbol, unknown>, {
    get: (target, key) => (key === 'then' ? undefined : (target[key] ?? stub)),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

const before = { painted: app.painted, bundle: app.bundle };
afterEach(() => Object.assign(app, before));

test('a thrown or lying torch is no body for the night light, so it throws no shadow of a standing one; a rock beside it still is', () => {
  const ROCK = 'core/base-kit:props/rock';
  const piece = (key: string, rotation: number) =>
    Object.assign(Object.create(Phaser.GameObjects.Image.prototype) as Phaser.GameObjects.Image, {
      texture: { key }, rotation, visible: true, alpha: 1, lighting: true, x: 50, y: 50, originX: 0.5, originY: 0.5, displayWidth: 16, displayHeight: 16,
    });
  const rock = piece(ROCK, 0);
  app.painted = { baseMode: true } as unknown as typeof app.painted;
  app.bundle = { sprites: { [ROCK]: {}, [TORCH_SHEET]: {} } } as unknown as typeof app.bundle;
  const world = Object.assign(Object.create(WorldScene.prototype) as { kitCasters(): readonly unknown[] }, {
    normals: { has: () => true },
    signBoards: { empty: true },
    time: { now: 0 },
    player: {},
    children: { list: [piece(TORCH_SHEET, 0), rock, piece(TORCH_SHEET, LYING_TURN), piece(TORCH_SHEET, 0.9)] },
    cameras: { main: { worldView: { x: 0, y: 0, right: 100, bottom: 100 } } },
  });
  expect(world.kitCasters()).toEqual([rock]);
});
