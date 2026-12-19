/** A streamed unit's walls are one image for each rectangle that holds wall (wall-rects.ts), cropped to it; a unit without walls is still known as resident, for the strips read its texture. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { layerKey } from '../src/painted-stream';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const raw = JSON.parse(readFileSync(new URL('../painted/valley-v1.walls.json', import.meta.url), 'utf8')) as { rects: number[][] };
const walled = { ux: 0, uy: 0, x: 0, y: 0, w: 1280, h: 896 };
const bare = { ux: 0, uy: 1, x: 0, y: 896, w: 1280, h: 896 };

function lay(unit: typeof walled, hold: string[] = []) {
  const images: { at: number[]; crop?: number[] }[] = [];
  const shown: boolean[] = [];
  const image = (x: number, y: number) => {
    const row: { at: number[]; crop?: number[] } = { at: [x, y] };
    images.push(row);
    const im: Record<string, unknown> = {};
    for (const f of ['setOrigin', 'setScale', 'setDepth', 'setLighting']) im[f] = () => im;
    im.setVisible = (v: boolean) => { shown.push(v); return im; };
    im.setCrop = (...c: number[]) => { row.crop = c; return im; };
    return im;
  };
  const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
    scene: { id: 'valley-v1' }, hold: new Set(hold), origin: [0, 0], unitImgs: new Map<string, unknown[]>(), shadeQueue: [] as unknown[],
    world: { add: { image }, noCast: new Set(), textures: { exists: () => false } },
  });
  const m = self as unknown as { setWalls(r: unknown): void; layUnit(key: string, layer: unknown, u: unknown): void };
  m.setWalls(raw);
  m.layUnit(layerKey(unit, 'walls'), { name: 'walls' }, unit);
  return { images, shown, resident: self.unitImgs.has(layerKey(unit, 'walls')), queued: self.shadeQueue.length };
}

describe('a streamed unit\'s walls', () => {
  it('are drawn in their rectangles, each at the unit\'s corner and cropped', () => {
    const want = raw.rects.filter((r) => r[0]! < 1280);
    const got = lay(walled);
    expect(want.length).toBeGreaterThan(1);
    expect(got.images).toEqual(want.map((r) => ({ at: [0, 0], crop: r })));
    expect(got.queued).toBe(1);
  });

  it('are not drawn in a unit that has none, which is resident all the same', () => {
    expect(lay(bare)).toEqual({ images: [], shown: [], resident: true, queued: 1 });
  });

  it('are drawn whole under hold=fullwalls', () => {
    expect(lay(bare, ['fullwalls']).images).toEqual([{ at: [0, 224], crop: [0, 0, 1280, 896] }]);
  });

  it('are all hidden under hold=nowalls, and all shown without it', () => {
    const n = raw.rects.filter((r) => r[0]! < 1280).length;
    expect(lay(walled).shown).toEqual(Array(n).fill(true));
    expect(lay(walled, ['nowalls']).shown).toEqual(Array(n).fill(false));
  });
});
