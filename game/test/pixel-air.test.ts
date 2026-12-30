import type { Bundle } from '@game/kernel';
import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { WorldScene } from '../src/scenes/world';

// The scene's own air builders, with stand-ins for Phaser's drawing calls.
vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => {
      if (key === 'prototype') return target.prototype;
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then' || key === Symbol.iterator) return undefined;
      return stub;
    },
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : target[key] ?? stub,
    has: () => true,
  });
});

afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
});

const slot = { id: 'empty', kind: 'ruin', x: 3, y: 4, w: 2, h: 2 };
const bundle = { map: { slots: [slot] }, resources: {}, treasures: {}, npcs: {}, restores: {} } as unknown as Bundle;

function buildAir() {
  vi.stubGlobal('location', { search: '?debug&cloud=2&sky=rain&gloom=0.5' });
  const image = {
    setOrigin: () => image, setScale: () => image, setDepth: () => image,
    setAlpha: () => image, setData: vi.fn(),
  };
  const emitter = { setDepth: () => emitter };
  const bakeFog = vi.fn(() => true);
  const fields = {
    b: bundle, bakeFog,
    add: { image: vi.fn(() => image), particles: vi.fn(() => emitter) },
    tweens: { add: vi.fn() },
    banks: [], clouds: [], cloudBake: [] as { k: number }[], fogs: [], fogMotes: [], locals: [],
  };
  const scene = Object.setPrototypeOf(fields, WorldScene.prototype) as typeof fields & {
    buildFog(): void;
    buildAir(): void;
    empty: typeof slot[];
    sunDust?: object;
    cloudForce: number;
    skyForce: string;
    gloomForce: number;
  };
  scene.buildFog();
  scene.buildAir();
  return scene;
}

test('painted land keeps the empty slots and weather inputs without building sun dust, slot fog or banks', () => {
  app.painted = {} as NonNullable<typeof app.painted>;
  const world = buildAir();
  expect(world.empty).toEqual([slot]);
  expect(world.sunDust).toBeUndefined();
  expect([world.cloudForce, world.skyForce, world.gloomForce]).toEqual([2, 'rain', 0.5]);
  expect(world.bakeFog).not.toHaveBeenCalled();
  expect(world.add.image).toHaveBeenCalledTimes(9);
  expect(world.fogs).toHaveLength(0);
  expect(world.banks).toHaveLength(0);
  expect(world.add.particles).not.toHaveBeenCalled();
  // The cloud can still draw on the frame its first texture is attached.
  expect(world.cloudBake.map((job) => job.k).sort()).toEqual([1, 2, 3]);
});

test('pixel ground still builds sun dust, both slot patches, nine cloud images and three banks', () => {
  const world = buildAir();
  expect(world.sunDust).toBeDefined();
  expect(world.bakeFog).toHaveBeenCalledTimes(1);
  expect(world.fogs).toHaveLength(2);
  expect(world.fogMotes).toHaveLength(1);
  expect(world.tweens.add).toHaveBeenCalledTimes(2);
  expect(world.clouds).toHaveLength(9);
  expect(world.banks).toHaveLength(3);
  expect(world.cloudBake.map((job) => job.k).sort()).toEqual([1, 2, 3]);
});
