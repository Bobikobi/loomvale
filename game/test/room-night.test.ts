/** The figure in a room stands and walks by its sheet's own rule, a night in the cellar's bed is dark before the day's summary opens, and lightning never reaches a room that is closed. */
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { RoomScene } from '../src/scenes/room';
import { UI } from '../src/ui/ui';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  const known = { default: stub, Scene: class {}, GameObjects: { Sprite: class {} }, BlendModes: { ADD: 1 }, Loader: { Events: { COMPLETE: 'complete' } } };
  return new Proxy(known as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
const shown: (number | undefined)[] = [];
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), retex: (_s: unknown, _k: string, frame?: number) => void shown.push(frame), kitSprite: () => ({ x: 0, y: 0, setOrigin() { return this; } }) }));
const opened = vi.fn(() => new Promise<void>(() => undefined));
vi.mock('../src/ui/panels', async (real) => ({ ...(await real<object>()), openDaySummary: () => opened() }));
vi.mock('@game/kernel', async (real) => ({ ...(await real<object>()), isSafe: () => true, walkStepMs: () => 364 }));

afterEach(() => { delete app.session; delete app.world; shown.length = 0; opened.mockClear(); });

/** The room's figure on a sheet of `frames` pictures; `stride`: each pose is walked for 8 art px and the last frame stands. */
function figure(frames: number, stride: boolean) {
  const info = { url: '', w: 16, h: 16, frames, density: 4, ...(stride ? { stride: { travel_mpx: 8000, anchor: [8, 16] } } : {}) } as SpriteInfo;
  const body = { walked: 0, moving: false, frame() { /* the test moves it */ } };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    b: { sprites: { walk: info } } as unknown as Bundle, world: { playerFrame: () => ({ key: 'walk', flip: false }) }, textures: { exists: () => false },
    player: { setFlipX() {}, setOrigin() {} }, body, facing: 'up', look: 'up', drawBody() {}, canControl: () => false, atDoor: () => false,
  }) as unknown as { faceFrame(): void; walk(s: unknown, delta: number): void };
  const at = (walked: number) => { body.walked = walked; body.moving = true; room.walk({ state: {} }, 16); return shown.at(-1); };
  return { room, at };
}

describe('the figure in a room', () => {
  test('stands in the standing pose: the last of a stride sheet, the middle of an older one', () => {
    figure(9, true).room.faceFrame();
    figure(3, false).room.faceFrame();
    expect(shown).toEqual([8, 1]);
  });

  test('walks every pose of a stride sheet by the ground covered, and never the standing one', () => {
    const { at } = figure(9, true);
    expect([0, 8, 16, 24, 32, 40, 48, 56, 64].map(at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });
});

test("the day's summary waits while the night in the bed passes, and opens once the room is lit", () => {
  const ui = Object.assign(Object.create(UI.prototype) as object, { morning: { day: { n: 1 }, dawn: { e: 'dawn' } }, morningOpen: false, layers: [], titleOpen: false }) as unknown as { tellMorning(): void };
  const room = { sleeping: true };
  Object.assign(app, { session: { started: true, state: { player: { at: [0, 0] } } }, world: { room } });
  ui.tellMorning();
  expect(opened).not.toHaveBeenCalled();
  room.sleeping = false;
  ui.tellMorning();
  expect(opened).toHaveBeenCalledTimes(1);
});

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

test("everyone in a room is held under white by its fire at night, and drawn in full by day", () => {
  const person = (x: number, y: number) => { const p = { x, y, tintTopLeft: 0xffffff, sets: 0, setTint: (t: number) => { p.tintTopLeft = t; p.sets++; } }; return p; };
  const near = person(104, 64);
  const keeper = person(100, 60);
  const world = { darkness: 1 };
  const room = Object.assign(Object.create(RoomScene.prototype) as object, {
    world, player: near, host: keeper, zoom: 1, glowMost: 0.55, house: {}, b: { sprites: {} },
    burns: { lights: [{ x: 115, y: 52, heart: 14, reach: 104 }], glows: [{ x: 115, y: 52, r: 36, add: [0.4, 0.34, 0.14] }], adds: false, held: [{ x: NaN, y: NaN, dark: NaN }, { x: NaN, y: NaN, dark: NaN }] },
  }) as unknown as { holdSkin(): void };
  Object.defineProperty(room, 'tall', { value: 24 });
  room.holdSkin();
  for (const p of [near, keeper]) expect(p.tintTopLeft & 0xff).toBeLessThan(0xf5);
  // one that stands is not written again
  room.holdSkin();
  expect([near.sets, keeper.sets]).toEqual([1, 1]);
  // and one that walks away is lit again
  const by = near.tintTopLeft;
  near.x = 40;
  room.holdSkin();
  expect(near.tintTopLeft).toBeGreaterThan(by);
  expect(keeper.sets).toBe(1);
  world.darkness = 0;
  room.holdSkin();
  expect([near.tintTopLeft, keeper.tintTopLeft]).toEqual([0xffffff, 0xffffff]);
});
