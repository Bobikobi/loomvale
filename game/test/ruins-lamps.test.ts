import { join } from 'node:path';
import type Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import map from '../../content/core/map.json';
import kit from '../../content/kit/core/kit.json';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { app } from '../src/app';
import { lampPoint, lampsOf } from '../src/kitart';
import { lampLights } from '../src/light';
import { maskBits } from '../src/normal-maps';
import { PaintedPool, type PoolCaster, type PoolLight } from '../src/painted-pool';
import { coloursOf } from '../src/pool-casters';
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
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

/** The two posts that flank the arch, each with its own picture (a stone fire bowl each since the twins work of 22.12). */
const props = map.map.props.filter((p) => p.id === 'core/arch-bowl-west' || p.id === 'core/arch-bowl-east');
const pieceOf = (sprite: string) => {
  const name = sprite.split(':')[1]! as 'props/lantern_post';
  const art = kit.kit.sprites[name];
  const read = (suffix: string) => readPng(join(CONTENT_DIR, 'kit', 'core', art.file.replace(/\.png$/, `${suffix}.png`)));
  const picture = read('');
  const normal = read('_n');
  const glow = maskBits(read('_e').data, art.w * art.h);
  const maps = {
    normal: normal.data, nw: normal.width, nh: normal.height,
    alpha: Uint8Array.from(glow, (_, i) => picture.data[i * 4 + 3]!), aw: art.w, ah: art.h,
    colours: coloursOf(picture.data, glow.length), glow,
  };
  return { art, maps };
};
const pieces = new Map(props.map((p) => [p.sprite, pieceOf(p.sprite)]));
// The pool and lamp placement read only the camera view's dimensions and edges.
function fixedView(): Phaser.Geom.Rectangle {
  const bounds: Pick<Phaser.Geom.Rectangle, 'x' | 'y' | 'width' | 'height' | 'right' | 'bottom'> = {
    x: 150, y: 160, width: 250, height: 180, right: 400, bottom: 340,
  };
  return bounds as Phaser.Geom.Rectangle;
}
const view = fixedView();
const minute = 1350;

function renderRig() {
  const canvas = new Map<string, Uint32Array>();
  const stamped: string[] = [];
  const image = {
    setOrigin: () => image, setVisible: () => image, setDepth: () => image, setScale: () => image,
    setBlendMode: () => image, setPosition: () => image, setTexture: () => image, setCrop: () => image,
  };
  const target = {
    setOrigin: () => target, setVisible: () => target, saveTexture() {}, resize() {}, render() {},
    fill: () => { stamped.length = 0; }, stamp: (key: string) => stamped.push(key),
  };
  const pool = new PaintedPool({
    renderer: { gl: { MAX: 1, MIN: 0x8007 }, addBlendMode() {}, blendModes: [] },
    add: { image: () => image, renderTexture: () => target },
    cameras: { main: { zoom: 4 } },
    textures: {
      exists: () => false,
      createCanvas: (key: string) => ({
        setFilter() {}, refresh() {},
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: (data: ImageData) => canvas.set(key, new Uint32Array(data.data.buffer).slice()),
        }),
      }),
    },
  } as unknown as Phaser.Scene, 0);
  pool.noPieceShade = pool.noContact = true;
  return { pool, canvas, stamped };
}

afterEach(() => {
  delete app.painted;
  delete (app as Partial<typeof app>).bundle;
});

