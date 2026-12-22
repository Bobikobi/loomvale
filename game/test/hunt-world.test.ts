/** The valley's scene where one part waits on another: the scene is built bare, with only what each beat touches. */
import { afterEach, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import { WorldScene } from '../src/scenes/world';
import type { UI } from '../src/ui/ui';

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
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('../src/walking', async (original) => ({ ...await original<typeof import('../src/walking')>(), jumpTarget: () => [5, 6] }));

afterEach(() => { vi.unstubAllGlobals(); delete app.painted; });

/** A scene with these parts and no others. */
const bare = <T>(parts: Record<string, unknown>) => Object.assign(Object.create(WorldScene.prototype) as object, parts) as T;

it('a jump whose asking already ended in a fall wakes the player in town, and does not leave the body standing', async () => {
  app.ui = { toast: vi.fn() } as unknown as UI;
  const woke = vi.fn();
  const die = { url: '', w: 32, h: 32, frames: 2, density: 1, clip: { race: 'core/human', view: 'front', verb: 'die', anchor: [16, 32], frame_ms: 100 } };
  const world = bare<{ jump(): void; fallDown(from: number[], to: number[]): void }>({
    canControl: () => true, placePlayer() {}, figure: { stop() {} }, auto: null, falling: false, hop: null, hopAsked: false, fellAfterHop: null,
    b: { sprites: { 'test/kit:chars/die_front': die } }, textures: { exists: () => true }, figureIsClipFigure: () => true, showPlayer() {},
    tweens: { addCounter: (t: { onComplete(): void }) => t.onComplete() }, time: { now: 0, delayedCall: (_ms: number, run: () => void) => run() }, wakeInTown: woke,
  });
  Object.assign(world, {
    session: {
      pos: [5, 5], facing: 'down', state: { player: { race: 'core/human' } },
      // the kernel settles the flame before the jump: the fall is told while the jump is still being asked
      act: () => { world.fallDown([5, 5], [20, 20]); return { ok: true, events: [{ e: 'fall' }] }; },
    },
  });
  world.jump();
  await new Promise((r) => setTimeout(r));
  expect(woke).toHaveBeenCalledTimes(1);
});

it.each([
  ['the painted land', 12, 0, 12],
  ['the pixel valley, one wheel step in', undefined, 1, 12],
])('the camera let go by the stone comes back to the view it had: %s', (_where, painted, wheel, before) => {
  vi.stubGlobal('window', { innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1 });
  if (painted) app.painted = { zoom: () => painted } as unknown as NonNullable<typeof app.painted>;
  const cam = { zoom: 20, setZoom(z: number) { cam.zoom = z; }, startFollow() {} };
  const world = bare<WorldScene>({ stoneHeld: true, wheel, scale: { width: 1600, height: 900 }, cameras: { main: cam }, time: { now: 0 }, player: {} });
  world.stoneRelease();
  expect(cam.zoom).toBe(before);
});
