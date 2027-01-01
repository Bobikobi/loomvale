/**
 * By night no bright line runs across the crowns: the wood's trees are cut from the painting along straight lines where two of them meet, and a plant takes the pool's light up to its last texel, along a cut too.
 * What is built or lies there keeps the ground's light on its rim (pool-casters.ts rimOf: the lamps' pale fringe).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { PaintedPool } from '../src/painted-pool';
import { leanCopy } from '../src/painted-wind';
import { WorldScene } from '../src/scenes/world';
import { SignBoards } from '../src/sign-boards';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

interface Tree { piece: number; x: number; y: number; w: number; h: number; foot: number; rows: number[][] }
const { trees: TREES } = JSON.parse(readFileSync(new URL('./fixtures/grove-cut-trees.json', import.meta.url), 'utf8')) as { trees: Tree[] };
const [OX, OY] = [1400, 700];

/** Whether the land's pixel (x, y) is solid in tree `t`. */
function solid(t: Tree, x: number, y: number): boolean {
  const row = t.rows[y - t.y];
  if (!row) return false;
  for (let k = 0; k < row.length; k += 2) if (x - t.x >= row[k]! && x - t.x < row[k + 1]!) return true;
  return false;
}

/** The grove's two trees (the real cut between them), lit by one lamp: each one's texels as the pool filled them, 0 where the ground's light shows. */
function fill(built: boolean, covers: Record<number, unknown[]> = {}): { x: number; y: number; mask: Uint8Array; out: Uint32Array; w: number; h: number; stride: number }[] {
  const map: Record<string, unknown> = new Proxy({}, { get: () => () => map });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      has: () => true,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ u32: Uint32Array; w: number; raster?: { mask: Uint8Array; x: number; y: number; w: number; h: number } } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const casters = TREES.map((t) => ({
    key: `painted#${t.piece}`,
    maps: { aw: t.w, ah: t.h, nw: t.w, nh: t.h, full: true, alpha: Uint8Array.from({ length: t.w * t.h }, (_, i) => (solid(t, t.x + (i % t.w), t.y + Math.floor(i / t.w)) ? 255 : 0)), normal: new Uint8ClampedArray(t.w * t.h * 4).fill(128) },
    view: { bx: (t.x - OX) / 4, by: (t.y - OY) / 4, bw: t.w / 4, bh: t.h / 4, cutX: 0, cutY: 0, cutW: t.w, cutH: t.h, flipX: false, footY: (t.foot + 1 - OY) / 4 },
    steady: true,
    rest: 'standing',
    ...(built ? { built: true } : {}),
    ...(covers[t.piece] ? { covers: covers[t.piece] } : {}),
  }));
  const world = { base: [0.3, 0.3, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], casters };
  for (let i = 0; i < 6; i++) pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind: 'lamp', x: 72, y: 72, high: 14 }], world as never);
  return inside.casterTex.filter((t) => t?.raster).map((t) => ({ x: t!.raster!.x, y: t!.raster!.y, mask: t!.raster!.mask, out: t!.u32, w: t!.raster!.w, h: t!.raster!.h, stride: t!.w }));
}

/** the frame's margin for its leans, art px each side */
const LEAN = 2;

