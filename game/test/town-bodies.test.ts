/** In the town the night pool lights her and the small still things; outside it nothing changes; and an animal that walks over the edge changes its light a little at a time, both ways (town-bodies.ts). */
import type Phaser from 'phaser';
import { isTownTile } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { PaintedPool, type PoolCaster, type PoolLight } from '../src/painted-pool';
import { WorldScene } from '../src/scenes/world';
import { NO_TOWN, TOWN_FADE, TOWN_STANDS, TOWN_STILL, TOWN_TAKES, bodyShare, fromTown, smallThing, sunsAt, takenTint, townTiles } from '../src/town-bodies';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));

const bundle = loadBundle();
const town = townTiles(bundle.map, (x, y) => isTownTile(bundle, [x, y]));
/** A way out of the square to the south and back: tile 18, from its cobbles to six tiles below them, in steps longer than one picture of a run. */
const STEP = 0.1;
const out = Array.from({ length: 91 }, (_, i) => 8.5 + i * STEP);

afterEach(() => {
  delete app.painted;
});

describe('the share of a body', () => {
  test('none on every town tile, all of it from the fade\'s end on', () => {
    expect(town.tiles.length).toBeGreaterThan(20);
    for (const [x, y] of town.tiles) for (const still of [true, false]) expect(bodyShare(town, x + 0.5, y + 0.5, still)).toBe(0);
    for (let y = 0; y < bundle.map.height; y++) {
      for (let x = 0; x < bundle.map.width; x++) if (fromTown(town, x + 0.5, y + 0.5) >= TOWN_FADE.to) for (const still of [true, false]) expect(bodyShare(town, x + 0.5, y + 0.5, still)).toBe(1);
    }
    // the camp and the ruins' arch are outside
    expect([bodyShare(town, 13.5, 19.5, true), bodyShare(town, 23.5, 13.5, true)]).toEqual([1, 1]);
  });

  test('over the edge and back it goes by little steps, the same place the same share, never the wrong way', () => {
    const shares = out.map((y) => bodyShare(town, 18.5, y, false));
    expect(shares[0]).toBe(0);
    expect(shares.at(-1)).toBe(1);
    for (let i = 1; i < shares.length; i++) {
      expect(shares[i]! - shares[i - 1]!).toBeGreaterThanOrEqual(0);
      expect(shares[i]! - shares[i - 1]!).toBeLessThan(0.07);
    }
    expect([...out].reverse().map((y) => bodyShare(town, 18.5, y, false))).toEqual([...shares].reverse());
  });

  test('a thing that stands still is wholly on one side', () => {
    for (let y = 0; y < bundle.map.height; y++) for (let x = 0; x < bundle.map.width; x++) expect([0, 1]).toContain(bodyShare(town, x + 0.5, y + 0.5, true));
  });

  test('the short answer by the tile is the long one, at every quarter of a tile', () => {
    for (let y = 0.125; y < bundle.map.height; y += 0.25) {
      for (let x = 0.125; x < bundle.map.width; x += 0.25) {
        const d = fromTown(town, x, y);
        const t = Math.min(1, d / TOWN_FADE.to);
        expect(bodyShare(town, x, y, true)).toBe(d <= TOWN_STANDS ? 0 : 1);
        expect(bodyShare(town, x, y, false)).toBe(Math.round(t * t * (3 - 2 * t) * TOWN_FADE.steps) / TOWN_FADE.steps);
      }
    }
  });

  test('no town, no change', () => expect(bodyShare(NO_TOWN, 5, 5, false)).toBe(1));

  test('a walking body\'s shadow is laid once: what the pool leaves, the cast layer lays', () => {
    const suns = [{ alpha: 0.5 }, { alpha: 0.25 }];
    expect(sunsAt(suns, 1)).toBe(suns);
    expect(sunsAt(suns, 0)).toEqual([]);
    for (const share of [0.25, 0.5, 0.75]) expect(sunsAt(suns, share).map((s, i) => s.alpha + sunsAt(suns, 1 - share)[i]!.alpha)).toEqual([0.5, 0.25]);
  });
});

