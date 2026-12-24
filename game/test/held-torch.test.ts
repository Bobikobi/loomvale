import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as Phaser from 'phaser';

import { BODY_ART_PX } from '../src/contact';
import { dropLoose, inkRubbed, torchCopy, torchFlameAt, torchOffset, torchSheetOf, untorched } from '../src/held-torch';
import { bodyOf } from '../src/kitart';
import { castFactor } from '../src/painted-scale';
import type { NormalMaps } from '../src/normal-maps';
import { rubsOf } from '../src/torch-compose';
import type { TorchAsk, TorchMade } from '../src/torch-worker';

const KIT = 'core/base-kit:chars/';

describe('the torch in her hand', () => {
  it('takes her standing and walking sheets, and no sheet of another task', () => {
    for (const s of ['human_hit_front', 'human_idle_left', 'human_jog_back', 'human_slow_walk_front', 'elf_jog_back', 'elf_hit_left', 'elf_jog_left', 'skeleton_hit_front', 'skeleton_hit_left', 'skeleton_jog_back', 'skeleton_jog_left']) expect(torchSheetOf(KIT + s)).toBeDefined();
    for (const s of ['human_carry_front', 'human_lift_front', 'human_hit_heavy_front', 'elder']) expect(torchSheetOf(KIT + s)).toBeUndefined();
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

  it('every walk of every race and view has the torch, so it never leaves the hand on the way', () => {
    for (const race of ['human', 'elf', 'skeleton']) for (const view of ['front', 'left', 'back']) expect(torchSheetOf(`${KIT}${race}_jog_${view}`), `${race} ${view}`).toBeDefined();
  });

  it('rubs one rectangle or several out of a frame', () => {
    expect(rubsOf('human_jog_front', 1)).toEqual([[44, 75, 53, 84]]);
    expect(rubsOf('skeleton_jog_left', 2).length).toBeGreaterThan(1);
    expect(rubsOf('human_jog_front', 0)).toEqual([]);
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

    it('asks the worker for the copy, lays the bytes it sends back a row of frames a step, and gives the map it made', async () => {
      stubBrowser();
      const posted: TorchAsk[] = [];
      let fake: { onmessage?: (e: { data: TorchMade }) => void } = {};
      vi.stubGlobal('Worker', class {
        constructor() {
          fake = this as typeof fake;
        }
        postMessage(a: TorchAsk) {
          posted.push(a);
        }
        terminate() {}
      });
      vi.stubGlobal('OffscreenCanvas', class {});
      vi.stubGlobal('createImageBitmap', () => undefined);
      vi.stubGlobal('location', { search: '', href: 'http://game/' });
      vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
      // the worker is made once a page: a fresh module, so the tests above (no worker in node) leave it unmade
      vi.resetModules();
      const torch = await import('../src/held-torch');
      const { textures, sprites, added } = texturesWith([W * 7, H]);
      const given: string[] = [];
      const maps = { claim: () => undefined, giveMade: (k: string) => given.push(k) } as unknown as NormalMaps;
      torch.torchAhead(textures, sprites, maps, 'skeleton');
      const ask = posted.find((a) => a.key === key)!;
      expect(ask.urls).toEqual([key, `${KIT}skeleton_hit_front`, `${KIT}skeleton_torch_front`].map((k) => `http://game/${k}.png`));
      expect(ask.maps[0]).toBe(`http://game/${key}_n.png`);
      // nothing is laid on the main thread before the bytes come back
      torch.torchPump(1000);
      expect(added.size).toBe(0);
      const n = W * 7 * H;
      fake.onmessage!({ data: { id: ask.id, key, copy: new Uint8ClampedArray(n * 4), cw: W * 7, ch: H, count: 7, alpha: new Uint8Array(n), map: new Uint8ClampedArray(n), nw: (W * 7) / 2, nh: H / 2 } });
      // while its bytes are being laid the sheet is not asked of the worker again, and a sheet shown meanwhile is laid at once, not drawn here
      const asked = posted.length;
      torch.torchAhead(textures, sprites, maps, 'skeleton');
      expect(posted.length).toBe(asked);
      expect(torch.torchCopy(textures, sprites, maps, key)).toBe(`torch:${key}`);
      for (let i = 0; i < 5; i++) torch.torchPump(1000);
      expect(posted.length).toBe(asked);
      expect([...added.keys()]).toEqual([`torch:${key}`]);
      expect(given).toEqual([`torch:${key}`]);
    });

    it('where the renderer lays bands, asks for them and lays one a step into a storage the manager gets only whole, with no second upload', async () => {
      stubBrowser();
      const posted: TorchAsk[] = [];
      let fake: { onmessage?: (e: { data: TorchMade }) => void } = {};
      vi.stubGlobal('Worker', class {
        constructor() {
          fake = this as typeof fake;
        }
        postMessage(a: TorchAsk) {
          posted.push(a);
        }
        terminate() {}
      });
      vi.stubGlobal('OffscreenCanvas', class {});
      vi.stubGlobal('createImageBitmap', () => undefined);
      vi.stubGlobal('location', { search: '', href: 'http://game/' });
      vi.resetModules();
      const torch = await import('../src/held-torch');
      const { textures, sprites } = texturesWith([W * 7, H * 2]);
      const laid: number[] = [];
      const uploads: string[] = [];
      const store = { flipY: true, pma: true, width: W * 7, height: H * 2, pixels: null as unknown, update: () => uploads.push('whole'), generateMipmap: () => undefined, destroy: () => undefined };
      const gl = { TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, texSubImage2D: (_t: number, _l: number, _x: number, y: number) => laid.push(y) };
      const renderer = { gl, glTextureUnits: { bind: () => undefined }, glWrapper: { updateTexturing: () => undefined }, createTextureFromSource: () => store };
      const glAdded = new Map<string, { source: { image?: unknown }[] }>();
      Object.assign(textures, {
        game: { renderer },
        addGLTexture: (k: string, st: typeof store) => {
          st.update(); // the filter call a new source makes in a pixel-art game
          const t = { add: () => undefined, source: [{} as { image?: unknown }] };
          glAdded.set(k, t);
          return t;
        },
      });
      const maps = { claim: () => undefined, giveMade: () => undefined } as unknown as NormalMaps;
      torch.torchAhead(textures, sprites, maps, 'skeleton');
      const ask = posted.find((a) => a.key === key)!;
      expect(ask.bands).toBe(true);
      const closed: number[] = [];
      const bitmap = (i: number) => ({ height: H, close: () => closed.push(i) }) as unknown as ImageBitmap;
      const image = bitmap(9);
      fake.onmessage!({ data: { id: ask.id, key, bands: [{ y: H, bitmap: bitmap(0) }, { y: 0, bitmap: bitmap(1) }], image, cw: W * 7, ch: H * 2, count: 14, nw: 0, nh: 0 } });
      torch.torchPump(0);
      expect(laid).toEqual([H]);
      expect(glAdded.size).toBe(0);
      torch.torchPump(0);
      expect(laid).toEqual([H, 0]);
      expect(glAdded.get(`torch:${key}`)?.source[0]!.image).toBe(image);
      expect(uploads).toEqual([]);
      torch.torchPump(0); // the step after the join ends the generator: what it did not lay is closed
      expect(closed.sort()).toEqual([0, 0, 1, 1]);
      expect(store.pixels).toBeDefined();
      const asked = posted.length;
      expect(torch.torchCopy(textures, sprites, maps, key)).toBe(`torch:${key}`);
      expect(posted.length).toBe(asked);
    });
    it('a band that throws frees the storage and the whole picture, and the manager gets no copy', async () => {
      stubBrowser();
      const posted: TorchAsk[] = [];
      let fake: { onmessage?: (e: { data: TorchMade }) => void } = {};
      vi.stubGlobal('Worker', class {
        constructor() {
          fake = this as typeof fake;
        }
        postMessage(a: TorchAsk) {
          posted.push(a);
        }
        terminate() {}
      });
      vi.stubGlobal('OffscreenCanvas', class {});
      vi.stubGlobal('createImageBitmap', () => undefined);
      vi.stubGlobal('location', { search: '', href: 'http://game/' });
      vi.resetModules();
      const torch = await import('../src/held-torch');
      const { textures, sprites } = texturesWith([W * 7, H * 2]);
      const destroyed: number[] = [];
      const uploads: string[] = [];
      const store = { flipY: true, pma: true, width: W * 7, height: H * 2, pixels: null as unknown, update: () => uploads.push('whole'), generateMipmap: () => undefined, destroy: () => void destroyed.push(1) };
      const gl = { TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, texSubImage2D: () => {
          throw new Error('lost');
        } };
      const renderer = { gl, glTextureUnits: { bind: () => undefined }, glWrapper: { updateTexturing: () => undefined }, createTextureFromSource: () => store };
      const glAdded = new Map<string, { source: { image?: unknown }[] }>();
      Object.assign(textures, {
        game: { renderer },
        addGLTexture: (k: string, st: typeof store) => {
          st.update(); // the filter call a new source makes in a pixel-art game
          const t = { add: () => undefined, source: [{} as { image?: unknown }] };
          glAdded.set(k, t);
          return t;
        },
      });
      const maps = { claim: () => undefined, giveMade: () => undefined } as unknown as NormalMaps;
      torch.torchAhead(textures, sprites, maps, 'skeleton');
      const ask = posted.find((a) => a.key === key)!;
      expect(ask.bands).toBe(true);
      const closed: number[] = [];
      const bitmap = (i: number) => ({ height: H, close: () => closed.push(i) }) as unknown as ImageBitmap;
      const image = bitmap(9);
      fake.onmessage!({ data: { id: ask.id, key, bands: [{ y: H, bitmap: bitmap(0) }, { y: 0, bitmap: bitmap(1) }], image, cw: W * 7, ch: H * 2, count: 14, nw: 0, nh: 0 } });
      try {
        torch.torchPump(0);
      } catch {
        // the pump may let the error out
      }
      expect(glAdded.size).toBe(0);
      expect(destroyed).toEqual([1]);
      expect(closed.sort()).toEqual([0, 1, 9]);
    });

  });
});
