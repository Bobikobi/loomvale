import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaintedWoods, readWoods, shadeBox, shadeBoxAt, woodsFeet, type WoodsData, type WoodsLoad } from '../src/painted-woods';

// painted-woods.ts takes Phaser's classes and constants at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const dir = join(__dirname, '..', 'painted');
const data = JSON.parse(readFileSync(join(dir, 'valley-v1.woods.json'), 'utf8')) as WoodsData;
const png = readFileSync(join(dir, 'valley-v1.woods.png'));
const scene = { width: 2483, height: 1792 };

afterEach(() => vi.unstubAllGlobals());

describe('the valley\'s woods file', () => {
  it('is a sheet of its own size with every tree\'s frame inside it and its foot inside the frame', () => {
    expect(data.format).toBe(1);
    expect(data.scene).toBe('valley-v1');
    // the PNG's header names the sheet's size
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([data.sheet.w, data.sheet.h]);
    const ids = new Set<string>();
    for (const t of data.trees) {
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
      expect(t.sx).toBeGreaterThanOrEqual(0);
      expect(t.sy).toBeGreaterThanOrEqual(0);
      expect(t.sx + t.w).toBeLessThanOrEqual(data.sheet.w);
      expect(t.sy + t.h).toBeLessThanOrEqual(data.sheet.h);
      expect(t.fx).toBeGreaterThan(0);
      expect(t.fx).toBeLessThan(t.w);
      expect(t.fy).toBeLessThanOrEqual(t.h);
      expect(t.cw).toBeLessThanOrEqual(t.w);
      expect(t.x).toBeGreaterThan(0);
      expect(t.y).toBeLessThan(scene.height);
      expect(t.x).toBeLessThan(scene.width);
    }
  });

  it('keeps the owner\'s notes of 06.12 as numbers: no trunk north of scene row 390 (none up toward the town), no two trunks in one spot', () => {
    expect(Math.min(...data.trees.map((t) => t.y))).toBeGreaterThanOrEqual(390);
    const feet = woodsFeet(data);
    for (let i = 0; i < feet.length; i++) {
      for (let j = i + 1; j < feet.length; j++) {
        const [ax, ay, ar] = feet[i]!;
        const [bx, by, br] = feet[j]!;
        expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(ar + br);
      }
    }
  });

  it('sets no tree within 5 tiles of its own copy (half the view; the owner\'s rule of 07.12: no recognisable object twice close together)', () => {
    const near: string[] = [];
    data.trees.forEach((a, i) => {
      for (const b of data.trees.slice(i + 1)) if (a.src === b.src && Math.hypot(a.x - b.x, a.y - b.y) <= 5 * 64) near.push(`${a.id} ${b.id}: plate piece ${a.src}`);
    });
    expect(near).toEqual([]);
  });

  it('is a thinned wood of every age, not a wall: young trees most, a few mid, an old one or two', () => {
    const by = (a: string): number => data.trees.filter((t) => t.age === a).length;
    expect(by('young')).toBeGreaterThan(by('mid'));
    expect(by('mid')).toBeGreaterThan(0);
    expect(by('old')).toBeGreaterThan(0);
    expect(by('old')).toBeLessThan(by('mid'));
  });
});

