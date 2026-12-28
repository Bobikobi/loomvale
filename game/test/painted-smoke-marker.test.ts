import { afterEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { SMOKE_PUFFS } from '../src/hookbridge';
import { PaintedMount } from '../src/painted';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});

afterEach(() => {
  delete app.painted;
});

function markerImage(key: string) {
  const image = {
    texture: { key },
    visible: true,
    setOrigin() { return this; },
    setScale() { return this; },
    setDepth() { return this; },
    setPosition() { return this; },
    setAlpha() { return this; },
    setVisible(visible: boolean) {
      this.visible = visible;
      return this;
    },
  };
  return image;
}

test('chimney smoke placement keeps the painted air cut while classic placement shows the marker', () => {
  const session = { pos: [0, 0], state: { player: { restored: ['test/bridge'] } } };
  const images: ReturnType<typeof markerImage>[] = [];
  const world = Object.assign(Object.create(WorldScene.prototype) as {
    placeSmoke(s: typeof session, clears: [], time: number): void;
  }, {
    smokeMark: [],
    chimneys: [{ x: 200, y: 50 }],
    cameras: { main: { worldView: { x: 0, y: 0, width: 100, height: 100 } } },
    night: 0,
    children: { list: images },
    add: {
      image: (_x: number, _y: number, key: string) => {
        const image = markerImage(key);
        images.push(image);
        return image;
      },
    },
  });

  world.placeSmoke(session, [], 0);
  expect(images).toHaveLength(SMOKE_PUFFS.length);
  expect(images.every((image) => image.visible)).toBe(true);

  const mount = Object.assign(Object.create(PaintedMount.prototype) as PaintedMount, { world });
  app.painted = mount;
  (mount as unknown as { hideAir(): void }).hideAir();
  expect(images.every((image) => !image.visible)).toBe(true);
  world.placeSmoke(session, [], 16);
  expect(images.every((image) => !image.visible)).toBe(true);
});
