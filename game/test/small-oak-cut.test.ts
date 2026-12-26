/**
 * The painting's cut ran down the middle of a small tree's crown and gave its left half to the big tree beside it (pieces 340 and 385, land x 1556). By a torch both halves take the light of
 * the one trunk they grow from: the half in the big tree's picture was lit from that tree's foot, 128 art px further down, and an upright edge stood in the leaves.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { heldLight } from '../src/light';
import { PaintedPool } from '../src/painted-pool';
import { CUT_CROWNS, cutCrown, lightRows } from '../src/painted-stand';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

interface Tree { piece: number; x: number; y: number; w: number; h: number; foot: number; rows: number[][] }
const { trees } = JSON.parse(readFileSync(new URL('./fixtures/small-oak-cut.json', import.meta.url), 'utf8')) as { trees: [Tree, Tree] };
const [SMALL, BIG] = trees;
const BIG_ID = 'ea3be4bff697';
const CUT = 1556;
/** the row under the dark gap that ends the small crown's left half */
const UNDER = 942;

function solid(t: Tree, x: number, y: number): boolean {
  const row = t.rows[y - t.y] ?? [];
  for (let k = 0; k < row.length; k += 2) if (x - t.x >= row[k]! && x - t.x < row[k + 1]!) return true;
  return false;
}

/** The mean light of a tree's leaves in a box of the land (last column and row not counted), by a torch held with the feet at (X, Y), land art px. */
function lit(X: number, Y: number): (piece: number, x0: number, y0: number, x1: number, y1: number) => number {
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
  const cut = CUT_CROWNS[BIG_ID];
  const rows = cut && lightRows(cutCrown({ y0: BIG.y, w: BIG.w, h: BIG.h }, { fy: SMALL.foot }, cut), BIG.foot - BIG.y, BIG.w, BIG.h);
  const casters = trees.map((t) => ({
    key: `painted#${t.piece}`,
    maps: { aw: t.w, ah: t.h, nw: t.w, nh: t.h, full: true, alpha: Uint8Array.from({ length: t.w * t.h }, (_, i) => (solid(t, t.x + (i % t.w), t.y + Math.floor(i / t.w)) ? 255 : 0)), normal: new Uint8ClampedArray(t.w * t.h * 4).fill(128), ...(t === BIG && rows ? { rows } : {}) },
    view: { bx: t.x / 4, by: t.y / 4, bw: t.w / 4, bh: t.h / 4, cutX: 0, cutY: 0, cutW: t.w, cutH: t.h, flipX: false, footY: (t.foot + 1) / 4 },
    steady: true,
    rest: 'standing',
    roots: true,
  }));
  const torch = { kind: 'torch', ...heldLight(true, 'left', X / 4, Y / 4, 4, 'elf') };
  const world = { base: [0.172, 0.195, 0.396], noon: [1, 1, 1], night: 1, clock: 0, shadowBlur: 1.8, casters };
  for (let i = 0; i < 6; i++) pool.update({ x: X / 4 - 80, y: 187, width: 160, height: 90 } as never, [torch] as never, world as never);
  const drawn = inside.casterTex.filter((t) => t?.raster).map((t) => ({ ...t!.raster!, u32: t!.u32, stride: t!.w }));
  return (piece, x0, y0, x1, y1) => {
    const tree = trees.find((t) => t.piece === piece)!;
    const tex = drawn.find((r) => Math.abs(r.w - tree.w) <= 2 && Math.abs(r.h - tree.h) <= 2)!;
    let [sum, n] = [0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (!solid(tree, x, y)) continue;
      const v = tex.u32[(y - tex.y) * tex.stride + x - tex.x]!;
      sum += ((v & 255) + ((v >> 8) & 255) + ((v >> 16) & 255)) / 3;
      n++;
    }
    return sum / n;
  };
}

describe('a small crown whose left half lies in the big tree\'s picture', () => {
  it('takes one light on both sides of the cut, by a torch with the feet at 960', () => {
    const report: string[] = [];
    const ratios: number[] = [];
    for (const X of [1590, 1577, 1557, 1541]) {
      const light = lit(X, 960);
      const [left, right] = [light(BIG.piece, CUT - 10, BIG.y, CUT, UNDER), light(SMALL.piece, CUT, BIG.y, CUT + 10, UNDER)];
      ratios.push(left / right);
      report.push(`feet ${X},960: left ${left.toFixed(0)} right ${right.toFixed(0)}`);
    }
    console.log(`SMALL-OAK\n${report.join('\n')}`);
    for (const r of ratios) {
      // 0.35 to 0.43 while the left half was lit from the big tree's foot. Close and not equal: each picture is lit as a body of its own
      expect(r).toBeGreaterThan(0.6);
      expect(r).toBeLessThan(1.25);
    }
  });

  it('ends in no level line: the light goes down row by row through the leaves under it', () => {
    const light = lit(1557, 960);
    const rows = Array.from({ length: 60 }, (_, k) => light(BIG.piece, BIG.x + 125, BIG.y + 25 + k, BIG.x + 135, BIG.y + 26 + k));
    console.log(`SMALL-OAK rows 25 to 84: ${rows.map((v) => v.toFixed(0)).join(' ')}`);
    for (let k = 1; k < rows.length; k++) expect(rows[k - 1]! - rows[k]!, `row ${25 + k}`).toBeLessThan(8);
  });

  it('is the only part of the big tree\'s picture that is lit from another row than its own', () => {
    const cut = CUT_CROWNS[BIG_ID]!;
    const { d, body } = lightRows(cutCrown({ y0: BIG.y, w: BIG.w, h: BIG.h }, { fy: SMALL.foot }, cut), BIG.foot - BIG.y, BIG.w, BIG.h)!;
    const at = (x: number, y: number): number => BIG.foot + d[y * BIG.w + x]!;
    expect(new Set([at(118, 0), at(154, 29), at(123, 30), at(154, 39)])).toEqual(new Set([SMALL.foot]));
    expect([at(130, 40), at(130, 75)]).toEqual([SMALL.foot + 3, SMALL.foot + 108]);
    // the crown and its fade share one sum, so no row of the fade is evened out by itself
    expect(new Set([body[130], body[39 * BIG.w + 130], body[75 * BIG.w + 130]])).toEqual(new Set([2]));
    for (const [x, y] of [[117, 10], [117, 60], [122, 35], [130, 76], [60, 100]] as const) expect(at(x, y)).toBe(BIG.foot);
  });
});