/** What the game lists before the back tree while the front one stands on the wind sheet's frame `lean`: the scene's own coversOf and steadyCovers over the two trees' sprites. */
function coversAt(lean: number, groundCover = false): { key: string }[] {
  const [back, front] = [TREES.find((t) => t.piece === 366)!, TREES.find((t) => t.piece === 380)!];
  const [w, h] = [front.w + 2 * LEAN, front.h];
  const rest = Uint8ClampedArray.from({ length: front.w * h * 4 }, (_, i) => (solid(front, front.x + (Math.floor(i / 4) % front.w), front.y + Math.floor(i / 4 / front.w)) ? 255 : 0));
  const key = 'painted:wind@1,1';
  const texture: { key: string; has: (n: string) => boolean; get: (n: string) => unknown } = { key, has: (n) => frames.has(n), get: (n) => frames.get(n) };
  const frames = new Map([-1, 0, 1].map((k) => {
    const sheet = new Uint8ClampedArray(w * h * 4);
    leanCopy(rest, rest, front.w, 0, 0, front.w, h, LEAN, k, sheet, new Uint8ClampedArray(w * h * 4), w, 0, 0);
    return [`380:${k}`, { name: `380:${k}`, texture, seen: { alpha: Uint8Array.from({ length: w * h }, (_, i) => sheet[i * 4 + 3]!), w, h } }];
  }));
  const sprite = (t: Tree, depth: number, extra: object): object => ({ x: (t.x - OX) / 4, y: (t.y - OY) / 4, originX: 0, originY: 0, displayWidth: t.w / 4, displayHeight: t.h / 4, depth, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, flipX: false, texture: { key: 'painted:objects@1,1' }, data: undefined, ...extra });
  const body = sprite(back, 2, {});
  const crown = sprite(front, 6, { x: (front.x - LEAN - OX) / 4, displayWidth: w / 4, texture, frame: frames.get(`380:${lean}`) });
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    children: { list: [body, crown] }, signBoards: new SignBoards(), coverNear: new Map(), coverMade: new WeakMap(), steadyOf: new WeakMap(), nearRecs: new WeakMap(), gatherNo: 0, inGather: false, oldCovers: false,
    coverCounts: {}, frameAlpha: { of: (f: { seen: unknown }) => f.seen }, time: { now: 0 }, textures: { get: () => texture },
  }) as unknown as { coversOf(p: object, pb: object): { key: string }[]; steadyCovers(c: { key: string }[]): { key: string }[] };
  const [x, y] = [(back.x - OX) / 4, (back.y - OY) / 4];
  const covers = scene.coversOf(body, { x, y, right: x + back.w / 4, bottom: y + back.h / 4 });
  const had = app.painted;
  app.painted = { pieceIsGroundCover: () => groundCover } as unknown as typeof app.painted;
  try {
    return scene.steadyCovers(covers);
  } finally {
    app.painted = had;
  }
}

/** The texels of a body the pool left to the ground's light: all, and those beside the other tree (the cut between them). */
function bare(b: ReturnType<typeof fill>[number], other: ReturnType<typeof fill>[number]): { all: number; cut: number } {
  const n = { all: 0, cut: 0 };
  const there = (x: number, y: number): boolean => x >= other.x && y >= other.y && x < other.x + other.w && y < other.y + other.h && other.mask[(y - other.y) * other.w + x - other.x] === 1;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!b.mask[y * b.w + x] || b.out[y * b.stride + x]) continue;
    n.all++;
    const [X, Y] = [b.x + x, b.y + y];
    if (there(X - 1, Y) || there(X + 1, Y) || there(X, Y - 1) || there(X, Y + 1)) n.cut++;
  }
  return n;
}

describe('the edge of a painted piece by night', () => {
  it('a tree is lit to its last texel, along the cut between two trees too', () => {
    const [a, b] = fill(false);
    for (const t of [a!, b!]) expect(t.mask.reduce((s, v) => s + v, 0)).toBeGreaterThan(5000);
    expect([bare(a!, b!), bare(b!, a!)]).toEqual([{ all: 0, cut: 0 }, { all: 0, cut: 0 }]);
  });

  // a tree's light lies where the tree stands at rest: a pixel its lean carries out of it shows the light of the tree behind, or, where that one gave the pixel up to the lean, the ground's
  it('a crown leaning in the wind takes no light off the tree behind it, so no bright line comes on along their cut', () => {
    const back = TREES.find((t) => t.piece === 366)!;
    const front = TREES.find((t) => t.piece === 380)!;
    const lines = [-1, 0, 1].map((lean) => {
      const covers = coversAt(lean);
      expect(covers).toHaveLength(1);
      const b = fill(false, { 366: covers }).find((t) => t.x === back.x - OX && t.y === back.y - OY)!;
      let bareOut = 0;
      for (let y = 0; y < back.h; y++) for (let x = 0; x < back.w; x++) {
        const [X, Y] = [back.x + x, back.y + y];
        if (solid(back, X, Y) && !solid(front, X, Y) && b.out[y * b.stride + x] === 0) bareOut++;
      }
      return { lean, bareOut };
    });
    expect(lines).toEqual([-1, 0, 1].map((lean) => ({ lean, bareOut: 0 })));
  });

  it('a plant of the ground cover, which the night lays no light on, is read as it leans', () => {
    const alpha = (lean: number, groundCover: boolean): string => (coversAt(lean, groundCover)[0] as unknown as { alpha: Uint8Array }).alpha.join('');
    expect(alpha(1, false)).toBe(alpha(0, false));
    expect(alpha(1, true)).not.toBe(alpha(0, true));
  });

  it('what is built keeps the ground\'s light on its rim', () => {
    const [a, b] = fill(true);
    for (const n of [bare(a!, b!), bare(b!, a!)]) {
      expect(n.all).toBeGreaterThan(500);
      expect(n.cut).toBeGreaterThan(20);
    }
  });
});
