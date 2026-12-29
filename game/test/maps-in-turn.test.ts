import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IN_VIEW_MAPS, IN_VIEW_MS, NormalMaps } from '../src/normal-maps';

/**
 * A light map's read waits for the graphics card, about a whole frame on a slow machine. Read in the picture's load event it took the gap between two frames, one landing after another, and the page
 * answered nothing else for some 40 frames after the waking (issue #1019: the fishing test's question came back after the line was gone).
 */
describe('a light map that lands is read in the frame, in its turn', () => {
  let reads = 0;
  let landing: (() => void)[] = [];
  const names = ['hare', 'roe', 'crow', 'trout', 'sparrow', 'wolf'];
  const HER = 'elf_walk';
  /** sheets that come into view one a frame, later */
  const late = Array.from({ length: 12 }, (_, i) => `late${i}`);
  const sprites = Object.fromEntries([...names, ...late, HER].map((k) => [k, { url: `${k}.png`, normal: true as const }]));
  let given: string[] = [];
  const loop = { frame: 0 };
  let clock = 0;
  /** ms the first read of a frame waits for the card, and each read after it */
  const FIRST = 900;
  let each = 0;
  let waited = false;
  let sizes: Record<string, number> = {};

  beforeEach(() => {
    reads = 0;
    landing = [];
    given = [];
    loop.frame = 0;
    clock = 0;
    each = 0;
    sizes = {};
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            reads++;
            clock += waited ? each : FIRST;
            waited = true;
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
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const make = (): NormalMaps => {
    const textures = { game: { loop }, exists: () => true, get: (k: string) => ({ getSourceImage: () => ({ width: sizes[k] ?? 16, height: 16 }), setDataSource: () => given.push(k) }) };
    return new NormalMaps(textures as unknown as Phaser.Textures.TextureManager, sprites);
  };
  /** what a frame asks: every sheet it shows, then the queue's turn (world.ts askNormals) */
  const frame = (maps: NormalMaps, shown: string[], far?: Record<string, number>): string[] => {
    waited = false;
    const lit = shown.filter((k) => maps.of(k));
    maps.pump(2, far && new Map(Object.entries(far)));
    return lit;
  };
  const land = (): void => landing.splice(0).forEach((l) => l());

  it('lets a stalled tree copy publish flat and gives it the late map on a later frame', () => {
    const maps = make();
    const copy = 'bark0:roe';
    maps.also(['roe']);
    frame(maps, []);
    expect(maps.warmCopy(copy, false, 0)).toBe(false);
    expect(maps.warmCopy(copy, false, 1999)).toBe(false);
    expect(maps.warmCopy(copy, false, 2000)).toBe(true);
    expect(given).toEqual([]);
    land();
    expect(given).toEqual([]);
    for (let i = 0; i < 3; i++) {
      loop.frame++;
      frame(maps, []);
    }
    expect(given).toEqual(['roe', copy]);
  });

  it('reads nothing in the load event, however many land', () => {
    const maps = make();
    frame(maps, names);
    land();
    expect(reads).toBe(0);
  });

  it('reads the first whatever it waits and a few more with it, in the order they landed; each sheet stands flat until its own', () => {
    const maps = make();
    frame(maps, names);
    land();
    expect(frame(maps, names)).toEqual([]);
    expect(given).toEqual(names.slice(0, IN_VIEW_MAPS));
    expect(frame(maps, names)).toEqual(names.slice(0, IN_VIEW_MAPS));
    expect(frame(maps, names)).toEqual(names);
  });

  it('reads no more once the ms after the first are over', () => {
    const maps = make();
    frame(maps, names);
    land();
    // a map is two reads: two maps after the first take the ms
    each = IN_VIEW_MS / 4;
    frame(maps, names);
    expect(given).toEqual(names.slice(0, 3));
    each = IN_VIEW_MS;
    frame(maps, names);
    expect(given).toEqual(names.slice(0, 5));
  });

  it('reads a large sheet alone in its frame', () => {
    const maps = make();
    sizes = { roe: 32768 };
    frame(maps, names);
    land();
    const by: number[] = [];
    for (let i = 0; i < 3; i++) {
      frame(maps, names);
      by.push(given.length);
    }
    expect(by).toEqual([1, 2, 6]);
  });

  it('keeps no sheet flat for good while new ones land every frame: of those as far, the oldest goes first', () => {
    const maps = make();
    // large sheets, one map a frame: the slowest the queue can go
    sizes = Object.fromEntries([...names, ...late].map((k) => [k, 32768]));
    frame(maps, names);
    land();
    for (let i = 0; i < late.length; i++) {
      frame(maps, [...names, ...late.slice(0, i + 1)]);
      land();
    }
    expect(given).toEqual([...names, ...late].slice(0, late.length));
    for (let i = 0; i < names.length; i++) frame(maps, [...names, ...late]);
    expect(given).toEqual([...names, ...late]);
  });

  it('reads her own sheet in the first frame that shows it after it lands, before the animals, and no other map in that frame', () => {
    const maps = make();
    maps.ahead([HER]);
    frame(maps, names);
    frame(maps, [...names, HER]);
    land();
    expect(reads).toBe(0);
    expect(frame(maps, [...names, HER])).toEqual([HER]);
    expect(given).toEqual([HER]);
    frame(maps, [...names, HER]);
    expect(given).toEqual([HER, ...names.slice(0, IN_VIEW_MAPS)]);
  });

  it('reads the sheet she shows before all that wait, where nobody asked for it ahead: an action, a look put on later', () => {
    const maps = make();
    const clip = 'late0';
    sizes = Object.fromEntries(names.map((k) => [k, 32768]));
    frame(maps, [...names, clip]);
    land();
    frame(maps, [...names, clip], { hare: 3, [clip]: -1 });
    expect(given[0]).toBe(clip);
  });

  it('reads the nearest to her first, by where each stands when the turn comes; one that stands nowhere now goes last', () => {
    const maps = make();
    sizes = Object.fromEntries(names.map((k) => [k, 32768]));
    frame(maps, names);
    land();
    expect(maps.waits).toBe(true);
    const far = { hare: 90, roe: 50, crow: 70, trout: 60, sparrow: 80 };
    frame(maps, names, far);
    frame(maps, names, far);
    expect(given).toEqual(['roe', 'trout']);
    // she walked: the hare is beside her now
    for (let i = 0; i < 4; i++) frame(maps, names, { ...far, hare: 5 });
    expect(given).toEqual(['roe', 'trout', 'hare', 'crow', 'sparrow', 'wolf']);
    expect(maps.waits).toBe(false);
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
