import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NormalMaps } from '../src/normal-maps';

/**
 * The animals' light maps (issue #1019). Each was read whole in the moment it landed, about 40 ms, and a valley's worth lands in the first seconds of a game: two to four stood in
 * one picture. They are read in their turn now, a little a frame, whoever stands nearest to her first.
 */
const W = 1024;
const H = 128;

describe("the maps of whoever is not her are read in their turn", () => {
  let images: { url: string; land: () => void; fail: () => void }[] = [];
  let reads = 0;
  let lent: string[] = [];

  beforeEach(() => {
    images = [];
    reads = 0;
    lent = [];
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            reads++;
            return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) };
          },
        }),
      }),
    });
    vi.stubGlobal('ImageData', class {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    });
    vi.stubGlobal('Image', class {
      width = W / 2;
      height = H / 2;
      onload?: () => void;
      onerror?: () => void;
      set src(url: string) {
        images.push({ url, land: () => this.onload?.(), fail: () => this.onerror?.() });
      }
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const maps = (...keys: string[]): NormalMaps => {
    const sprites = Object.fromEntries(keys.map((k) => [k, { url: `${k}.png`, normal: true as const }]));
    const textures = {
      exists: (k: string) => k.replace(/^stone:/, '') in sprites,
      get: (k: string) => ({ getSourceImage: () => ({ width: W, height: H }), setDataSource: () => lent.push(k) }),
    };
    return new NormalMaps(textures as unknown as Phaser.Textures.TextureManager, sprites);
  };
  const land = (key: string): void => images.find((i) => i.url === `${key}_n.png`)!.land();
  /** pumps with no time to spare, one step each, until `done`; how many pumps it took */
  const pumps = (n: NormalMaps, done: () => boolean): number => {
    for (let i = 0; i < 2000; i++) {
      if (done()) return i;
      n.pump(0);
    }
    throw new Error('the queue never came to an end');
  };

  it('reads nothing in the moment a map lands, and shows it once its turn is over', () => {
    const n = maps('roe');
    expect(n.ask('roe')).toBeUndefined();
    land('roe');
    expect(reads).toBe(0);
    expect(n.ask('roe')).toBeUndefined();
    expect(reads).toBe(0);
    pumps(n, () => n.ask('roe') !== undefined);
    expect(lent).toEqual(['roe']);
    expect(n.waits()).toBe(false);
    expect(images).toHaveLength(1);
  });

  it('gives the card one map a frame at most, however many landed together', () => {
    const keys = ['roe', 'hare', 'crow', 'trout'];
    const n = maps(...keys);
    for (const k of keys) n.ask(k);
    for (const k of keys) land(k);
    let before = 0;
    for (let i = 0; i < 40 && lent.length < keys.length; i++) {
      n.pump(1e9);
      expect(lent.length - before).toBeLessThanOrEqual(1);
      before = lent.length;
    }
    expect(lent.sort()).toEqual([...keys].sort());
  });

  it('reads the nearest first, and ends the read it has begun before it turns to a nearer one', () => {
    const n = maps('far', 'mid', 'near');
    for (const k of ['far', 'mid', 'near']) n.ask(k);
    for (const k of ['far', 'mid', 'near']) land(k);
    n.nearest(['mid', 'near', 'far']);
    n.pump(0);
    n.nearest(['near', 'mid', 'far']);
    pumps(n, () => lent.length === 3);
    expect(lent).toEqual(['mid', 'near', 'far']);
  });

  it('lets what she is about to show go before every animal', () => {
    const n = maps('roe', 'gait');
    n.ask('roe');
    n.ahead(['gait']);
    n.pump(0);
    land('roe');
    land('gait');
    n.nearest(['roe']);
    pumps(n, () => lent.length === 2);
    expect(lent).toEqual(['gait', 'roe']);
  });

  it('still reads the sheet she shows at once, landed or on its way', () => {
    const n = maps('roe', 'hare');
    n.ask('roe');
    land('roe');
    expect(n.of('roe')).toBeDefined();
    n.ask('hare');
    expect(n.of('hare')).toBeUndefined();
    land('hare');
    expect(lent).toEqual(['roe', 'hare']);
    expect(n.waits()).toBe(false);
  });

  it('gives a copy of the sheet the map too, and lets a map that could not be had go', () => {
    const n = maps('log', 'fern');
    n.ask('stone:log');
    land('log');
    pumps(n, () => n.ask('stone:log') !== undefined);
    expect(lent.sort()).toEqual(['log', 'stone:log']);
    n.ask('fern');
    images.find((i) => i.url === 'fern_n.png')!.fail();
    expect(n.waits()).toBe(false);
    expect(n.ask('fern')).toBeUndefined();
  });

  it('is how the world asks: the animals, the kit and the people in their turn, she at once', () => {
    const world = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
    const body = world.slice(world.indexOf('  private askNormals()'), world.indexOf('\n  }\n', world.indexOf('  private askNormals()')));
    expect(body.match(/n\.of\(/g)).toHaveLength(1);
    expect(body).toMatch(/n\.of\(this\.player\.texture\.key\)/);
    expect(world).toMatch(/spr === this\.player \? n\.of\(spr\.texture\.key\) : n\.ask\(spr\.texture\.key\)/);
  });
});
