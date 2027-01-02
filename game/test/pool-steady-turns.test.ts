/**
 * The painted pieces are lit two a frame (painted-pool.ts STEADY_FILLS), each once while nothing changes. A piece that shows no pixel has nothing to light: it takes no turn, or the
 * pieces behind it in the list wait for ever (24.12: both tall lamps of the town stood pale in the stills of a slow machine).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { PaintedPool } from '../src/painted-pool';
import { sendNext } from '../src/halo-away';
import type { AwayAsk, AwayMade } from '../src/halo-worker';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 40;
const H = 60;

/** A pool on a stand-in engine with `all` pieces that stand still under one lamp, the first `empty` of them with no pixel to show; `draw` draws one frame. */
function rig(empty: number, all = 8) {
  const map: Record<string, unknown> = new Proxy({}, { get: () => () => map });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ shown?: string; raster?: { count: number } } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const normal = new Uint8ClampedArray(W * H * 4).fill(128);
  const casters = Array.from({ length: all }, (_, k) => ({
    key: `piece${k}`,
    maps: { aw: W, ah: H, nw: W, nh: H, alpha: new Uint8Array(W * H).fill(k < empty ? 0 : 255), normal },
    view: { bx: 40 + (k % 8) * 16, by: 50 + k / 8, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: 50 + k / 8 + H / 4 },
    steady: true,
    rest: 'standing',
  }));
  const draw = (): void => pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind: 'lamp', x: 100, y: 80, high: 14 }], { base: [0.3, 0.3, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], casters } as never);
  return { pool, inside, casters, draw };
}

/** Forty frames of `all` pieces that stand still under one lamp, the first `empty` of them with no pixel to show: how the turns went. */
function town(empty: number, all = 8): { fills: number; waitsAtEnd: number; lit: number } {
  const { pool, inside, draw: frame } = rig(empty, all);
  for (let i = 0; i < 39; i++) frame();
  const before = pool.counters.steadyWait;
  frame();
  return { fills: pool.counters.steadyFill, waitsAtEnd: pool.counters.steadyWait - before, lit: inside.casterTex.filter((t) => t?.shown !== undefined && (t.raster?.count ?? 0) > 0).length };
}

describe('the turns of the pieces that stand still', () => {
  it('lights each once and then rests', () => {
    expect(town(0)).toEqual({ fills: 8, waitsAtEnd: 0, lit: 8 });
  });
  it('gives no turn to a piece that shows no pixel', () => {
    expect(town(1)).toEqual({ fills: 7, waitsAtEnd: 0, lit: 7 });
  });
  it('lights the pieces behind two that show no pixel', () => {
    expect(town(2)).toEqual({ fills: 6, waitsAtEnd: 0, lit: 6 });
  });
  it('lights the eight real ones behind 77 that show no pixel', () => {
    expect(town(77, 85)).toEqual({ fills: 8, waitsAtEnd: 0, lit: 8 });
  });
});

