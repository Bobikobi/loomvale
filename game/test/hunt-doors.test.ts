/**
 * Twenty passes through the shop's door, on stand-ins for the engine's parts that keep count: what a pass leaves behind (listeners on
 * the page, the scale, the camera and the loader, textures, timers, objects) must not grow with the passes.
 */
import { readFileSync } from 'node:fs';
import type { Bundle, SpriteInfo } from '@game/kernel';
import { EventEmitter } from 'node:events';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { uiOriginals } from '../src/cast-scale-ui';
import { DayAir } from '../src/day-air';
import { FOOD_PROPS } from '../src/room-native';
import { RoomScene } from '../src/scenes/room';
import { WorldScene } from '../src/scenes/world';
import { openGame, openPage, page } from './helpers/hunt-page';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  class Mesh2D {
    vertices: number[] = [];
    setDepth(): this { return this; }
    setBlendMode(): this { return this; }
    setVisible(): this { return this; }
    setAlpha(): this { return this; }
    setTint(): this { return this; }
  }
  const known = {
    default: stub, Scene: class {}, GameObjects: { Sprite: class {}, Mesh2D }, BlendModes: { ADD: 1 },
    Loader: { Events: { COMPLETE: 'complete' } },
  };
  return new Proxy(known as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), standingRows: () => ({ top: 0, bottom: 15, h: 16 }) }));
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, spriteFit: () => 1, castFactor: new Map() }));
vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });
beforeEach(() => { vi.useFakeTimers(); openPage(); });
afterEach(() => { delete app.session; delete app.world; uiOriginals.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const listeners = (e: EventEmitter) => e.eventNames().reduce((n, name) => n + e.listenerCount(name), 0);

/** The shop's own painting, as the door loads it (house-room.ts). */
const SHEET = JSON.parse(readFileSync(new URL('../painted/rooms/pell-shop.json', import.meta.url), 'utf8')) as object;

/** Node's emitter with the engine's `off(name, fn, context)`. */
class Emitter extends EventEmitter {
  private bound = new Map<unknown, (...a: unknown[]) => void>();
  override on(name: string, fn: (...a: unknown[]) => void, context?: unknown): this {
    if (context === undefined) return super.on(name, fn);
    const held = fn.bind(context);
    this.bound.set(fn, held);
    return super.on(name, held);
  }
  override off(name: string, fn: (...a: unknown[]) => void): this { return super.off(name, this.bound.get(fn) ?? fn); }
}

/** A drawn thing: every call answers itself, and its texture's name is kept. */
function thing(key = ''): unknown {
  const data: Record<string, unknown> = {};
  const it: unknown = new Proxy({ texture: { key }, scaleX: 1, scaleY: 1, displayHeight: 16, setData: (k: string, v: unknown) => { data[k] = v; return it; }, getData: (k: string) => data[k] } as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : k === 'then' || k === 'scene' ? undefined : () => it),
  });
  return it;
}

/** The parts of a scene the door touches; the textures are the game's, shared by its scenes. */
function parts(textures: Set<string>, scale: Emitter) {
  const cam = Object.assign(new Emitter(), {
    zoom: 12, setZoom() {}, setVisible() {}, centerOn() {}, setRoundPixels() {}, setBackgroundColor() {}, fadeIn() {}, resetFX() {},
    fadeOut(ms: number) { setTimeout(() => cam.emit('camerafadeoutcomplete'), ms); },
  });
  const queued: string[] = [];
  const load = Object.assign(new Emitter(), {
    image: (key: string) => void queued.push(key), json: () => undefined, spritesheet: (key: string) => void queued.push(key), isLoading: () => false,
    start: () => void setTimeout(() => { for (const key of queued.splice(0)) textures.add(key); load.emit('complete'); }, 50),
  });
  let made = 0;
  // a picture the game makes itself (the stove's light) joins the shared textures, so one made again on every pass would show
  const createCanvas = (key: string, w: number, h: number) => {
    if (textures.has(key)) throw new Error(`the texture ${key} is made twice`);
    textures.add(key);
    return { getContext: () => ({ createImageData: () => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }), refresh() {}, setFilter() {}, add() {} };
  };
  const add = new Proxy({}, { get: () => (_x: number, _y: number, key?: string) => { made++; return thing(typeof key === 'string' ? key : ''); } });
  return { cam, load, made: () => made, on: { cameras: { main: cam }, load, add, events: new Emitter(), scale, textures: { exists: (key: string) => textures.has(key), get: () => ({ has: () => true }), createCanvas }, renderer: {}, cache: { json: { exists: () => true, get: () => SHEET } }, tweens: { add() {} }, time: { now: 0 }, children: { list: [] } } };
}

it('leave no listener and no texture more than the first pass did', async () => {
  const { session } = openGame(bundle);
  const keeper = Object.keys(bundle.npcs).find((id) => bundle.npcs[id]!.shop && !bundle.npcs[id]!.home)!;
  for (const name of FOOD_PROPS) uiOriginals.set(`core/base-kit:props/${name}`, { url: '', w: 16, h: 16, frames: 1, density: 1 } as SpriteInfo);
  const textures = new Set<string>();
  const scale = Object.assign(new Emitter(), { width: 1600, height: 900 });
  const valley = parts(textures, scale);
  const shop = parts(textures, scale);
  const room = Object.assign(new RoomScene(), shop.on);
  let open = false;
  const stop = () => { open = false; shop.on.events.emit('shutdown'); };
  Object.assign(room, { scene: { key: 'room', stop }, sys: { settings: { visible: true } } });
  const world = Object.assign(Object.create(WorldScene.prototype) as object, valley.on, {
    b: bundle, session, air: new DayAir(bundle), entering: false, rings: { hide() {} }, labels: { style: {} }, placePlayer() {}, faceFrame() {},
    playerFrame: () => ({ key: 'core/base-kit:chars/none', flip: false }),
    scene: { get: () => room, stop, launch: (_key: string, data: Parameters<RoomScene['init']>[0]) => { open = true; room.init(data); room.create(); } },
  }) as unknown as { enter(npc: string): void };
  Object.defineProperty(world, 'darkness', { value: 0 });

  const pageListeners = vi.spyOn(page.win, 'addEventListener');
  const docListeners = vi.spyOn(page.doc, 'addEventListener');
  const pass = async () => {
    world.enter(keeper);
    await vi.advanceTimersByTimeAsync(300);
    expect(open).toBe(true);
    room.update(0, 16);
    room.leave();
    await vi.advanceTimersByTimeAsync(300);
    expect(open).toBe(false);
  };
  const held = () => ({
    textures: textures.size, scale: listeners(scale), timers: vi.getTimerCount(),
    valley: [valley.cam, valley.load, valley.on.events].map(listeners), shop: [shop.cam, shop.load, shop.on.events].map(listeners),
    page: pageListeners.mock.calls.length + docListeners.mock.calls.length,
  });

  await vi.advanceTimersByTimeAsync(10_000); // what the start of a game sets off is over
  await pass();
  const first = held();
  const drawn = shop.made();
  expect(first.textures).toBeGreaterThan(0);
  expect(drawn).toBeGreaterThan(20);
  for (let i = 1; i < 20; i++) await pass();
  expect(held()).toEqual(first);
  expect(first).toMatchObject({ scale: 0, valley: [0, 0, 0], shop: [0, 0, 0] });
  expect(shop.made()).toBe(drawn * 20);
});