const maps = { normal: new Uint8ClampedArray(8 * 8 * 4).fill(128), nw: 8, nh: 8, alpha: new Uint8Array(16 * 16).fill(255), aw: 16, ah: 16 };
/** A sprite of 4 x 4 world px standing with its feet at a place in tiles. */
function standing(key: string, tx: number, ty: number) {
  const x = tx * 16, y = ty * 16;
  return {
    key, x, y, active: true, visible: true, alpha: 1, depth: y, flipX: false, originX: 0.5, originY: 1, displayHeight: 4, height: 16, scaleX: 0.25, scaleY: 0.25,
    texture: { key }, frame: { name: '0', cutX: 0, cutY: 0, cutWidth: 16, cutHeight: 16 },
    getBounds: () => ({ x: x - 2, y: y - 4, width: 4, height: 4, right: x + 2, bottom: y }),
  };
}

/** What the scene gives the pool with her at a place, beside fixed bodies in and out of the town; `lever` true is the list before the change (`hold=townbodies`), a word another lever. */
function gathered(at: readonly [number, number], lever: boolean | string, wild?: object, shadeless?: Set<unknown>): PoolCaster[] {
  app.painted = { baseMode: true, hold: new Set(typeof lever === 'string' ? [lever] : lever ? ['townbodies'] : []), woodsCasters: () => undefined, riseOn: () => 0, gaitGround: () => undefined, pieceCasters: () => [] } as never;
  const player = standing('her', ...at);
  const post = standing('post', 18.5, 8.9);
  const world = Object.assign(Object.create(WorldScene.prototype) as { poolCasters(lights: readonly PoolLight[]): PoolCaster[] }, {
    b: bundle, player, wild, people: [], kitSmall: new Set([post]), kitCasters: () => [post, standing('stall', 18.5, 8.9), standing('tent', 14.5, 19.5), standing('arch', 23.5, 13.9)], townCasters: () => [standing('maru', 19.5, 8.5)],
    ...(shadeless ? { townShadeless: shadeless } : {}), plateCasters: () => [], coversOf: () => [], normals: { of: () => maps, has: () => true }, rowsBelow: () => undefined,
    cameras: { main: { worldView: { x: 0, y: 0, width: 656, height: 560, right: 656, bottom: 560 } } },
  });
  // a light on each of them
  const lights = [at, [18.5, 8.9], [14.5, 19.5], [23.5, 13.9], [19.5, 8.5], [18.5, 9.5]].map(([x, y]) => ({ x: x! * 16 + 4, y: y! * 16, kind: 'lamp' }) as PoolLight);
  return world.poolCasters(lights);
}
const names = (list: readonly PoolCaster[]) => list.map((c) => c.key.split('#')[0]);

test('an animal at the edge: a flight is asked at its ground, and the pool names the share of the shadow it laid', () => {
  const wolf = standing('wolf', 18.5, 9.5);
  const list = (ground?: readonly [number, number]) => gathered([5.5, 20.5], false, { sprites: () => [wolf], flightGround: (p: unknown) => (p === wolf ? ground : undefined) }).filter((c) => c.key.startsWith('wolf'));
  expect(list()).toEqual([]);
  expect(list([18.5 * 16, 14 * 16])[0]).not.toHaveProperty('share');
  const share = list([18.5 * 16, 11 * 16])[0]!.share!;
  expect(share).toBe(bodyShare(town, 18.5, 11, false));
  expect(share).toBeGreaterThan(0);
  expect(share).toBeLessThan(1);
});

