import { afterEach, describe, expect, test, vi } from 'vitest';

import { ELF_LIGHT, ELF_OUT, ELF_STEPS, elfShine, elfWhole } from '../src/elf-light';
import { SKIN_FLAG } from '../src/elf-skin';
import { FLAME_LEVELS, PAINTED_LIGHTS, lampOf, lightDepth, lightNow } from '../src/light';
import { NormalMaps } from '../src/normal-maps';

describe("the elf's own light", () => {
  test('is steady: its radius and strength are the same at every flame level', () => {
    for (let l = -FLAME_LEVELS; l <= FLAME_LEVELS; l++) expect(lightNow(PAINTED_LIGHTS.elf, l)).toEqual(lightNow(PAINTED_LIGHTS.elf, 0));
  });
  test('is narrower than a torch, and under half as strong', () => {
    const luma = (kind: 'elf' | 'torch', share = 1): number => {
      const c = lampOf(kind, true);
      return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) * PAINTED_LIGHTS[kind].strength * share;
    };
    expect(PAINTED_LIGHTS.elf.reach).toBeLessThanOrEqual(0.8 * PAINTED_LIGHTS.torch.reach);
    expect(luma('elf', ELF_LIGHT)).toBeLessThan(luma('torch') / 2);
  });
  test('is nothing by day and its own share at night', () => {
    expect(lightDepth({ kind: 'elf', held: true, share: ELF_LIGHT }, 0)).toBe(0);
    expect(lightDepth({ kind: 'elf', held: true, share: ELF_LIGHT }, 1)).toBeCloseTo(ELF_LIGHT, 9);
  });
  test('the body shines as far as the night has come, and not at all while the sun is up', () => {
    expect([elfShine(1, 0), elfShine(1, 0.5), elfShine(1, 1), elfShine(0.5, 0.5), elfShine(0, 1)]).toEqual([0, 0.5, 1, 0.25, 0]);
  });
  test('goes out as another light comes up, in few steps, and never comes and goes on one spot', () => {
    expect([0, ELF_OUT / 2, ELF_OUT, 1, 1.4].map((l) => elfWhole(l))).toEqual([1, 0.5, 0, 0, 0]);
    expect(new Set(Array.from({ length: 4001 }, (_, i) => elfWhole((i / 4000) * ELF_OUT))).size).toBe(ELF_STEPS + 1);
    const edge = ELF_OUT * (1 - 1 / ELF_STEPS);
    expect([elfWhole(edge), elfWhole(edge, true)]).toEqual([1 / ELF_STEPS, 0]);
  });
});

describe("an elf's sheet in the page", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** A sheet of `n` frames 16 x 16, all bare skin, shown whole at once under `key`; every look at the clock is `ms` later. */
  function shown(key: string, n: number, skins: boolean, ms: number): NormalMaps {
    const [w, h] = [16 * n, 16];
    const data = new Uint8ClampedArray(w * h * 4);
    for (let k = 0; k < w * h; k++) data.set([246, 160, 127, 255], k * 4);
    const ctx = { drawImage: () => undefined, getImageData: (x: number, y: number, cw: number, ch: number) => ({ data: data.slice((y * w + x) * 4, (y * w + x) * 4 + cw * ch * 4), width: cw, height: ch }) };
    vi.stubGlobal('ImageData', class {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += ms));
    const sheet = { width: w, height: h };
    const textures = { exists: () => true, get: () => ({ getSourceImage: () => sheet, setDataSource: () => undefined }) };
    const maps = new NormalMaps(textures as never, { [key]: { url: `${key}.png`, w: 16, h: 16, normal: true } });
    maps.skins = skins;
    maps.give(key, sheet as never);
    return maps;
  }

  test('shows at once without its skin, which comes a few frames later on the same maps', () => {
    const n = shown('core/base-kit:chars/elf_idle_front', 6, true, 0.6);
    const maps = n.of('core/base-kit:chars/elf_idle_front')!;
    expect(maps.skin).toBeUndefined();
    let frames = 0;
    for (; !maps.skin && frames < 50; frames++) n.pump(2);
    expect(frames).toBeGreaterThan(2);
    expect(frames).toBeLessThan(10);
    expect(n.of('core/base-kit:chars/elf_idle_front')).toBe(maps);
    expect(maps.skin!.every((v) => v === SKIN_FLAG)).toBe(true);
  });
  test('is read for skin when the player turns out to be an elf after it came', () => {
    const n = shown('core/base-kit:chars/elf_idle_front', 2, false, 0.1);
    n.skins = true;
    for (let i = 0; i < 20; i++) n.pump(2);
    expect(n.of('core/base-kit:chars/elf_idle_front')!.skin).toBeDefined();
  });
  test('is not read for skin while the player is no elf, nor is any other sheet', () => {
    for (const [key, skins] of [['core/base-kit:chars/elf_idle_front', false], ['core/base-kit:chars/human_idle_front', true]] as const) {
      const n = shown(key, 2, skins, 0.1);
      for (let i = 0; i < 20; i++) n.pump(2);
      expect(n.of(key)!.skin).toBeUndefined();
    }
  });
});
