/**
 * Whoever idles from a sheet in the valley (the town's people, townsfolk.ts) shows another frame eight times a second. The layer of the standing shadows is one canvas over the whole view, painted again
 * when a caster in it changes: so a person there casts from their sheet's first frame, and an idle frame lays no new paint. The scene's own methods list the casters and play the sheets, and the real
 * cast layer decides when to paint (its `version`); only the display objects and the painting itself are stand-ins.
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { app } from '../src/app';
import { CastLayer } from '../src/cast-layer';
import { RICH } from '../src/config';
import { WorldScene } from '../src/scenes/world';
import { FRAME_MS, newMind, type PersonSpec } from '../src/townsfolk';

const shapes = vi.hoisted(() => {
  class Image {}
  class Rectangle {
    constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
    get right() { return this.x + this.width; }
    get bottom() { return this.y + this.height; }
    setTo(x: number, y: number, width: number, height: number) { return Object.assign(this, { x, y, width, height }); }
  }
  return { Image, Rectangle, Sprite: class extends Image {}, RenderTexture: class extends Image {} };
});
vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : k in shapes ? shapes[k as keyof typeof shapes] : stub), apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true });
});

const FRAMES = 10;
const NOON = 720;
const chain = (): unknown => {
  const c: unknown = new Proxy(() => c, { get: (_t, k) => (k === 'then' ? undefined : c), apply: () => c });
  return c;
};

/** A sheet of `FRAMES` frames, each with a silhouette of its own. */
const sheets = new Map<string, unknown>();
function sheet(key: string): { get(n: string | number): unknown } {
  if (!sheets.has(key)) {
    const frames = Array.from({ length: FRAMES }, (_, i) => ({ name: String(i), cutWidth: 40, cutHeight: 64, cutX: 0, cutY: 0, realWidth: 40, realHeight: 64, source: { image: {} } }));
    sheets.set(key, { key, has: (n: string) => Number(n) < FRAMES, get: (n: string | number) => frames[Number(n)] });
  }
  return sheets.get(key) as { get(n: string | number): unknown };
}

function person(key: string, x: number, y: number) {
  return Object.assign(new shapes.Sprite(), {
    texture: sheet(key), frame: sheet(key).get(0), x, y, depth: y, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, flipX: false, visible: true, alpha: 1,
    setTexture(k: string, f = 0) { this.texture = sheet(k); this.frame = sheet(k).get(f); return this; },
    setFrame(f: number) { this.frame = (this.texture as ReturnType<typeof sheet>).get(f); return this; },
    setFlipX(v: boolean) { this.flipX = v; return this; },
    setOrigin() { return this; }, setScale() { return this; }, setPosition() { return this; }, setDepth() { return this; }, setVisible(v: boolean) { this.visible = v; return this; },
    getData: () => undefined, setData() { return this; },
  });
}

interface World { cast: CastLayer; buildCasters(): void; livePeople(time: number): void; placeHome(h: unknown, inside: boolean): void; castAs(img: unknown, mode: 'moving' | 'rest'): void }

/** The square with two people in it: Maru, and one nobody has drawn yet. */
function square(): { w: World; home: Record<string, unknown>; shown: () => string } {
  const view = { x: 0, y: 0, width: 480, height: 270 };
  const specs: PersonSpec[] = [{ person: 'maru', actions: [] }, { person: 'someone new' as PersonSpec['person'], actions: [] }];
  const alive = specs.map((spec, i) => {
    const img = person(`p:chars/${spec.person}_idle_front`, 100 + i * 60, 128);
    // the first action of their own is not due in this test: they idle
    return { img, cut: undefined, spec, mind: { ...newMind(`p/${i}`, 0), nextAlone: Infinity }, prefix: 'p:', x: img.x, y: img.y, shown: { ref: img.texture as unknown as string, frame: 0, flip: false } };
  });
  const people = alive.map((a) => a.img);
  const home = { id: 'p/0', img: people[0], alive: alive[0], tile: '1,1', x: 100, y: 128, left: undefined, inside: false, walk: undefined, stopped: undefined };
  const w = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: { params: {}, resources: {}, instances: {}, sprites: Object.fromEntries(['maru', 'someone new'].flatMap((p) => ['front', 'left', 'back'].map((v) => [`p:chars/${p}_idle_${v}`, { frames: FRAMES }]))) },
    has: () => true,
    children: { list: people }, people, alive, homes: [], hazards: [], cycles: [], blinks: [], noCast: new Set(), signBoards: { restAt: new Map() }, wolfCast: new Map(), fireSide: [],
    npcAt: new Map(), spokenAt: new Map(), player: { x: 4000, y: 4000, visible: false, alpha: 1 }, cameras: { main: { worldView: view } }, textures: chain(), add: chain(), digs: new Map(),
  }) as unknown as World;
  return { w, home, shown: () => alive.map((a) => (a.img.frame as { name: string }).name).join() };
}

beforeEach(() => {
  sheets.clear();
  RICH.motion = true;
  // a painted land: its people wear no body light, and its casts are cut at 4 px a unit
  app.painted = { castDensity: () => 4, hold: new Set(), spriteHasSeat: () => false } as unknown as typeof app.painted;
  vi.stubGlobal('window', { location: { search: '' } });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  app.ui = { boxed: false } as unknown as typeof app.ui;
  vi.spyOn(CastLayer.prototype as unknown as { paint(): void }, 'paint').mockImplementation(function (this: CastLayer) { this.version++; });
  vi.spyOn(CastLayer.prototype as unknown as { solidOf(s: unknown, f: { name: string }): Uint8Array }, 'solidOf').mockImplementation((_s, f) =>
    Uint8Array.from({ length: 40 * 64 }, (_, i) => (Math.abs((i % 40) - 20) < 4 + Number(f.name) ? 1 : 0)));
});

afterEach(() => {
  app.painted = undefined as unknown as typeof app.painted;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Two seconds of idling at 60 frames a second: how often the layer was painted, and how many pictures of the people were seen. */
function idle(w: World, shown: () => string, from = 0): { paints: number; pictures: number } {
  const seen = new Set<string>();
  const before = w.cast.version;
  for (let t = from; t < from + 2000; t += 1000 / 60) {
    w.livePeople(t);
    w.cast.update(NOON);
    seen.add(shown());
  }
  return { paints: w.cast.version - before, pictures: seen.size };
}

test('an idle frame of anyone who plays a sheet lays no new paint of the shadows', () => {
  const { w, shown } = square();
  w.buildCasters();
  w.livePeople(0);
  w.cast.update(NOON);
  const first = w.cast.version;
  expect(first).toBeGreaterThan(0); // their shadows are in the layer
  const { paints, pictures } = idle(w, shown);
  expect(pictures).toBe(Math.min(FRAMES, Math.ceil(2000 / FRAME_MS))); // and they did play
  expect(paints).toBe(0);
});

test('nor once they have walked home and back to their place', () => {
  const { w, home, shown } = square();
  w.buildCasters();
  const { img } = home;
  const mode = () => (w.cast as unknown as { casters: { image: unknown; mode: string }[] }).casters.find((c) => c.image === img)!.mode;
  // the walk itself is tendHomes's: it casts them through their own image on the way
  w.castAs(img, 'moving');
  expect(mode()).toBe('moving');
  w.placeHome(home, true);
  w.cast.update(NOON);
  w.placeHome(home, false);
  expect(mode()).toBe('rest');
  w.livePeople(0);
  w.cast.update(NOON);
  expect(idle(w, shown)).toEqual({ paints: 0, pictures: FRAMES });
});
