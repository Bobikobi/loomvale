/** The dark cloud round a wolf leaves the warning alone: its eye opens on the same frame with the cloud and without. The scene is built bare, with only what the eye and the cloud touch. */
import { afterEach, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import type { WolfCloud } from '../src/mist-cloud';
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

const kept = app.painted;
afterEach(() => { app.painted = kept; });

/** A wolf stands behind a trunk, comes out of it and goes behind the next: whether its eye shows in each frame, and its cloud's strength. */
function walk(misty: boolean): { eye: boolean[]; cloud: number[] } {
  let covered = true;
  app.painted = {
    baseMode: true, piecesVersion: 1, misty,
    standsOver: () => covered,
    scenePoint: (x: number, y: number) => [x * 4, y * 4],
    mistClouds() {},
  } as unknown as typeof app.painted;
  const gaze = { visible: false, x: 0, y: 0, setTexture() { return this; }, setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }, setVisible(v: boolean) { this.visible = v; return this; } };
  const h: { cloud?: WolfCloud; [k: string]: unknown } = {
    gaze, art: { foot: { x: 100, y: 100 }, sunk: 0 },
    spr: { visible: true, depth: 100, getData: () => undefined, frame: { name: '0' }, texture: { key: 'core/wolf' }, scaleX: 0.25, scaleY: 0.25, flipX: false },
  };
  const found = { key: 'core/wolf_idle_side', view: 'side', head: [20, 10], cell: [64, 64], anchor: [32, 60], w: 64, h: 64, flip: false };
  const time = { now: 0 };
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    hazards: [h], wolfClouds: [], time, cameras: { main: { worldView: { x: 0, y: 0, right: 480, bottom: 270 } } },
  }) as unknown as { placeGaze(...a: unknown[]): void; cloudWolves(ms: number): void };
  const eye: boolean[] = [];
  const cloud: number[] = [];
  for (let i = 0; i < 200; i++) {
    time.now = i * 20;
    covered = i < 40 || i >= 120;
    world.placeGaze(h, found, true, false);
    eye.push(gaze.visible);
    world.cloudWolves(20);
    cloud.push(h.cloud?.strength ?? 0);
  }
  return { eye, cloud };
}

it('the eye shows in the same frames with the cloud and without', () => {
  const on = walk(true);
  const off = walk(false);
  expect(on.eye).toEqual(off.eye);
  expect(on.eye.indexOf(true)).toBeGreaterThan(0);
  expect(off.cloud.every((s) => s === 0)).toBe(true);
  // no cloud before the eye: it would warn of a wolf nothing else shows yet
  expect(on.cloud.findIndex((s) => s > 0)).toBe(on.eye.indexOf(true));
  expect(Math.max(...on.cloud)).toBe(1);
});
