import { afterEach, expect, it, vi } from 'vitest';
import { KitAtlas } from '../src/kit-atlas';

/**
 * A sprite cut from its atlas sheet is read back by the page: for its light map, its shadow, the ring under a figure. Cut into a canvas that lives on the graphics card, each of those reads waits until the
 * card has drawn what it was given, and some 40 of them follow the waking (issue #1019).
 */
afterEach(() => vi.unstubAllGlobals());

it('cuts a sprite into a canvas the page can read without waiting for the graphics card', async () => {
  const asked: unknown[] = [];
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([])) }));
  vi.stubGlobal('Image', class {
    src = '';
    decode(): Promise<void> {
      return Promise.resolve();
    }
  });
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: (_: string, how?: unknown) => {
        asked.push(how);
        return { drawImage: () => undefined };
      },
    }),
  });
  const atlas = new KitAtlas({ format: 1, sheets: [{ file: 'a.png', w: 8, h: 8 }], rects: { 'kit/hare.png': { s: 0, x: 0, y: 0, w: 4, h: 4 } } });
  await atlas.cut('kit/hare.png');
  expect(asked).toEqual([{ willReadFrequently: true }]);
});
