import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { fadeBase, isPaving, PAVED, pavingShare, rootBand, seatsOnEarth, seatsOnStone } from '../../game/src/tree-seat-core';

const root = join(__dirname, '../..');
function alphaOf(file: string) {
  const p = PNG.sync.read(readFileSync(join(root, file)));
  const a = new Uint8Array(p.width * p.height);
  for (let i = 0; i < a.length; i++) a[i] = p.data[i * 4 + 3] ?? 0;
  return { a, w: p.width, h: p.height };
}

describe('rootBand', () => {
  it('the kit oak: the flare runs from its widest row (107) to the last drawn row (116)', () => {
    const { a, w, h } = alphaOf('content/kit/core/props/tree_oak.png');
    expect(rootBand(a, w, h)).toEqual({ top: 107, bottom: 116 });
  });
  it('the dead tree has a band that ends on its last drawn row and sits below its middle', () => {
    const { a, w, h } = alphaOf('content/kit/core/props/dead_tree.png');
    const b = rootBand(a, w, h)!;
    expect(b.top).toBeGreaterThan(h / 2);
    expect(b.top).toBeLessThanOrEqual(b.bottom);
  });
  it('an empty drawing has no band, and the empty rows under a drawing are not part of it', () => {
    expect(rootBand(new Uint8Array(16), 4, 4)).toBeNull();
    const a = new Uint8Array(4 * 6);
    for (let x = 0; x < 4; x++) a[2 * 4 + x] = 255;
    a[3 * 4 + 1] = 255;
    expect(rootBand(a, 4, 6)).toEqual({ top: 2, bottom: 3 });
  });
});

describe('fadeBase', () => {
  it('fades the three lowest drawn px of a column in the band, leaves colours and the rest', () => {
    const w = 2, h = 6;
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 1; y <= 4; y++) px.set([90, 60, 30, 200], y * w * 4);
    const { data, faded } = fadeBase(px, w, h, { top: 2, bottom: 4 });
    expect([1, 2, 3, 4].map((y) => data[y * w * 4 + 3])).toEqual([200, 120, 60, 20]);
    expect(Array.from(data.slice(4 * w * 4, 4 * w * 4 + 3))).toEqual([90, 60, 30]);
    expect(faded).toEqual([8, 6, 4]);
  });
});

describe('isPaving', () => {
  it.each([
    ['flagstones', [195, 166, 108], true],
    ['pale slab', [214, 174, 130], true],
    ['grass', [134, 136, 26], false],
    ['dry grass', [168, 156, 80], false],
    ['dirt', [180, 127, 59], false],
    ['heather', [140, 89, 85], false],
    ['dark joint', [70, 72, 66], false],
  ] as [string, [number, number, number], boolean][])('%s', (_, rgb, paved) => {
    expect(isPaving(...rgb)).toBe(paved);
  });
});

describe('pavingShare', () => {
  const w = 60, h = 40;
  const plate = (at: (x: number, y: number) => [number, number, number]) => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...at(x, y), 255], (y * w + x) * 4);
    return px;
  };
  const stone: [number, number, number] = [195, 166, 108], moss: [number, number, number] = [84, 92, 30];
  it('moss over a third of the slabs keeps the tree on paving, though the mean colour is no longer that of stone', () => {
    const px = plate((x) => (x % 6 < 2 ? moss : stone));
    expect(pavingShare(px, w, h, 30, 20)!).toBeGreaterThanOrEqual(PAVED);
    const mean = [0, 1, 2].map((c) => (stone[c]! * 2 + moss[c]!) / 3);
    expect((Math.max(...mean) - Math.min(...mean)) / Math.max(...mean)).toBeGreaterThan(0.45);
  });
  it('a tree on grass beside a slab is not on paving', () => {
    expect(pavingShare(plate((x) => (x > 34 ? stone : moss)), w, h, 30, 20)!).toBeLessThan(PAVED);
  });
  it('gives no answer while the ground there has not come', () => {
    expect(pavingShare(plate(() => [128, 128, 128]), w, h, 30, 20)).toBeUndefined();
    expect(pavingShare(plate((x) => (x < 18 ? [128, 128, 128] : stone)), w, h, 30, 20)).toBeUndefined();
  });
});

describe('which trees are seated where', () => {
  it('the grown oak on every ground, the dead tree on stone only, a young oak nowhere', () => {
    // a felled oak's stump stands on the oak's own roots, so it is joined to the ground as the oak is
    expect([seatsOnStone('core/base-kit:props/oak_stump'), seatsOnEarth('core/base-kit:props/oak_stump')]).toEqual([true, true]);
    expect(['core/base-kit:props/tree_oak', 'core/base-kit:props/dead_tree', 'core/base-kit:props/young_tree'].map((f) => [seatsOnStone(f), seatsOnEarth(f)])).toEqual([[true, true], [true, false], [false, false]]);
  });
});
