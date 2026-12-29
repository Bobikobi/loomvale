import { expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { PaintedMount } from '../src/painted';
import { PaintedBlades } from '../src/painted-blades';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : stub), apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true });
});

test('a stump takes its cached contact shade on the turn frame and bakes a missing shade after the pause', () => {
  const ref = 'core/base-kit:props/tree_oak';
  const stump = 'core/base-kit:props/oak_stump';
  const draw = (key: string) => ({
    texture: { key }, frame: { texture: { key }, name: '__BASE', cutHeight: 2 },
  });
  const img = { active: true, x: 0, y: 0, ...draw(ref) };
  const tree = { id: 'oak', ref, stump, x: 0, y: 0, img };
  const shadeImage = { setOrigin: () => shadeImage, setScale: () => shadeImage, setFlipX: () => shadeImage,
    setRotation: () => shadeImage, setDepth: () => shadeImage, setBlendMode: () => shadeImage,
    setTint: () => shadeImage, setVisible: () => shadeImage, setData: () => shadeImage,
  };
  const shade = vi.fn((_key: string) => shadeImage);
  const time = { now: 5000 };
  const cached = new Set<string>([`painted:log-seat:${stump}|__BASE`]);
  const world = { time, player: { texture: { key: 'player' } }, nodes: new Map([[tree.id, img]]), noCast: new Set(), textures: { exists: (key: string) => cached.has(key) }, add: { image: (_x: number, _y: number, key: string) => shade(key) } };
  const makeSeat = vi.fn();
  const maskOf = vi.fn(() => ({ w: 2, h: 2, d: new Uint8Array(4) }));
  const seats = new Map();
  const blades = Object.assign(Object.create(PaintedBlades.prototype) as object, {
    world, seats, maskOf, makeSeat,
  });
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world, blades, trees: new Map([[tree.id, tree]]), bark: { had: (key: string) => key, stepCarried: () => false },
    stumps: new Set(), uncoloured: new Set(), hold: new Set(), seated: new Map(), rootTop: new Map([[stump, 0]]),
    kitTrees: [img], treeByImage: new Map([[img, tree]]), turnedStumps: [], onStone: () => false, herSpot: () => img, seatsAt: time.now,
  }) as unknown as PaintedMount;
  const step = (mount as unknown as { stepKitTrees(): void }).stepKitTrees.bind(mount);
  const old = app.painted;
  app.painted = mount;
  try {
    const turn = (key: string): void => {
      Object.assign(img, draw(mount.nodeSkin(tree.id, key, img.x, img.y)));
      step();
    };
    turn(stump);
    expect(shade).toHaveBeenCalledExactlyOnceWith(`painted:log-seat:${stump}|__BASE`);
    expect(makeSeat).not.toHaveBeenCalled();
    expect(maskOf).not.toHaveBeenCalled();

    // Repeat the fall with a cold cache.
    cached.clear();
    seats.clear();
    turn(ref);
    turn(stump);
    time.now += 999;
    step();
    expect(shade).toHaveBeenCalledTimes(1);
    expect(makeSeat).not.toHaveBeenCalled();
    time.now++;
    step();
    expect(makeSeat).toHaveBeenCalledTimes(1);
    expect(shade).toHaveBeenCalledTimes(2);
  } finally {
    app.painted = old;
  }
});