describe('a piece of a streamed sheet that shows no pixel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the page read’s bytes with soft alpha, discards a dropped answer, and falls back on failure', async () => {
    type Picture = { width: number; height: number; px: Uint8ClampedArray };
    const reset = (colour: Picture): Map<string, Picture> => new Map([
      ['painted:objects@0,0', colour],
      ['painted:objects-n@0,0', { width: 3, height: 1, px: Uint8ClampedArray.of(0, 0, 0, 0, 11, 22, 33, 255, 44, 55, 66, 255) }],
    ]);
    const colour = { width: 3, height: 1, px: Uint8ClampedArray.of(0, 0, 0, 0, 40, 60, 80, 127, 90, 110, 130, 128) };
    const unit = { ux: 0, uy: 0 };
    const rig = (pictures: Map<string, Picture>) => {
      const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
        scene: { objects: [{ i: 0, kind: 'well', w: 2, h: 1, sx: 0, sy: 0 }] },
        tiles: { units: [unit], pieces: [[0, 1, 0]] },
        bandJobs: new Map(), pieceMapsOf: new Map(), rowsOf: new Map([[0, null]]), pieceAlpha: new Map(),
        unitImgs: new Map(), windDone: new Set(), sprites: [], piecesVersion: 0,
        world: { textures: {
          exists: (k: string) => pictures.has(k),
          get: (k: string) => ({ getSourceImage: () => pictures.get(k) }),
          remove: (k: string) => pictures.delete(k),
        } },
      }) as unknown as PaintedMount;
      return {
        ask: () => mount.pieceMaps(0, { left: 2 }),
        drop: () => Reflect.apply(Reflect.get(mount, 'dropUnit'), mount, ['painted:objects@0,0', { name: 'objects' }, unit, true]),
      };
    };

    const cut = (img: Picture, x: number, y: number, w: number, h: number): Picture => {
      const px = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row++) {
        const start = ((y + row) * img.width + x) * 4;
        px.set(img.px.subarray(start, start + w * 4), row * w * 4);
      }
      return { width: w, height: h, px };
    };
    const read = vi.fn();
    class Canvas {
      constructor(public width = 0, public height = 0) {}
      getContext() {
        let drawn: Picture;
        return {
          drawImage: (img: Picture, x = 0, y = 0, w = img.width, h = img.height) => { drawn = cut(img, x, y, w, h); },
          getImageData: () => { read(); return { data: drawn.px }; },
        };
      }
    }
    vi.stubGlobal('document', { createElement: () => new Canvas() });
    vi.stubGlobal('Worker', undefined);
    const here = rig(reset(colour)).ask();
    expect(here?.alpha).toEqual(Uint8Array.of(127, 128));
    expect(read).toHaveBeenCalledTimes(2);
    read.mockClear();

    const posted = vi.fn<(ask: AwayAsk, transfer: Transferable[]) => void>();
    let maker: { onmessage?: (e: { data: AwayMade }) => void; onerror?: () => void } = {};
    const scope = {
      onmessage: (_e: { data: AwayAsk }) => {},
      postMessage: (data: AwayMade, options: StructuredSerializeOptions) => maker.onmessage!({ data: structuredClone(data, options) }),
    };
    vi.stubGlobal('self', scope);
    await import('../src/halo-worker');
    vi.stubGlobal('OffscreenCanvas', Canvas);
    const bitmap = vi.fn(async (img: Picture, x: number, y: number, w: number, h: number) => ({ ...cut(img, x, y, w, h), close: vi.fn() }));
    vi.stubGlobal('createImageBitmap', bitmap);
    vi.stubGlobal('Worker', class {
      constructor() { maker = this as typeof maker; }
      postMessage = posted;
      terminate() {}
    });

    const pictures = reset(colour);
    const dropped = rig(pictures);
    expect(dropped.ask()).toBeUndefined();
    expect(dropped.ask()).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
    expect(sendNext()).toBe(true);
    await vi.waitFor(() => expect(posted).toHaveBeenCalledTimes(1));
    expect(bitmap).toHaveBeenNthCalledWith(1, colour, 1, 0, 2, 1);
    expect(posted.mock.calls[0]![1]).toHaveLength(2);
    dropped.drop();
    const empty = { ...colour, px: new Uint8ClampedArray(12) };
    pictures.set('painted:objects@0,0', empty);
    scope.onmessage({ data: posted.mock.calls[0]![0] });
    expect(dropped.ask()).toBeUndefined();
    expect(sendNext()).toBe(true);
    await vi.waitFor(() => expect(posted).toHaveBeenCalledTimes(2));
    scope.onmessage({ data: posted.mock.calls[1]![0] });
    expect(dropped.ask()).toBeUndefined();
    expect(sendNext()).toBe(false);

    const away = rig(reset(colour));
    expect(away.ask()).toBeUndefined();
    expect(sendNext()).toBe(true);
    await vi.waitFor(() => expect(posted).toHaveBeenCalledTimes(3));
    const received = vi.spyOn(scope, 'postMessage');
    scope.onmessage({ data: posted.mock.calls[2]![0] });
    expect(received.mock.calls[0]![1].transfer).toHaveLength(5);
    expect(received.mock.calls[0]![0].piece?.colour.byteLength).toBe(0);
    expect(away.ask()).toEqual(here);

    const failed = rig(reset(colour));
    expect(failed.ask()).toBeUndefined();
    expect(sendNext()).toBe(true);
    await vi.waitFor(() => expect(posted).toHaveBeenCalledTimes(4));
    read.mockClear();
    maker.onerror!();
    expect(failed.ask()).toEqual(here);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('is no body, is read once, and is asked again of a sheet made anew', () => {
    let opaque = 0;
    let reads = 0;
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          drawImage: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            reads++;
            return { data: new Uint8ClampedArray(w * h * 4).fill(opaque) };
          },
        }),
      }),
    });
    const unit = { ux: 0, uy: 0 };
    const there = new Set(['painted:objects@0,0', 'painted:objects-n@0,0']);
    const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
      scene: { objects: [{ i: 0, kind: 'well', w: 4, h: 4, sx: 0, sy: 0 }] },
      tiles: { units: [unit], pieces: [[0, 0, 0]] },
      bandJobs: new Map(), pieceMapsOf: new Map(), rowsOf: new Map([[0, null]]), pieceAlpha: new Map(), unitImgs: new Map(), windDone: new Set(), sprites: [], piecesVersion: 0,
      world: { textures: { exists: (k: string) => there.has(k), get: () => ({ getSourceImage: () => ({}) }), remove: (k: string) => there.delete(k) } },
    }) as unknown as { pieceMaps(i: number, budget: { left: number }): unknown; dropUnit(key: string, layer: { name: string }, unit: object, was: boolean): void };
    const ask = (): unknown => mount.pieceMaps(0, { left: 2 });
    // the colour and the relief, read once: the frames after it cost nothing while the sheet stays
    for (let frame = 0; frame < 100; frame++) expect(ask()).toBeUndefined();
    expect(reads).toBe(2);
    mount.dropUnit('painted:objects@0,0', { name: 'objects' }, unit, true);
    there.add('painted:objects@0,0');
    opaque = 255;
    expect(ask()).toBeDefined();
  });
});

