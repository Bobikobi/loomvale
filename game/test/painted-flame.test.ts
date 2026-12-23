/**
 * A tended fire burning full or steady shows the pack's camp-fire loop in place of the kit's sprite (world.ts `campfireFlame`), and the loop's sheet
 * carries the effects' `fx-` prefix, which the painted page cuts (`hideAir`): the valley's hearth burned with no flame at all. Held here through both
 * real ends, the layer that makes the loop and the mount that cuts.
 */
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedMount } = await import('../src/painted');
const { EffectLayer } = await import('../src/effect-layer');

function fakeSprite(key: string) {
  const s = {
    texture: { key },
    visible: true,
    setOrigin: () => s,
    setScale: () => s,
    setDepth: () => s,
    setVisible: (v: boolean) => ((s.visible = v), s),
  };
  return s;
}

describe('the painted valley\'s cut', () => {
  test('a burning hearth\'s flame loop stays visible, while a 16 px spark beside it is cut', () => {
    const scene = { textures: { exists: () => true }, add: { sprite: (_x: number, _y: number, key: string) => fakeSprite(key) } };
    const loop = new EffectLayer(scene as never, 9800, 16).make('campfire', 216, 64, 64) as unknown as ReturnType<typeof fakeSprite>;
    expect(loop.texture.key).toBe('fx-pvfx-campfire');
    const spark = fakeSprite('fx-spark');
    const mount = Object.assign(Object.create(PaintedMount.prototype) as object, { world: { children: { list: [loop, spark] } } });
    (mount as unknown as { hideAir(): void }).hideAir();
    expect([loop.visible, spark.visible]).toEqual([true, false]);
  });
});

const { cutFrame } = await import('../src/flame-over');

describe('the flame over the night\'s pool', () => {
  test('keeps its own pixels and loses those a thing stands before', () => {
    // a 4 x 2 frame at art (0, 0); a cover over its right half, one art px to a world px
    const frame = new Uint8ClampedArray(4 * 2 * 4).fill(255);
    const cover = { view: { bx: 2, by: 0, bw: 2, bh: 2, cutX: 0, cutY: 0, cutW: 2, cutH: 2, flipX: false }, alpha: new Uint8Array(4).fill(255), aw: 2, ah: 2 };
    const out = cutFrame(frame, 4, 2, [cover], 0, 0, 1);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((k) => out[k * 4 + 3])).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);
    expect([...cutFrame(frame, 4, 2, [], 0, 0, 1)]).toEqual([...frame]);
  });

  test('in a painted ring loses its logs under the stones and keeps its flame before them', () => {
    // the same frame and cover, the cover standing before the logs alone (the frame's second row)
    const frame = new Uint8ClampedArray(4 * 2 * 4).fill(255);
    const stones = { view: { bx: 2, by: 0, bw: 2, bh: 2, cutX: 0, cutY: 0, cutW: 2, cutH: 2, flipX: false }, alpha: new Uint8Array(4).fill(255), aw: 2, ah: 2 };
    const out = cutFrame(frame, 4, 2, [], 0, 0, 1, { row: 1, covers: [stones] });
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((k) => out[k * 4 + 3])).toEqual([255, 255, 255, 255, 255, 255, 0, 0]);
  });
});

const { WorldScene } = await import('../src/scenes/world');
const { SignBoards } = await import('../src/sign-boards');
const Phaser = await import('phaser');

describe('a flame before a lamp\'s post', () => {
  test('is no cover of it: its frames would light the post again each time, over the pool\'s budget, and the lamp blinked', () => {
    const thing = (key: string) => ({ x: 208, y: 64, depth: 64, alpha: 1, visible: true, active: true, rotation: 0, blendMode: Phaser.BlendModes.NORMAL, texture: { key }, frame: {}, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, flipX: false });
    const post = { x: 208, y: 62 };
    const rec = (o: unknown) => ({ o, epoch: -1, ok: false, d: 0, laidOn: undefined, spr: undefined, bx: 0, by: 0, bw: 0, bh: 0 });
    const list = [rec(thing('fx-pvfx-campfire')), rec(thing('a-bush'))];
    const scene = Object.assign(Object.create(WorldScene.prototype) as object, { time: { now: 0 }, signBoards: new SignBoards(), coverMade: new WeakMap(), coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, touched: 0, checkedNear: 0, nearRead: 0, scanned: 0, relists: 0, same: 0, sameKey: 0, listed: 0 }, coverNear: new Map([[post, { x: post.x, y: post.y, at: 0, list }]]), frameAlpha: { of: () => ({ alpha: new Uint8Array(1), w: 1, h: 1 }) } });
    const covers = (WorldScene.prototype as unknown as { coversOf(this: unknown, p: unknown, b: unknown, from: number): { key: string }[] }).coversOf.call(scene, post, { x: 200, y: 40, right: 216, bottom: 64 }, 40);
    expect(covers.map((c) => c.key.split('#')[0])).toEqual(['a-bush']);
  });
});
