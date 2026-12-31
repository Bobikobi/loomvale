import type { Bundle } from '@game/kernel';
import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { emptySlots } from '../src/places';
import { WorldScene } from '../src/scenes/world';
import { WorldAir, type Local } from '../src/world-air';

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
  const scene = Object.setPrototypeOf({}, WorldScene.prototype) as {
    readAirOverrides(): void;
    cloudForce: number;
    skyForce: string;
    gloomForce: number;
  };
  const add = { image: vi.fn(() => image), particles: vi.fn(() => emitter) };
  const tweens = { add: vi.fn() };
  const locals: Local[] = [];
  const air = new WorldAir(
    { add, tweens } as unknown as ConstructorParameters<typeof WorldAir>[0],
    { fog: 9000, flat: 2, mist: 8000, motes: 9100 },
  );
  const state = Object.assign(air, { bakeFog }) as unknown as {
    sunDust?: object;
    cloudBake: { k: number }[];
    fogs: object[];
    fogMotes: object[];
  };
  const empty = emptySlots(bundle);
  air.buildFog(empty, locals);
  air.buildAir(() => scene.readAirOverrides());
  return { scene, air, state, empty, add, tweens, bakeFog };
}

test('painted land keeps the empty slots and weather inputs without building sun dust, slot fog or banks', () => {
  app.painted = {} as NonNullable<typeof app.painted>;
  const world = buildAir();
  expect(world.empty).toEqual([slot]);
  expect(world.state.sunDust).toBeUndefined();
  expect([world.scene.cloudForce, world.scene.skyForce, world.scene.gloomForce]).toEqual([2, 'rain', 0.5]);
  expect(world.bakeFog).not.toHaveBeenCalled();
  expect(world.add.image).toHaveBeenCalledTimes(9);
  expect(world.state.fogs).toHaveLength(0);
  expect(world.air.banks).toHaveLength(0);
  expect(world.add.particles).not.toHaveBeenCalled();
  // The cloud can still draw on the frame its first texture is attached.
  expect(world.state.cloudBake.map((job) => job.k).sort()).toEqual([1, 2, 3]);
});

test('pixel ground still builds sun dust, both slot patches, nine cloud images and three banks', () => {
  const world = buildAir();
  expect(world.state.sunDust).toBeDefined();
  expect(world.bakeFog).toHaveBeenCalledTimes(1);
  expect(world.state.fogs).toHaveLength(2);
  expect(world.state.fogMotes).toHaveLength(1);
  expect(world.tweens.add).toHaveBeenCalledTimes(2);
  expect(world.air.clouds).toHaveLength(9);
  expect(world.air.banks).toHaveLength(3);
  expect(world.state.cloudBake.map((job) => job.k).sort()).toEqual([1, 2, 3]);
});
