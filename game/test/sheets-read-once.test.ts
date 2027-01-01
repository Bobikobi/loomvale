import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NormalMaps } from '../src/normal-maps';
import { frameRgba } from '../src/sheet-alpha';

/**
 * A read of a band or of one frame costs what a read of the whole small sheet costs (issue #1019): an animal's light map took 20 reads, and the grass read each frame of each animal
 * by itself, about 2,000 reads in the first seconds of a game.
 */
describe('a small sheet is read once', () => {
  let reads: [w: number, h: number][] = [];
  beforeEach(() => {
    reads = [];
    // a pixel's alpha says where it lies in the sheet, so a cut in the wrong place shows
    const at = (x: number, y: number): number => (x * 7 + y * 13) % 256;
    vi.stubGlobal('document', {
      createElement: () => {
        let from = [0, 0];
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (_: unknown, ...a: number[]) => {
              // (x, y) draws the whole source, the nine-argument call a part of it
              from = a.length === 8 ? [a[0]! - a[4]!, a[1]! - a[5]!] : [0, 0];
            },
            getImageData: (x0: number, y0: number, w: number, h: number) => {
              reads.push([w, h]);
              const data = new Uint8ClampedArray(w * h * 4);
              for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = at(from[0]! + x0 + x, from[1]! + y0 + y);
              return { width: w, height: h, data };
            },
          }),
        };
      },
    });
    vi.stubGlobal('ImageData', class {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const mapOf = (w: number, h: number) => {
    const sheet = { width: w, height: h } as unknown as CanvasImageSource;
    let land = (): void => undefined;
    vi.stubGlobal('Image', class {
      width = w / 2;
      height = h / 2;
      onload?: () => void;
      set src(_: string) {
        land = () => this.onload?.();
      }
    });
    const textures = { game: { loop: { frame: 0 } }, exists: () => true, get: () => ({ getSourceImage: () => sheet, setDataSource: () => undefined }) };
    const maps = new NormalMaps(textures as unknown as Phaser.Textures.TextureManager, { roe: { url: 'roe.png', normal: true } });
    maps.of('roe');
    land();
    maps.pump(2);
    return { got: maps.of('roe')!, sheet };
  };

  it("an animal's light map takes two reads, its own and its sheet's, with every pixel in its place", () => {
    const { got } = mapOf(1024, 128);
    expect(reads).toEqual([[512, 64], [1024, 128]]);
    expect(got.alpha).toHaveLength(1024 * 128);
    expect(got.alpha[5 * 1024 + 700]).toBe((700 * 7 + 5 * 13) % 256);
  });

  it("the grass takes the frames of a sheet whose map is here without a read, and a large sheet's too", () => {
    for (const [w, h] of [[1024, 128], [2048, 512]] as const) {
      const { sheet } = mapOf(w, h);
      reads = [];
      const d = frameRgba(sheet, { cutX: 128, cutY: 0, cutWidth: 128, cutHeight: 128 })!;
      expect(reads).toEqual([]);
      expect(d[(3 * 128 + 5) * 4 + 3]).toBe((133 * 7 + 3 * 13) % 256);
    }
  });

  it('a large sheet is still read in bands, so no step holds the page for the whole of it', () => {
    mapOf(2048, 1024);
    expect(reads.length).toBeGreaterThan(100);
    expect(Math.max(...reads.map(([w, h]) => w * h))).toBeLessThanOrEqual(8192);
  });

  it('every frame of a sheet is cut from one read of it, the pixels a read of the frame gives', () => {
    const small = { width: 1024, height: 128 } as unknown as CanvasImageSource;
    const large = { width: 2048, height: 512 } as unknown as CanvasImageSource;
    const frames = Array.from({ length: 8 }, (_, i) => ({ cutX: i * 128, cutY: 0, cutWidth: 128, cutHeight: 128 }));
    const cut = frames.map((f) => frameRgba(small, f)!);
    expect(reads).toEqual([[1024, 128]]);
    // a large sheet nobody has read is read by the frame, and gives the same alpha
    const read = frames.map((f) => frameRgba(large, f)!);
    expect(reads).toHaveLength(1 + frames.length);
    cut.forEach((d, i) => expect(Buffer.from(d).equals(Buffer.from(read[i]!))).toBe(true));
  });
});