function lampRun(refreshBeforeFirstFill: boolean) {
  const posts = props.map((p) => {
    const { art } = pieces.get(p.sprite)!;
    const x = (p.x + p.w / 2) * 16;
    const y = (p.y + p.h) * 16;
    const width = art.w / art.density;
    const height = art.h / art.density;
    return {
      id: p.id, x, y, visible: true, active: true, alpha: 1, lighting: false, depth: 0, flipX: false,
      texture: { key: p.sprite }, frame: { name: '0', cutX: 0, cutY: 0, cutWidth: art.w, cutHeight: art.h },
      getBounds: () => ({ x: x - width / 2, y: y - height, right: x + width / 2, bottom: y, width, height }),
      setLighting(on: boolean) { this.lighting = on; },
    };
  });
  app.bundle = { sprites: Object.fromEntries([...pieces].map(([sprite, { art }]) => [sprite, { ...art, emissive: true }])) } as unknown as typeof app.bundle;
  app.painted = { baseMode: true, hold: new Set(), woodsCasters: () => undefined, riseOn: () => 0, spriteHasSeat: () => false } as unknown as typeof app.painted;
  const { pool, canvas, stamped } = renderRig();
  let mapsReady = false;
  const world = Object.assign(Object.create(WorldScene.prototype) as {
    night: number;
    refreshFires(session: object): void;
    poolCasters(lights: readonly PoolLight[]): PoolCaster[];
  }, {
    night: 1, pool, lampPosts: posts, firesLit: new WeakSet(), campArt: new Map(), fires: new Map(), fireSide: [],
    ensureOwnFire() {}, burntPlaces: { refresh() {} }, player: { active: false }, kitCasters: () => posts, townCasters: () => [], hazards: [],
    plateCasters: () => [], coversOf: () => [], normals: { of: (key: string) => mapsReady ? pieces.get(key)?.maps : undefined },
    cameras: { main: { worldView: view } },
  });
  const lamps = posts.flatMap((p) => lampsOf(p.texture.key).map((l) => lampPoint(l, pieces.get(p.texture.key)!.art, p.x, p.y)));
  const lights = lampLights(lamps, minute, view);
  expect(lights.map((l) => [l.x, l.y, l.share])).toEqual([[344, 272, 1], [360, 272, 1]]);
  const refresh = () => world.refreshFires({});
  const draw = () => pool.update(view, lights, { base: [0.2, 0.2, 0.3], clock: 0, night: 1, casters: world.poolCasters(lights) });
  const bodyPixels = () => stamped.slice(lights.length).map((key) => canvas.get(key)!);

  refresh(); // the normal map and emissive mask are still loading
  mapsReady = true;
  if (refreshBeforeFirstFill) refresh();
  draw();
  const first = bodyPixels();
  refresh();
  draw();
  const final = bodyPixels();
  expect(posts.every((p) => p.lighting)).toBe(true);
  expect(pool.lastLights.map((l) => l.kind)).toEqual(['lamp', 'lamp']);
  const toDay = () => {
    const before = { redraw: pool.counters.redraw, kept: pool.counters.casterKept };
    world.night = 0;
    refresh();
    draw();
    return { redrawn: pool.counters.redraw - before.redraw, kept: pool.counters.casterKept - before.kept, lit: posts.map((p) => p.lighting) };
  };
  return { first, final, redraws: pool.counters.redraw, fills: pool.counters.fill, toDay };
}

test('both ruins posts end with the same night lighting when the maps arrive on either side of the fire refresh', () => {
  const readyBeforeFill = lampRun(true);
  const readyAfterRefresh = lampRun(false);
  expect(readyBeforeFill.final).toHaveLength(2);
  expect(readyAfterRefresh.first.map((pixels, i) => pixels.some((pixel, j) => pixel !== readyBeforeFill.final[i]![j]))).toEqual([true, true]);
  expect(readyAfterRefresh.final.map((pixels, i) => pixels.every((pixel, j) => pixel === readyBeforeFill.final[i]![j]))).toEqual([true, true]);
  expect(readyBeforeFill.redraws).toBe(1);
  expect(readyAfterRefresh.redraws).toBe(2);
  expect(readyAfterRefresh.fills).toBe(readyBeforeFill.fills);
});

test('a post that switches back to the day lighting is filled again, not kept as the night made it', () => {
  const run = lampRun(true);
  const day = run.toDay();
  expect(day.lit).toEqual([false, false]);
  expect(day.redrawn).toBe(1);
  expect(day.kept).toBe(0);
});