/** `all` pieces lit once, then `frames` drawings while a body stands before them and shows another frame every `hold` drawings, its edge moving over them: how often a piece was drawn without its light. */
function behindHer(all: number, hold: number, edges = 2, rest = 'standing', frames = 84): { unlit: number; dark: number; longestStale: number; looks: number } {
  const { pool, inside, casters, draw } = rig(0, all);
  for (const c of casters) c.rest = rest;
  const covered = casters as (typeof casters[number] & { covers?: unknown[] })[];
  for (let i = 0; i < 40; i++) draw();
  let laid = 0;
  (pool as unknown as { contactFor: () => undefined }).contactFor = () => void laid++;
  const dark = pool.counters.steadyDark;
  let unlit = 0;
  let longestStale = 0;
  let looks = 0;
  const stale = new Map<unknown, number>();
  for (let i = 0; i < frames; i++) {
    const f = Math.floor(i / hold);
    // her frame's own edge: `edges` places it takes in turn, an art px apart
    const cover = { key: `her#${f}`, view: { bx: 30, by: 40, bw: 160, bh: 12 + (f % edges) / 4, cutX: 0, cutY: 0, cutW: 8, cutH: 8, flipX: false }, alpha: new Uint8Array(64).fill(255), aw: 8, ah: 8 };
    for (const c of covered) c.covers = [cover];
    laid = 0;
    const looked = pool.counters.coverLook;
    const drew = pool.counters.redraw;
    draw();
    looks = Math.max(looks, pool.counters.coverLook - looked);
    if (pool.counters.redraw > drew || laid > 0) unlit += all - laid;
    for (const t of inside.casterTex) {
      const n = t?.shown?.includes(`her#${f}`) ? 0 : (stale.get(t) ?? 0) + 1;
      stale.set(t, n);
      longestStale = Math.max(longestStale, n);
    }
  }
  return { unlit, dark: pool.counters.steadyDark - dark, longestStale, looks };
}

describe('the pieces behind a body that moves on its spot', () => {
  it('keep their light on a fast machine, where her frame holds for seven drawings', () => {
    expect(behindHer(6, 7)).toMatchObject({ unlit: 0, dark: 0 });
  });
  it('keep their light on a slow machine, where every drawing shows another frame of her, and each still gets its turn', () => {
    const r = behindHer(6, 1);
    expect(r).toMatchObject({ unlit: 0, dark: 0 });
    // six pieces, two a drawing
    expect(r.longestStale).toBeLessThanOrEqual(4);
  });
  it('each get their turn when every drawing changes all of them, the last of the list too', () => {
    const r = behindHer(17, 1, 23);
    expect(r).toMatchObject({ unlit: 0, dark: 0 });
    // seventeen pieces, two a drawing: nine drawings round
    expect(r.longestStale).toBeLessThanOrEqual(9);
  });
  it('take their mask back at most four a drawing when they throw no shade', () => {
    const r = behindHer(17, 1, 23, 'lying');
    expect(r).toMatchObject({ unlit: 0, dark: 0 });
    expect(r.looks).toBeGreaterThan(0);
    expect(r.looks).toBeLessThanOrEqual(4);
    expect(r.longestStale).toBeLessThanOrEqual(9);
  });
});

it('builds caster keys in a single map at night, including their seat state', () => {
  const { casters, draw, pool } = rig(0, 1);
  draw();
  draw();
  const state = pool as unknown as { drawn: string };
  const before = state.drawn;
  // a frame in which nothing changed asks each piece for its key and stops there
  const map = vi.spyOn(casters, 'map');
  draw();
  expect(map).toHaveBeenCalledTimes(1);
  expect(state.drawn).toBe(before);
  Object.assign(casters[0]!, { seated: true });
  draw();
  expect(state.drawn).not.toBe(before);
});
