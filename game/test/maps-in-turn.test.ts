import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NormalMaps } from '../src/normal-maps';

/**
 * A light map's read waits for the graphics card, about a whole frame on a slow machine. Read in the picture's load event it took the gap between two frames, one landing after another, and the page
 * answered nothing else for some 40 frames after the waking (issue #1019: the fishing test's question came back after the line was gone).
 */
describe('a light map that lands is read in the frame, in its turn', () => {
  let reads = 0;
  let landing: (() => void)[] = [];
  const names = ['hare', 'roe', 'crow', 'trout'];
  const HER = 'elf_walk';
  const sprites = Object.fromEntries([...names, HER].map((k) => [k, { url: `${k}.png`, normal: true as const }]));
  let given: string[] = [];

  beforeEach(() => {
    reads = 0;
    landing = [];
    given = [];
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            reads++;
            return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
          },
        }),
      }),
    });
    vi.stubGlobal('ImageData', class {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    });
    vi.stubGlobal('Image', class {
      width = 16;
      height = 16;
      onload?: () => void;
      set src(_: string) {
        landing.push(() => this.onload?.());
      }
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const make = (): NormalMaps => {
    const textures = { exists: () => true, get: (k: string) => ({ getSourceImage: () => ({ width: 16, height: 16 }), setDataSource: () => given.push(k) }) };
    return new NormalMaps(textures as unknown as Phaser.Textures.TextureManager, sprites);
  };
  /** what a frame asks: every sheet it shows, then the queue's turn (world.ts askNormals) */
  const frame = (maps: NormalMaps, shown: string[]): string[] => {
    const lit = shown.filter((k) => maps.of(k));
    maps.pump(2);
    return lit;
  };
  const land = (): void => landing.splice(0).forEach((l) => l());

  it('reads nothing in the load event, however many land', () => {
    const maps = make();
    frame(maps, names);
    land();
    expect(reads).toBe(0);
  });

  it('reads one map a frame, in the order they landed, and each sheet stands flat until its own', () => {
    const maps = make();
    frame(maps, names);
    land();
    const lit: number[] = [];
    for (let i = 0; i < 5; i++) {
      lit.push(frame(maps, names).length);
      expect(given).toEqual(names.slice(0, i + 1));
      expect(reads).toBe(Math.min(i + 1, names.length) * 2);
    }
    expect(lit).toEqual([0, 1, 2, 3, 4]);
  });

  it('reads her own sheet in the first frame that shows it after it lands, before the animals, and no second map in that frame', () => {
    const maps = make();
    maps.ahead([HER]);
    frame(maps, names);
    frame(maps, [...names, HER]);
    land();
    expect(reads).toBe(0);
    expect(frame(maps, [...names, HER])).toEqual([HER]);
    expect(given).toEqual([HER]);
    frame(maps, [...names, HER]);
    expect(given).toEqual([HER, 'hare']);
  });

  it('reads her sheet at once too where she shows it before it was asked for ahead of its turn', () => {
    const maps = make();
    maps.ahead([HER]);
    // the first frame: she is asked for by `of` before `pump` had a turn
    frame(maps, [...names, HER]);
    land();
    expect(frame(maps, [...names, HER])).toEqual([HER]);
  });
});
