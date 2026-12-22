/**
 * The camera's zoom is the place's own, whoever set it last: after the stone's hold, a turn of the wheel and back, or a resize, the player has the view from before.
 * On a painted land the release asked the pixel land's rule, and every new player's camera stayed a third too far out after the first fire (22.12).
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { RICH } from '../src/config';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { WorldScene } from '../src/scenes/world';
import { cameraZoom } from '../src/view';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

interface Zoomed {
  cam: { zoom: number };
  time: { now: number };
  scale: { width: number; height: number };
  fit(): void;
  onWheel(deltaY: number): void;
  stoneStop(slot: string): Promise<void>;
  stoneRelease(): void;
}

const bundle = loadBundle();
const SLOT = bundle.map.slots[0]!.id;
/** 1920 x 1080: the pixel land is drawn at 8 there, the painted one at 12 */
const PAINTED = 12;

function sceneOf(painted: boolean): Zoomed {
  app.painted = (painted ? { zoom: () => PAINTED } : undefined) as typeof app.painted;
  const cam = { zoom: 0, setZoom(z: number) { this.zoom = z; return this; }, stopFollow: () => undefined, startFollow: () => undefined, centerOn: () => undefined };
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: bundle, cam, cameras: { main: cam }, scale: { width: 1920, height: 1080 }, time: { now: 1000 }, wheel: 0, wheelAt: 0, stoneHeld: false, player: {},
    shade: { setSize: () => undefined }, drawFrame: () => undefined,
  }) as unknown as Zoomed;
  scene.fit();
  return scene;
}

const wheel = (s: Zoomed, deltaY: number): void => {
  s.time.now += 10_000;
  s.onWheel(deltaY);
};

describe.each([['a painted land', true, PAINTED], ['the pixel land', false, cameraZoom(1080)]] as const)('the zoom on %s', (_, painted, own) => {
  const motion = RICH.motion;
  afterEach(() => {
    RICH.motion = motion;
    app.painted = undefined;
  });

  test.each([0, 1, 2])('the stone holds closer than the view before it, in whole steps, and gives that view back (wheel step %i)', async (steps) => {
    RICH.motion = false;
    const s = sceneOf(painted);
    expect(s.cam.zoom).toBe(own);
    for (let i = 0; i < steps; i++) wheel(s, -100);
    const before = s.cam.zoom;
    expect(before).toBe(own + 4 * steps);
    await s.stoneStop(SLOT);
    expect(s.cam.zoom).toBeGreaterThan(before);
    expect((s.cam.zoom - before) % 4).toBe(0);
    const held = s.cam.zoom;
    s.fit();   // a resize in the hold keeps it
    expect(s.cam.zoom).toBe(held);
    s.stoneRelease();
    expect(s.cam.zoom).toBe(before);
  });

  test('the wheel in and back out ends at the view before it, and a resize keeps the step', () => {
    RICH.motion = false;
    const s = sceneOf(painted);
    wheel(s, -100);
    s.fit();
    expect(s.cam.zoom).toBe(own + 4);
    wheel(s, 100);
    wheel(s, 100);
    expect(s.cam.zoom).toBe(own);
  });
});