describe('the pure parts', () => {
  it('a trunk disc sits one row above the foot, with the tree\'s own radius', () => {
    const t = data.trees[0]!;
    expect(woodsFeet(data)[0]).toEqual([t.x, t.y - 1, t.r]);
    expect(woodsFeet(data)).toHaveLength(data.trees.length);
  });

  it('the shade under a crown is one ellipse for every tree: wider than the crown, low, a little toward the sun', () => {
    expect(shadeBox(100, 50, 20)).toEqual({ x: 101.2, y: 48.8, w: 25, h: 12.4 });
  });

  it('L12: at the reference sun a crown\'s shade is exactly the plain one and level; the morning slides it left, the evening right and long, turned along the shadow', () => {
    const plain = shadeBox(100, 50, 20);
    expect(shadeBoxAt(100, 50, 20)).toEqual({ ...plain, rot: 0 });
    // the valley's own sun (the shadow's shear at 13:00, 09:00 and 17:00 as the game's table gives it)
    const ref = { sx: 0.13, sy: -0.3, length: Math.hypot(0.13, 0.3) };
    const am = { sx: -0.35, sy: -0.395, length: Math.hypot(0.35, 0.395) };
    const pm = { sx: 0.76, sy: -0.41, length: Math.hypot(0.76, 0.41) };
    expect(shadeBoxAt(100, 50, 20, ref, ref)).toEqual({ ...plain, rot: 0 });
    const a = shadeBoxAt(100, 50, 20, am, ref);
    const p = shadeBoxAt(100, 50, 20, pm, ref);
    expect(a.x).toBeLessThan(plain.x);
    expect(p.x).toBeGreaterThan(plain.x);
    // longer toward evening than at noon, the same height, and the long side leans with the shadow (clockwise in the morning, counter-clockwise in the evening)
    expect(p.w).toBeGreaterThan(plain.w * 1.3);
    expect(p.w).toBeGreaterThan(a.w);
    expect(a.w).toBeGreaterThanOrEqual(plain.w);
    expect(p.h).toBe(plain.h);
    expect(a.rot).toBeGreaterThan(0);
    expect(p.rot).toBeLessThan(0);
    // a shadow shorter than the reference's never shrinks the shade
    expect(shadeBoxAt(100, 50, 20, { sx: 0, sy: -0.1, length: 0.1 }, ref).w).toBe(plain.w);
  });

  it('a land with no woods, or a page that asks for the plain land, reads none', async () => {
    const answers = vi.fn(async () => ({ ok: false, status: 404 }));
    vi.stubGlobal('fetch', answers);
    expect(await readWoods('painted/x')).toBeUndefined();
    expect(answers).toHaveBeenCalledWith('painted/x/woods.json');
    answers.mockClear();
    expect(await readWoods('painted/x', true)).toBeUndefined();
    expect(answers).not.toHaveBeenCalled();
  });

  it('a woods file whose sheet is missing reads none: the land draws as it did', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.endsWith('.json') ? { ok: true, json: async () => data } : { ok: false, status: 404 }));
    expect(await readWoods('painted/x')).toBeUndefined();
  });
});

describe('the woods in the night\'s pool', () => {
  // a canvas of w x h whose pixels are `px` (RGBA), counting how often it is read
  const canvasOf = (w: number, h: number, px: number[]) => {
    const reads = { n: 0 };
    const c = { width: w, height: h, getContext: () => ({ getImageData: () => (reads.n++, { data: new Uint8ClampedArray(px) }) }) };
    return { c: c as unknown as HTMLCanvasElement, reads };
  };
  const tiny: WoodsData = { format: 1, scene: 'x', sheet: { w: 2, h: 1 }, trees: [], shade: { objects: [], strength: 0.3 } };

  it('a tree is lit by the sheet\'s own normal map, its alpha and colours the sheet\'s, read once', () => {
    const sheet = canvasOf(2, 1, [200, 180, 40, 255, 0, 0, 0, 0]);
    const normal = canvasOf(2, 1, [128, 128, 255, 255, 90, 128, 230, 255]);
    const woods = new PaintedWoods({ data: tiny, sheet: sheet.c, normal: normal.c } as WoodsLoad, 4);
    const m = woods.maps()!;
    expect([m.nw, m.nh, m.aw, m.ah]).toEqual([2, 1, 2, 1]);
    expect([...m.alpha]).toEqual([255, 0]);
    expect([...m.normal]).toEqual([128, 128, 255, 255, 90, 128, 230, 255]);
    expect(m.colours).toBeDefined();
    // one normal a sheet pixel: the pool reads the map at the texel's own place, not at half (pool-casters.ts `full`)
    expect(m.full).toBe(true);
    expect(woods.maps()).toBe(m);
    expect([sheet.reads.n, normal.reads.n]).toEqual([1, 1]);
  });

  it('a sheet with no normal map gives none: its trees stay in the ground\'s light as before', () => {
    const sheet = canvasOf(2, 1, [200, 180, 40, 255, 0, 0, 0, 0]);
    const woods = new PaintedWoods({ data: tiny, sheet: sheet.c } as WoodsLoad, 4);
    expect(woods.maps()).toBeUndefined();
    expect(woods.maps()).toBeUndefined();
    expect(sheet.reads.n).toBe(1);
  });
});
