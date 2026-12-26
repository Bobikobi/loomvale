import { describe, expect, test } from 'vitest';

import { readPng } from '../../tools/src/pngcache';
import { SKIN_FLAG, isElfSheet, notSkin, skinSteps } from '../src/elf-skin';
import { coloursOf } from '../src/sheet-colours';

const COLOURS: Record<string, readonly [number, number, number]> = { g: [237, 168, 58], s: [246, 160, 127], t: [158, 107, 60], c: [143, 148, 168], i: [27, 26, 46] };

/** The marks of frames drawn in letters (g gold, s skin, t the tan that shades skin and hair alike, c cloth, i ink, . nothing), side by side: '#' where a pixel is skin. */
function marks(frames: readonly (readonly string[])[]): { out: string[]; steps: number } {
  const fw = frames[0]![0]!.length;
  const fh = frames[0]!.length;
  const aw = fw * frames.length;
  const rows = Array.from({ length: fh }, (_, y) => frames.map((f) => f[y]!).join(''));
  const alpha = Uint8Array.from([...rows.join('')].map((l) => (l === '.' ? 0 : 255)));
  const rgba = [...rows.join('')].flatMap((l) => [...(COLOURS[l] ?? [0, 0, 0]), l === '.' ? 0 : 255]);
  const it = skinSteps(coloursOf(rgba, aw * fh)!, alpha, aw, fh, fw, fh);
  for (let steps = 0; ; steps++) {
    const r = it.next();
    if (r.done) return { steps, out: Array.from({ length: fh }, (_, y) => Array.from(r.value.subarray(y * aw, (y + 1) * aw), (v) => (v === SKIN_FLAG ? '#' : v ? '?' : '.')).join('')) };
  }
}

const FRONT = ['.gggggg.', '.gggggg.', '.gssssg.', '.gssssg.', '..cccc..', '..ssss..', '..sggs..', '..ssss..', '..i..i..'];

describe('the bare skin of an elf sheet', () => {
  test('is the skin colours and the gold away from the hair; hair, cloth and ink are not', () => {
    expect(marks([FRONT]).out).toEqual(['........', '........', '..####..', '..####..', '........', '..####..', '..####..', '..####..', '........']);
  });
  test('finds the hair in each frame by itself, one step a frame', () => {
    const turned = [...FRONT].reverse();
    const both = marks([FRONT, turned]);
    expect(both.steps).toBe(2);
    expect(both.out).toEqual(marks([FRONT]).out.map((l, y) => l + marks([turned]).out[y]!));
    expect(both.out[2]).toBe('..####....####..');
  });
  test('leaves the hair its own tan lights, and the skin its tan shades', () => {
    const lit = ['ggggggggg', 'ggggtgggg', 'ggggggggg', 'ggggggggg', '.........', 'sssssssss', 'sssstssss', 'sssssssss'];
    expect(marks([lit]).out).toEqual(['.........', '.........', '.........', '.........', '.........', '#########', '#########', '#########']);
  });
  test('leaves a lock that flies free of the hair dark, and lights gold of the same size among the skin', () => {
    const wide = (l: string, n: number): string[] => Array.from({ length: n }, () => l);
    // the hair, a gap, and beside it a lock of 42 pixels in the hair's rows; below, the skin with a gold patch that skin runs along
    const flying = [...wide('gggggggggggg.gggggg', 7), ...wide('...................', 1), ...wide('ssssssssssssssggsss', 14)];
    const out = marks([flying]).out;
    expect(out.slice(0, 7).join('')).not.toContain('#');
    expect(out.slice(8).join('')).not.toContain('.');
  });
  test('is read on an elf sheet alone', () => {
    expect(['core/chars/elf_idle_front', 'elf_left', 'core/chars/human_idle_front', 'core/props/shelf_top'].map(isElfSheet)).toEqual([true, true, false, false]);
  });
  /** The marks of a real sheet's first frames, and its picture. */
  function sheet(name: string): { skin: Uint8Array; data: Uint8Array | Uint8ClampedArray | Buffer; aw: number; ah: number } {
    const { width: aw, height: ah, data } = readPng(new URL(`../../content/kit/core/chars/${name}.png`, import.meta.url).pathname);
    const alpha = Uint8Array.from({ length: aw * ah }, (_, k) => data[k * 4 + 3]!);
    const it = skinSteps(coloursOf(data, aw * ah)!, alpha, aw, ah, 128, 128, notSkin(`core/base-kit:chars/${name}`));
    let r = it.next();
    while (!r.done) r = it.next();
    return { skin: r.value, data, aw, ah };
  }
  test("leaves the shovel dark on the digging sheets, and the legs' skin lit", () => {
    for (const name of ['elf_dig_left', 'elf_dig_front', 'elf_dig_back']) {
      const { skin, data } = sheet(name);
      let wood = 0;
      let lit = 0;
      for (let k = 0; k < skin.length; k++) {
        if (!skin[k]) continue;
        lit++;
        if (data[k * 4] === 0x9e && data[k * 4 + 1] === 0x6b && data[k * 4 + 2] === 0x3c) wood++;
      }
      expect(wood).toBe(0);
      expect(lit / (skin.length / 128 ** 2)).toBeGreaterThan(200);
    }
  });
  test("leaves the reed-walker's straw hat dark, and the skin under it lit", () => {
    for (const name of ['elf_reed-walker_down', 'elf_reed-walker_left']) {
      const { skin, data, aw } = sheet(name);
      let top = 0;
      while (!Array.from({ length: 128 }, (_, x) => data[(top * aw + x) * 4 + 3]!).some((a) => a > 127)) top++;
      const lit = (from: number, to: number): number => {
        let n = 0;
        for (let y = from; y < to; y++) for (let x = 0; x < 128; x++) if (skin[y * aw + x]) n++;
        return n;
      };
      expect(lit(top, top + 13)).toBe(0);
      expect(lit(top + 15, 128)).toBeGreaterThan(200);
    }
  });
  test('leaves the front sheet its hair and its cloth, and takes its legs and its face', () => {
    const png = readPng(new URL('../../content/kit/core/chars/elf_idle_front.png', import.meta.url).pathname);
    const { width: aw, height: ah, data } = png;
    const alpha = Uint8Array.from({ length: aw * ah }, (_, k) => data[k * 4 + 3]!);
    const it = skinSteps(coloursOf(data, aw * ah)!, alpha, aw, ah, 128, 128);
    let r = it.next();
    while (!r.done) r = it.next();
    const skin = r.value;
    // shares of a band of the first frame's figure (rows 22 to 117): the crown, the thighs to the feet
    const share = (from: number, to: number) => {
      let n = 0;
      let all = 0;
      for (let y = from; y < to; y++)
        for (let x = 0; x < 128; x++) {
          if (alpha[y * aw + x]! < 128) continue;
          all++;
          if (skin[y * aw + x]) n++;
        }
      return n / all;
    };
    expect(share(22, 31)).toBeLessThan(0.1);
    expect(share(80, 112)).toBeGreaterThan(0.6);
  });
});