describe('the bodies the scene gives the pool', () => {
  test('in the town: of the town\'s only she and the small still thing, that one steady: no person, no stall; the ones outside as before', () => {
    expect(names(gathered([18.5, 8.5], true)).sort()).toEqual(['arch', 'her', 'maru', 'post', 'stall', 'tent']);
    const now = gathered([18.5, 8.5], false);
    expect(names(now).sort()).toEqual(['arch', 'her', 'post', 'tent']);
    // she is lit whole there: nothing of her light is shared out, so her head, her chest and her shadow on a wall are what they were
    expect(now.find((c) => c.her)).toEqual({ ...gathered([18.5, 8.5], true).find((c) => c.her)!, by: expect.anything() as never });
    for (const c of now) expect(c.steady).toBe(c.key.startsWith('post') ? true : undefined);
  });

  test('the other look, by one switch: every still thing too, filled once and kept, and still no person', () => {
    expect(TOWN_STILL).toBe(false);
    const whole = gathered([18.5, 8.5], 'townwhole');
    expect(names(whole).sort()).toEqual(['arch', 'her', 'post', 'stall', 'tent']);
    expect(names(whole.filter((c) => c.steady)).sort()).toEqual(['post', 'stall']);
  });

  test('her light is whole at every step over the town\'s edge', () => {
    for (const y of out) expect(gathered([18.5, y], false).filter((c) => c.her).map((c) => 'share' in c)).toEqual([false]);
  });

  test('outside the town each body is given as before, with nothing added', () => {
    for (const at of [[13.5, 16.5], [18.5, 14.5], [5.5, 12.5]] as const) {
      const plain = (l: readonly PoolCaster[]) => l.filter((c) => !['maru', 'post', 'stall'].includes(c.key.split('#')[0]!)).map(({ by: _, maps: __, ...c }) => c);
      const now = plain(gathered(at, false));
      expect(now).toEqual(plain(gathered(at, true)));
      expect(now).toHaveLength(3);
      expect(now.some((c) => 'share' in c)).toBe(false);
    }
  });
});

/** The pool on a page without a card: every stamp of its last drawing with how much of it was laid. */
function pool() {
  const stamps: { key: string; alpha: number }[] = [];
  const image: Record<string, unknown> = {};
  for (const f of ['setOrigin', 'setVisible', 'setDepth', 'setScale', 'setBlendMode', 'setPosition', 'setTexture', 'setCrop']) image[f] = () => image;
  const target: Record<string, unknown> = {
    setOrigin: () => target, setVisible: () => target, saveTexture() {}, resize() {}, render() {},
    fill: () => { stamps.length = 0; }, stamp: (key: string, _f: unknown, _x: number, _y: number, c?: { alpha?: number }) => stamps.push({ key, alpha: c?.alpha ?? 1 }),
  };
  const p = new PaintedPool({
    renderer: { gl: { MAX: 1, MIN: 0x8007 }, addBlendMode() {}, blendModes: [] },
    add: { image: () => image, renderTexture: () => target },
    cameras: { main: { zoom: 4 } },
    textures: {
      exists: () => false,
      createCanvas: () => ({ setFilter() {}, refresh() {}, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }),
    },
  } as unknown as Phaser.Scene, 0);
  p.noPieceShade = p.noContact = p.noHerShade = true;
  return { p, stamps };
}

test('small is a post, a sign, a crate; never a house, a hut or a stall', () => {
  for (const [kind, wide] of [['rock', 19], ['sign', 55], ['crate', 41], ['barrel', 20], ['props/lantern_post', 64]] as const) expect(smallThing(kind, wide), kind).toBe(true);
  for (const [kind, wide] of [['house', 40], ['hut', 50], ['stall', 57], ['props/house_small', 60], ['well', 65]] as const) expect(smallThing(kind, wide), kind).toBe(false);
});

test('a small thing of the town is filled once: a second frame with nothing moved fills none, and a flame\'s step neither', () => {
  const { p } = pool();
  p.noPieceShade = false;
  const view = { x: 200, y: 60, width: 250, height: 180, right: 450, bottom: 240 } as Phaser.Geom.Rectangle;
  const at = { x: 18.5 * 16 + 10, y: 8.9 * 16 };
  const frame = (clock: number) => p.update(view, [{ ...at, kind: 'fire' }], { base: [0.2, 0.2, 0.3], clock, night: 1, casters: gathered([18.5, 8.5], false).filter((c) => c.key.startsWith('post')) });
  frame(0);
  const first = p.counters.steadyFill;
  expect(first).toBe(1);
  expect(p.laid.size).toBe(1);
  frame(0);
  for (let ms = 150; ms <= 1500; ms += 150) frame(ms);
  expect(p.counters.steadyFill).toBe(first);
});

