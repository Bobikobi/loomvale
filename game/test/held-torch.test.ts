import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Phaser from 'phaser';

import { BODY_ART_PX } from '../src/contact';
import { dropLoose, inkRubbed, torchCopy, torchFlameAt, torchOffset, torchSheetOf, untorched } from '../src/held-torch';
import { bodyOf } from '../src/kitart';
import { castFactor } from '../src/painted-scale';
import type { NormalMaps } from '../src/normal-maps';

const KIT = 'core/base-kit:chars/';

describe('the torch in her hand', () => {
  it('takes her standing and walking sheets, and no sheet of another task or of a view with no patch', () => {
    for (const s of ['human_hit_front', 'human_idle_left', 'human_jog_back', 'human_slow_walk_front', 'elf_jog_back', 'skeleton_hit_front']) expect(torchSheetOf(KIT + s)).toBeDefined();
    for (const s of ['human_carry_front', 'human_lift_front', 'human_hit_heavy_front', 'elf_hit_left', 'skeleton_hit_back', 'elder']) expect(torchSheetOf(KIT + s)).toBeUndefined();
  });

  it('holds the stand through a fidget that turns the body', () => {
    expect(torchSheetOf(`${KIT}human_idle_front_v2`)?.still).toBe(true);
    expect(torchSheetOf(`${KIT}human_idle_front`)?.still).toBe(false);
  });

  it('moves the patch and its flame together with the head, on a copy as on its sheet', () => {
    const stand = torchFlameAt(`${KIT}human_hit_front`, 0)!;
    const [dx, dy] = torchOffset('human_jog_front', 2);
    expect(torchFlameAt(`torch:${KIT}human_jog_front`, 2)).toEqual({ flame: 'core/base-kit:props/torch_flame_14', x: stand.x + dx, y: stand.y + dy });
    expect(untorched(`torch:${KIT}human_jog_front`)).toBe(`${KIT}human_jog_front`);
  });

  it('inks the edge a rub cut, and no pixel away from it', () => {
    const w = 6;
    const rgba = new Uint8ClampedArray(w * w * 4).fill(200);
    for (let y = 0; y < w; y++) rgba[(y * w + 0) * 4 + 3] = 0;
    inkRubbed(rgba, w, w, [0, 2, 0, 3]);
    const red = (x: number, y: number) => rgba[(y * w + x) * 4];
    expect([red(1, 2), red(1, 3), red(3, 2)]).toEqual([27, 27, 200]);
  });

  it('drops what the box cut loose and keeps what is joined to a big enough piece', () => {
    const w = 8;
    const rgba = new Uint8ClampedArray(w * w * 4);
    const set = (x: number, y: number) => (rgba[(y * w + x) * 4 + 3] = 255);
    for (let x = 0; x < w; x++) set(x, 0);
    set(3, 1);
    set(6, 5);
    dropLoose(rgba, w, w, 4);
    expect([rgba[3 * 4 + 3], rgba[(w + 3) * 4 + 3], rgba[(5 * w + 6) * 4 + 3]]).toEqual([255, 255, 0]);
  });

  it('stands as the body of the sheet it was made from, so her feet keep their place when the torch copy takes over', () => {
    const fig = `${KIT}human_hit_front`;
    castFactor.set(fig, 1);
    try {
      expect(bodyOf(`torch:${fig}`)).toBe(BODY_ART_PX);
      expect(bodyOf(fig)).toBe(BODY_ART_PX);
    } finally {
      castFactor.delete(fig);
    }
  });

  describe('a copy is made only from whole pictures', () => {
    afterEach(() => vi.unstubAllGlobals());

    // a canvas that draws nothing and a picture that never arrives: enough to run the copy's steps outside a browser
    const stubBrowser = () => {
      const canvas = () => {
        const c = { width: 0, height: 0, getContext: () => ctx };
        const ctx = new Proxy({ canvas: c, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) } as Record<string, unknown>, {
          get: (t, k: string) => t[k] ?? (() => undefined),
        });
        return c;
      };
      vi.stubGlobal('document', { createElement: canvas });
      vi.stubGlobal('Image', class { decode = () => Promise.resolve(); });
    };

    const W = 128;
    const H = 128;
    const key = `${KIT}skeleton_idle_front`;
    const normals = { claim: () => undefined } as unknown as NormalMaps;
    // the sheet under `key` shows a picture of `size`, every other sheet a whole one; a fresh sprite table each time, as a made copy is written into it
    const texturesWith = (size: [number, number]) => {
      const sprites = Object.fromEntries([key, `${KIT}skeleton_hit_front`, `${KIT}skeleton_torch_front`].map((k) => [k, { url: `${k}.png`, w: W, h: H }]));
      const added = new Map<string, unknown>();
      const textures = {
        exists: (k: string) => k in sprites || added.has(k),
        get: (k: string) => ({ getSourceImage: () => (k === key ? { width: size[0], height: size[1] } : { width: W * 7, height: H }) }),
        addCanvas: (k: string, c: unknown) => {
          added.set(k, c);
          return { add: () => undefined };
        },
      };
      return { textures: textures as unknown as Phaser.Textures.TextureManager, sprites, added };
    };

    it('makes no copy, and keeps none, from the 32 x 32 stand-in of a sheet still loading', () => {
      stubBrowser();
      const { textures, sprites, added } = texturesWith([32, 32]);
      expect(torchCopy(textures, sprites, normals, key)).toBeUndefined();
      expect(added.size).toBe(0);
    });

    it('makes the copy once the sheet holds a whole frame', () => {
      stubBrowser();
      const { textures, sprites, added } = texturesWith([W * 7, H]);
      expect(torchCopy(textures, sprites, normals, key)).toBe(`torch:${key}`);
      expect([...added.keys()]).toEqual([`torch:${key}`]);
    });
  });
});
