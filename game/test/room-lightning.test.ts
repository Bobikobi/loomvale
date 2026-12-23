/** Lightning never reaches a room that is closed. */
import { expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { RoomScene } from '../src/scenes/room';
import type { UI } from '../src/ui/ui';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  const known = { default: stub, Scene: class {}, GameObjects: { Sprite: class {} }, BlendModes: { ADD: 1 }, Loader: { Events: { COMPLETE: 'complete' } } };
  return new Proxy(known as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), kitSprite: () => ({ setOrigin() { /* the figure */ } }) }));

test('lightning seen in a room does not stop the game at the next door: a closed room takes no flash until it is built again', () => {
  let close = (): void => undefined;
  // a destroyed shape has lost its geometry, and a size given to it throws (Phaser's Shape.preDestroy)
  const made: { gone: boolean }[] = [];
  const rectangle = () => {
    const r = { gone: false, setOrigin: () => r, setScrollFactor: () => r, setDepth: () => r, setAlpha: () => r, setVisible: () => r, setSize: () => { if (r.gone) throw new TypeError('geom is null'); return r; } };
    made.push(r);
    return r;
  };
  app.ui = { setPrompt() { /* not looked at */ } } as unknown as UI;
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    b: { npcs: { keeper: { shop: 'shop' } }, shops: { shop: { interior: 'bare' } } }, npcId: 'keeper', world: { playerFrame: () => ({ key: 'walk', flip: false }) }, came: 'door',
    grid: { cols: 7, rows: 9, cell: 16, door: 3 }, body: { place() { /* stands */ } }, rings: { reset() { /* none */ } }, cameras: { main: { setBackgroundColor() { /* ink */ }, fadeIn() { /* lit */ } } },
    scale: { width: 100, height: 50, on() { /* resize */ }, off() { /* resize */ } }, events: { once: (_name: string, run: () => void) => void (close = run) }, add: { rectangle },
    textures: { exists: () => false }, shell() { /* walls */ }, drawBody() { /* figure */ }, faceFrame() { /* figure */ }, fit() { /* view */ },
  }) as unknown as { create(): void; setFlash(lift: number): void; ready: boolean };
  room.create();
  expect(room.ready).toBe(true);
  room.setFlash(0.6);
  expect(made).toHaveLength(1);
  // the player walks out: the scene closes, and everything drawn in it is destroyed
  close();
  made[0]!.gone = true;
  // the next door: the valley names the room again and lights it in the same frame, a step before it is built
  expect(() => { room.setFlash(0); room.setFlash(0.6); }).not.toThrow();
  expect(made).toHaveLength(1);
});
