import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { fadeBase, isStone, rootBand } from '../../game/src/tree-seat-core';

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

describe('isStone', () => {
  it('takes the paving under the two plaza oaks and leaves the grass and the dark ground', () => {
    expect(isStone([183, 166, 124])).toBe(true);
    expect(isStone([205, 168, 125])).toBe(true);
    expect(isStone([135, 133, 27])).toBe(false);
    expect(isStone([168, 156, 80])).toBe(false);
    expect(isStone([70, 72, 66])).toBe(false);
  });
});
