/** The valley's scene where one part waits on another: the scene is built bare, with only what each beat touches. */
import { afterEach, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import { KeptPress } from '../src/kept-press';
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
vi.mock('../src/flight', async (original) => ({ ...await original<typeof import('../src/flight')>(), hopLanding: () => [352, 416] }));

afterEach(() => { vi.unstubAllGlobals(); });

/** A scene with these parts and no others. */
const bare = <T>(parts: Record<string, unknown>) => Object.assign(Object.create(WorldScene.prototype) as object, parts) as T;

it('a jump whose asking already ended in a fall wakes the player in town, and does not leave the body standing', async () => {
  app.ui = { toast: vi.fn() } as unknown as UI;
  const woke = vi.fn();
  const die = { url: '', w: 32, h: 32, frames: 2, density: 1, clip: { race: 'core/human', view: 'front', verb: 'die', anchor: [16, 32], frame_ms: 100 } };
  const world = bare<{ jump(): void; fallDown(from: number[], to: number[]): void }>({
    canControl: () => true, nodeAt: new Map(), body: { moving: false }, placePlayer() {}, figure: { stop() {} }, auto: null, falling: false, hop: null, hopAsked: false, fellAfterHop: null,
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

it('a throw charged with the mouse leaves when the button rises off the canvas, and only the mouse\'s own', () => {
  class Mouse extends Event {}
  vi.stubGlobal('MouseEvent', Mouse);
  const heard: Record<string, (p: unknown) => void> = {};
  const thrown = vi.fn();
  const world = bare<{ build(): unknown; listenOutside?(): void; charge?: unknown }>({
    input: { on: (name: string, fn: (p: unknown) => void) => { heard[name] = fn; } },
    b: { params: { stones: { throw_min_power: 300, throw_charge_ms: 600, throw_hold_ms: 1000 } } }, time: { now: 0 }, throwNow: thrown, kept: new KeptPress(),
  });
  world.listenOutside?.();
  const up = (event: Event) => heard.pointerupoutside?.({ event, leftButtonReleased: () => true });
  up(new Mouse('mouseup'));
  world.charge = { source: 'key', start: 0, aim: [1, 1], kind: 'core/stone' };
  up(new Mouse('mouseup'));
  expect(thrown).not.toHaveBeenCalled();
  world.charge = { source: 'mouse', start: 0, aim: [1, 1], kind: 'core/stone' };
  up(new Event('touchend'));
  expect(thrown).not.toHaveBeenCalled();
  up(new Mouse('mouseup'));
  expect(thrown).toHaveBeenCalledTimes(1);
  // and the scene is built with it, beside the listeners of the canvas
  expect(String(world.build)).toContain('listenOutside()');
});