test('drawn over the edge and back, an animal\'s light is laid by its share: no picture jumps', () => {
  const { p, stamps } = pool();
  const view = { x: 200, y: 100, width: 250, height: 180, right: 450, bottom: 280 } as Phaser.Geom.Rectangle;
  const light: PoolLight = { x: 300, y: 160, kind: 'lamp' };
  const laid = (y: number): number => {
    const wolf = standing('wolf', 18.5, y);
    const casters = gathered([18.5, y], false, { sprites: () => [wolf], flightGround: () => undefined }).filter((c) => c.key.startsWith('wolf'));
    p.update(view, [light], { base: [0.2, 0.2, 0.3], clock: 0, night: 1, casters });
    // the light's own box is the first stamp; its body, when it is one, the second
    expect(stamps.length).toBe(casters.length ? 2 : 1);
    return stamps[1]?.alpha ?? 0;
  };
  // as far as the lamp reaches it
  const way = out.filter((y) => y <= 11.5);
  const there = way.map(laid);
  const back = [...way].reverse().map(laid);
  expect(there[0]).toBe(0);
  // a tile and a half out, the middle of the way
  expect(there.at(-1)).toBeCloseTo(0.5, 5);
  for (let i = 1; i < there.length; i++) expect(Math.abs(there[i]! - there[i - 1]!)).toBeLessThan(0.07);
  expect([...back].reverse()).toEqual(there);
});

test('a figure takes a part of the lamp\'s light and all of the night\'s: no tint in the dark or outside the town', () => {
  const base = [0.34, 0.31, 0.41], lamp = [0.72, 0.5, 0.19];
  expect(takenTint(base, lamp, 0, 0)).toBe(0xffffff);
  expect(takenTint(base, lamp, 1, 1)).toBe(0xffffff);
  const t = takenTint(base, lamp, 1, 0);
  [t >> 16, (t >> 8) & 255, t & 255].forEach((v, c) => expect((v / 255) * (base[c]! + lamp[c]!)).toBeCloseTo(base[c]! + TOWN_TAKES * lamp[c]!, 2));
});

test('she wears no tint; with no light burning the others\' tints are taken off once, and nothing is asked after', () => {
  const calls: string[] = [];
  const tints: number[][] = [];
  const figure = (name: string) => ({
    x: 18.5 * 16, y: 8.5 * 16, displayHeight: 200, originY: 1, clearTint: () => calls.push(`${name} off`),
    setTint: (...t: number[]) => { calls.push(`${name} on`); tints.push(t); },
  });
  const world = Object.assign(Object.create(WorldScene.prototype) as { tintTown(l: readonly PoolLight[], base: readonly number[], wild: ReadonlySet<unknown>): void }, {
    player: figure('she'), night: 1, townTinted: false, townCasters: () => [figure('elder')], bodyShare: () => 0,
  });
  const wild = new Set([figure('wolf')]);
  const base = [0.34, 0.31, 0.41];
  world.tintTown([], base, wild);
  expect(calls).toEqual([]);
  world.tintTown([{ x: 18.5 * 16, y: 8.5 * 16, kind: 'fire' }], base, wild);
  expect(calls).toEqual(['elder on', 'wolf on']);
  // the feet stand by the fire, the head's end lies past its light: white there, so the night's dark is not darkened
  expect(tints[0]!.slice(0, 2)).toEqual([0xffffff, 0xffffff]);
  expect(tints[0]![2]).toBeLessThan(0xffffff);
  expect(tints[0]![3]).toBe(tints[0]![2]);
  world.tintTown([], base, wild);
  world.tintTown([], base, wild);
  // one more frame and no other: every corner white, which is no tint at all
  expect(calls).toEqual(['elder on', 'wolf on', 'elder on', 'wolf on']);
  expect(tints.slice(2).flat()).toEqual(Array(8).fill(0xffffff));
});

test('a large still thing of the town throws no shadow from a lamp; a small one, a figure and what stands outside keep theirs', () => {
  const none = new Set<unknown>();
  gathered([18.5, 8.5], false, undefined, none);
  expect([...none].map((s) => (s as { texture: { key: string } }).texture.key)).toEqual(['stall']);
  gathered([18.5, 8.5], true, undefined, none);
  expect(none.size).toBe(0);
});
