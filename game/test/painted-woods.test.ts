import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readWoods, shadeBox, woodsFeet, type WoodsData } from '../src/painted-woods';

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
