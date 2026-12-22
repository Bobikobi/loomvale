/**
 * A picture that is a light says so as data: its lamp (`emitters` on its kit entry) and its emissive mask (`<name>_e.png`). The game reads the data, never the sprite's name.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PNG } from 'pngjs';
import { beforeAll, describe, expect, test } from 'vitest';

import { assemble } from '../../tools/src/assemble';
import { emissiveFileOf, emissiveMask, emitterProblem, glowOf, maskProblem } from '../../tools/src/kit/emissive';
import { kitsOf } from '../../tools/src/kit/normals-cli';
import { CONTENT_DIR, loadAll } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { app } from '../src/app';
import { lampPoint, lampsOf, selfLit } from '../src/kitart';
import { maskBits } from '../src/normal-maps';

/** The camp fire's three frames, the lamp post, the three stone fire bowls, the three races' torch flames (human 14, elf 13, skeleton 18: the flame a held torch shows, its own mask beside it; track #1204), and the town fire's base and flames. */
const LIT = ['props/campfire_lit', 'props/campfire_lit_b', 'props/campfire_lit_c', 'props/flame_licking_a', 'props/flame_licking_b', 'props/flame_licking_c', 'props/lantern_post', 'props/lantern_post_stone', 'props/lantern_post_stone_b', 'props/lantern_post_stone_c', 'props/torch_flame_13', 'props/torch_flame_14', 'props/torch_flame_18', 'props/town_fire_low_base'];
const ref = (name: string) => `core/base-kit:${name}`;
/** The core kit's own: a creator's kit may add lamps and masks of its own, which `pnpm check` holds to the same rules. */
const core = (r: string) => r.startsWith('core/base-kit:');

/** Every sprite of every kit that has a mask of its own beside it. */
const masked = kitsOf().flatMap((kit) => {
  const files = new Set(Object.values(kit.sprites).map((s) => s.file));
  return Object.entries(kit.sprites)
    .filter(([, s]) => !files.has(emissiveFileOf(s.file)) && existsSync(join(kit.dir, emissiveFileOf(s.file))))
    .map(([name, s]) => ({ kit: kit.id, name, picture: join(kit.dir, s.file), mask: join(kit.dir, emissiveFileOf(s.file)) }));
});

beforeAll(() => {
  app.bundle = assemble(loadAll().files).bundle!;
});

describe('the emissive masks', () => {
  test('the camp fire\'s three frames, the lamp post, the three stone bowls, the torch flames and the town fire\'s base and flames have one', () => {
    expect(masked.filter((m) => m.kit === 'core/base-kit').map((m) => m.name).sort()).toEqual(LIT);
  });

  test.each(masked)('$name: its mask is the pixels its picture draws in the fire ramp, pixel for pixel', ({ picture, mask }) => {
    const src = readPng(picture);
    const got = readPng(mask);
    expect([got.width, got.height]).toEqual([src.width, src.height]);
    expect(Buffer.compare(got.data, emissiveMask(src).data)).toBe(0);
    expect(maskBits(got.data, src.width * src.height)).toEqual(glowOf(src.data, src.width * src.height));
  });

  test('only the pixels drawn in the fire ramp are lit, and the camp fire\'s flame is among them', () => {
    const rgba = new Uint8ClampedArray([0xf8, 0xde, 0x62, 255, 0x8f, 0x94, 0xa8, 255, 0xf8, 0xde, 0x62, 0]);
    expect([...glowOf(rgba, 3)]).toEqual([1, 0, 0]);
    const png = readPng(join(CONTENT_DIR, 'kit', 'core', 'props', 'campfire_lit.png'));
    const g = glowOf(png.data, png.width * png.height);
    const n = g.reduce((a, b) => a + b, 0);
    // the flame is about a hundred pixels in the middle (the ring is 51 art px wide since #1553); the stones round it are none of them
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(800);
    for (let x = 0; x < png.width; x++) expect(g[(png.height >> 1) * png.width + x] && (x < 8 || x >= png.width - 8)).toBeFalsy();
  });
});

