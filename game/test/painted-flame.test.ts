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
const { wholeLightMaps } = await import('../src/normal-maps');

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

describe('the flame under the night\'s pool', () => {
  test('is a light all over: every opaque pixel shows as drawn, a clear one is nothing', () => {
    const maps = wholeLightMaps(new Uint8ClampedArray([255, 190, 60, 255, 0, 0, 0, 0]), 2, 1);
    expect([...maps.glow!]).toEqual([1, 0]);
    expect([...maps.alpha]).toEqual([255, 0]);
    expect([maps.aw, maps.ah, maps.nw, maps.nh]).toEqual([2, 1, 1, 1]);
  });
});
