/**
 * A streamed ground picture is laid by bands, one a frame, into a storage that starts empty, and stands under its name from the first. The wet ground reads its height off it once and keeps it,
 * so a picture read before its last band stayed wrong for as long as the unit was held.
 */
import { describe, expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { layerKey } from '../src/painted-stream';
import { WET_KIT, wetPiece, type WetNow, type WetUnit } from '../src/painted-wet';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const UNITS = [0, 1].map((ux) => ({ ux, uy: 0, x: ux * 1280, y: 0, w: 1280, h: 896, layers: [] }));
const [WEST, EAST] = UNITS.map((u) => layerKey(u, 'ground')) as [string, string];

/** The mount's own wet step over two units in view: what it hands the wet ground, with `laying` still under way. */
function handed(there: string[], laying: string[]): string[] {
  let now: WetNow | undefined;
  const player = { visible: false, frame: { x: 0, y: 0, cutWidth: 1, cutHeight: 1, realWidth: 1, realHeight: 1 }, scaleX: 1, scaleY: 1, originX: 0.5, originY: 1 };
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world: {
      b: { params: { day_length_ms: 1_200_000 } },
      player,
      rainTick: () => 0,
      cameras: { main: { worldView: { x: 0, y: 0, width: 640, height: 224 }, scrollX: 0, scrollY: 0 } },
      textures: { exists: (key: string) => there.includes(key) },
    },
    ground: {},
    lit: { sun: [1, 1, 1], amb: [1, 1, 1], fill: 0, shift: 0, elev: 1 },
    origin: [0, 0],
    scene: { id: 'a-land', width: 2560, height: 896, objects: [] },
    tiles: { units: UNITS },
    stream: {},
    bandJobs: new Map(laying.map((key) => [key, {}])),
    houseSeed: () => 7,
    drawnSole: () => [0, 0],
    wetKit: new Map(),
    wet: { revision: 0, step: (_land: unknown, given: WetNow) => (now = given) },
  });
  (mount as unknown as { stepWet(time: number): void }).stepWet(0);
  return now!.units().map((u: WetUnit) => u.key);
}

describe('the ground pictures the wet ground may read', () => {
  test('a whole one in view is handed over, one not there is not', () => {
    expect(handed([WEST, EAST], [])).toEqual([WEST, EAST]);
    expect(handed([WEST], [])).toEqual([WEST]);
  });

  test('one still being laid by bands waits for its last band', () => {
    expect(handed([WEST, EAST], [EAST])).toEqual([WEST]);
  });
});

describe('what lies on the wet ground', () => {
  /** A land of one piece of each kind, all on one patch of ground, and the tints they were given. */
  function land(kinds: string[]) {
    const wet = { revision: 0, dark: 0, darkAt: () => wet.dark };
    const sprites = kinds.map(() => ({ tintTopLeft: 0xffffff, sets: 0, setTint(rgb: number) { this.tintTopLeft = rgb; this.sets++; } }));
    const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
      scene: { objects: kinds.map((kind, i) => ({ i, kind, fx: 10, fy: 10, w: 20, h: 40 })), width: 1000, height: 1000 },
      sprites, wet, wetSeen: -1, wetGrass: 0, wetGrassSeen: 0, wetGrassAt: -Infinity, wetKit: new Map(), origin: [0, 0], sunWeather: 1, hold: new Set(['shadow']), meshes: new Map(), hasAlpha: () => true, shadeMass: kinds.map(() => false), coverShadeOf: () => 0.5,
    }) as unknown as { wetPiecesTint(): void; wetLies(o: unknown): void; shadeObjects(l: unknown): void };
    const rain = (dark: number): void => {
      wet.dark = dark;
      wet.revision++;
      mount.wetPiecesTint();
    };
    return { mount, sprites, rain };
  }
  const red = (rgb: number): number => (rgb >> 16) / 255;

  test('a loose stone and a fallen log darken with the ground and come back as they were; a tree and a house do not change', () => {
    const { sprites, rain } = land(['rock', 'snag', 'oak', 'house']);
    rain(1);
    expect(sprites.map((s) => red(s.tintTopLeft))).toEqual([expect.closeTo(wetPiece(1)[0], 2), expect.closeTo(wetPiece(1)[0], 2), 1, 1]);
    rain(0);
    expect(sprites.map((s) => s.tintTopLeft)).toEqual([0xffffff, 0xffffff, 0xffffff, 0xffffff]);
  });

  test('a new hour keeps the stone wet, and drying after it gives back the new hour, not the old', () => {
    const { mount, sprites, rain } = land(['rock', 'house']);
    rain(1);
    mount.shadeObjects({ sun: [0.8, 0.6, 0.5], amb: [0.5, 0.5, 0.6], elev: 1, al: 0.6, warm: [1, 1, 1], cool: 0, cover: 1 });
    const dry = sprites[1]!.tintTopLeft;
    expect(red(dry)).toBeLessThan(0.95);
    expect(red(sprites[0]!.tintTopLeft)).toBeCloseTo(red(dry) * wetPiece(1)[0], 2);
    rain(0);
    expect(sprites[0]!.tintTopLeft).toBe(dry);
  });

  test('a stone of hers set down on wet ground is wet in the next frame, and one taken away is let go', () => {
    const { mount, rain } = land([]);
    rain(1);
    let gone = (): void => {};
    const stone = { once: (_event: unknown, then: () => void) => (gone = then), x: 5, y: 5, originY: 1, displayHeight: 8, tint: 0xffffff, sets: 0, setTint(rgb: number) { this.tint = rgb; this.sets++; } };
    mount.wetLies(stone);
    mount.wetPiecesTint();
    expect(red(stone.tint)).toBeCloseTo(wetPiece(1)[0], 2);
    gone();
    rain(0);
    expect(stone.sets).toBe(1);
  });

  test("the game's own ground things are known by their picture, a recoloured copy too, and what stands is not one", () => {
    for (const key of ['core/base-kit:props/rubble', 'bark0:core/base-kit:props/rock_mossy', 'core/base-kit:items/stone', 'cut1:core/base-kit:props/log_fallen']) expect(WET_KIT.test(key), key).toBe(true);
    for (const key of ['core/base-kit:props/standing_stone', 'core/base-kit:items/stone-blade', 'core/base-kit:props/stump', 'core/base-kit:props/tree_oak']) expect(WET_KIT.test(key), key).toBe(false);
  });

  test('the grass is asked to be lit anew when the ground under it changed, at most once in eight seconds, and once more for the last change', () => {
    const { mount, sprites } = land([]);
    expect(sprites).toEqual([]);
    const wet = (mount as unknown as { wet: { revision: number } }).wet;
    const asked = (at: number): number => {
      (mount as unknown as { wetPiecesTint(time: number): void }).wetPiecesTint(at);
      return (mount as unknown as { wetGrass: number }).wetGrass;
    };
    expect(asked(1000)).toBe(0);
    wet.revision = 1;
    expect(asked(2000)).toBe(1);
    wet.revision = 2;
    expect(asked(3000)).toBe(1);
    expect(asked(10_500)).toBe(2);
    expect(asked(60_000)).toBe(2);
  });

  test('a frame in which the ground did not change tints nothing', () => {
    const { mount, sprites, rain } = land(['rock']);
    rain(0.5);
    const { sets } = sprites[0]!;
    mount.wetPiecesTint();
    rain(0.501);
    expect(sprites[0]!.sets).toBe(sets);
  });
});