describe('pnpm check holds a creator\'s light to the same rules', () => {
  const picture = () => readPng(join(CONTENT_DIR, 'kit', 'core', 'props', 'lantern_post.png'));

  test('a mask is the picture\'s own glowing pixels, beside a piece that is lit by its map', () => {
    const src = picture();
    expect(maskProblem(src, emissiveMask(src), 'props/torch', true)).toBeUndefined();
    expect(maskProblem(src, emissiveMask(src), 'items/torch', false)).toContain('nothing reads');
    const stale = emissiveMask(src);
    stale.data.fill(255, 0, 4);
    expect(maskProblem(src, stale, 'props/torch', true)).toContain('pnpm kit:emissive props/torch');
    const dark = { width: src.width, height: src.height, data: Buffer.alloc(src.width * src.height * 4) } as PNG;
    expect(maskProblem(dark, emissiveMask(dark), 'props/torch', true)).toContain('no pixel in the fire ramp');
  });

  test('a light point lies in its frame, at or above its foot', () => {
    const frame = { w: 64, h: 192 };
    expect(emitterProblem({ row: 'lamp', at: [63, 39], foot: 192 }, frame)).toBeUndefined();
    for (const bad of [{ at: [64, 39], foot: 192 }, { at: [32, 192], foot: 192 }, { at: [32, 100], foot: 99 }, { at: [32, 39], foot: 193 }]) expect(emitterProblem({ row: 'lamp', ...bad }, frame), JSON.stringify(bad)).toContain('lamp');
  });
});

describe('the game reads the data', () => {
  test('the bundle marks those emissive and no other sprite', () => {
    expect(Object.keys(app.bundle!.sprites).filter((r) => core(r) && selfLit(r)).sort()).toEqual(LIT.map(ref));
    expect(selfLit(`${ref('props/lantern_post')}~mask`)).toBe(true);
  });

  test('the lamp post and the stone bowls alone draw a lamp: its foot on the ground, its light in the middle of the lit glass', () => {
    expect(Object.keys(app.bundle!.sprites).filter((r) => core(r) && lampsOf(r).length > 0).sort()).toEqual(['props/lantern_post', 'props/lantern_post_stone', 'props/lantern_post_stone_b', 'props/lantern_post_stone_c'].map(ref));
    const lamp = lampsOf(ref('props/lantern_post'))[0]!;
    const frame = app.bundle!.sprites[ref('props/lantern_post')]!;
    expect(lampPoint(lamp, frame, 100, 200)).toEqual({ x: 100, y: 200, head: (192 - 39) / 4 });
    expect(lampPoint(lamp, frame, 100, 200, true)).toEqual(lampPoint(lamp, frame, 100, 200));
    // the glass is the first run of lit rows from the top of the post's mask
    const mask = readPng(masked.find((m) => m.name === 'props/lantern_post')!.mask);
    const rows = Array.from({ length: mask.height }, (_, y) => maskBits(mask.data.subarray(y * mask.width * 4, (y + 1) * mask.width * 4), mask.width).includes(1));
    const top = rows.indexOf(true);
    const bottom = rows.indexOf(false, top) - 1;
    expect(lamp.at[1]).toBe(Math.round((top + bottom) / 2));
  });

  test('on a painted land, which shows the post 78 art px tall, the light stands where the game lit it when it named the post: 4 units under its top', () => {
    const lamp = lampsOf(ref('props/lantern_post'))[0]!;
    const frame = app.bundle!.sprites[ref('props/lantern_post')]!;
    const shown = { ...frame, density: (frame.density * frame.h) / 78 };
    expect(lampPoint(lamp, shown, 0, 0).head).toBeCloseTo(shown.h / shown.density - 4, 1);
  });

  test('a lamp off the middle of its frame is mirrored with its picture, and a foot over the bottom edge lifts the pool', () => {
    const frame = { w: 64, h: 128, density: 4 };
    const lamp = { at: [48, 16] as const, foot: 120 };
    expect(lampPoint(lamp, frame, 100, 200)).toEqual({ x: 104, y: 198, head: 26 });
    expect(lampPoint(lamp, frame, 100, 200, true).x).toBe(96);
  });

  test('no light is told by a sprite\'s name in the game\'s code', () => {
    const src = join(__dirname, '..', 'src');
    for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))) {
      expect(readFileSync(join(src, f), 'utf8'), f).not.toMatch(/SELF_LIT|LAMP_POST|=== 'lantern_post'/);
    }
  });
});
