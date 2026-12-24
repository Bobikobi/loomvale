// The large stone in a figure's hands wears the colours it has on the painted land's ground (public #1671; look lead, 2026-12-23), and her clothes, drawn in the same two greys, keep theirs.
// The boxes that tell one from the other are read off the sheets as they are today: a sheet that is redrawn fails here until its boxes are read again.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import barkData from '../../game/src/painted-bark.json';
import zoneData from '../../game/src/painted-carried.json';
import { readBarkSet, recolour, type RawBarkSet } from '../../game/src/painted-bark-core';
import { carriedSheetOf, carriedTones, dressCarried, dressSheet, OVERHEAD, type CarriedZones } from '../../game/src/painted-carried-core';

const KIT = join(import.meta.dirname, '..', '..', 'content', 'kit', 'core');
const FRAME = 192;
const zones = zoneData as unknown as CarriedZones;
const load = (path: string): { px: Uint8ClampedArray; w: number; h: number } => {
  const png = PNG.sync.read(readFileSync(join(KIT, path)));
  return { px: new Uint8ClampedArray(png.data), w: png.width, h: png.height };
};
const hex = (d: Uint8ClampedArray, i: number): string => [0, 1, 2].map((k) => d[i * 4 + k]!.toString(16).padStart(2, '0')).join('');
const GREY = new Set(['8f94a8', '5d6177']);
/** The ground stone's other colours: only the human's sheets hold them, and none may stay there. */
const SHADES = new Set(['c6cad6', '9aa7b0', '6f7d8c', '4a5668', '3a3554', '333b4c', '172a52']);
const sheets = readdirSync(join(KIT, 'chars')).filter((f) => f.endsWith('.png') && carriedSheetOf(`core/base-kit:chars/${f.slice(0, -4)}`)).map((f) => f.slice(0, -4)).sort();

const stone = load('items/stone.png');
const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);
const tones = carriedTones(stone.px, recolour(stone.px, stone.w, stone.h, 'stone', set).data)!;

/** Each sheet as its boxes were read off it: the picture's own hash (its pixels), and how many grey pixels the figure keeps (her clothes; the skeleton wears none, and the human's hold no grey of the stone). */
const READ: Readonly<Record<string, readonly [string, number]>> = {
  elf_carry_back: ['2f4722ccdcfd', 2393],
  elf_carry_front: ['2b76b1de15ca', 1892],
  elf_carry_left: ['807e78a43449', 1474],
  elf_lift_back: ['d6fdde102e80', 2558],
  elf_lift_front: ['7a27bb55e4f7', 818],
  elf_lift_left: ['e013c35a509b', 828],
  human_carry_back: ['aaafab57ea9b', 0],
  human_carry_front: ['8db79bce8175', 0],
  human_carry_left: ['c8cd6cdbf202', 0],
  human_lift_back: ['9cab222489da', 0],
  human_lift_front: ['06bd3fba2176', 0],
  human_lift_left: ['871ab339eab1', 0],
  skeleton_carry_back: ['8b0823111e95', 0],
  skeleton_carry_front: ['17c81c6ed005', 0],
  skeleton_carry_left: ['cd8495936c99', 0],
  skeleton_lift_back: ['64ef2a0db687', 0],
  skeleton_lift_front: ['6b09c0a80940', 0],
  skeleton_lift_left: ['1b91e75b8ab4', 0],
};

/** The dressed sheet's own hash, taken after every frame was looked at: one pixel of her body, hair or clothes that turns brown fails here. */
const DRESSED: Readonly<Record<string, string>> = {
  elf_carry_back: 'df028c2fa577',
  elf_carry_front: 'c04a9bef3396',
  elf_carry_left: '5e17c0decb61',
  elf_lift_back: '4c1314fdf05c',
  elf_lift_front: 'a1765be0da2e',
  elf_lift_left: '96ffae970736',
  human_carry_back: 'e8cc5e998e47',
  human_carry_front: 'ca61d3ea0c43',
  human_carry_left: '8ca3195159fb',
  human_lift_back: '0dab78361ed4',
  human_lift_front: '709e175f0d7f',
  human_lift_left: 'ef58e9ffe6b0',
  skeleton_carry_back: 'daa66e14789c',
  skeleton_carry_front: '176f86411748',
  skeleton_carry_left: '96b26bd3829c',
  skeleton_lift_back: '709df5f28f50',
  skeleton_lift_front: 'df9956c17d05',
  skeleton_lift_left: '2108450ca357',
};

describe('the stone a figure lifts and carries on the painted land', () => {
  it('every lift and carry sheet of the kit is known here, and each has its boxes', () => {
    expect(sheets).toEqual(Object.keys(READ).sort());
    expect(Object.keys(zones).sort()).toEqual(sheets);
    for (const s of Object.keys(zones)) expect([1, 9]).toContain(zones[s]!.length);
  });

  for (const name of sheets) {
    it(`${name}: the stone takes the ground's colours, the clothes and the alpha stay`, () => {
      const { px, w, h } = load(`chars/${name}.png`);
      expect(createHash('sha256').update(px).digest('hex').slice(0, 12), 'the sheet was redrawn: read its boxes again (painted-carried.json)').toBe(READ[name]![0]);
      const out = dressSheet(name, px, w, h, FRAME, zones, tones);
      expect(createHash('sha256').update(out).digest('hex').slice(0, 12), 'the dressed sheet changed: look at every frame, then write its hash').toBe(DRESSED[name]);
      const land = new Set([...tones.values()].map((c) => c.toString(16).padStart(6, '0')));
      const turned = Array<number>(w / FRAME).fill(0);
      let kept = 0;
      for (let i = 0; i < w * h; i++) {
        if (out[i * 4 + 3] !== px[i * 4 + 3]) throw new Error(`alpha moved at ${i}`);
        if (px[i * 4 + 3]! < 128) continue;
        if (GREY.has(hex(out, i))) kept++;
        if (SHADES.has(hex(out, i)) && !land.has(hex(out, i))) throw new Error(`${hex(out, i)} of the kit's stone stays at ${i}`);
        if (hex(out, i) === hex(px, i)) continue;
        if (!land.has(hex(out, i))) throw new Error(`${hex(out, i)} is no colour of the ground's stone`);
        turned[Math.floor((i % w) / FRAME)]!++;
      }
      expect(kept).toBe(READ[name]![1]);
      // from behind she hides most of it
      if (name.includes('lift_back')) expect(turned.reduce((a, b) => a + b, 0)).toBeGreaterThan(1500);
      // the human's stone is the ground's own picture, smaller than the older clips' stone, and her legs hide some of it as she bends
      else for (const n of turned) expect(n).toBeGreaterThan(name.startsWith('human_') ? 450 : 700);
    });
  }

  for (const name of Object.keys(OVERHEAD)) {
    it(`${name}: over the head the stone's dark rim is brown, and nothing below it changes`, () => {
      const { px, w, h } = load(`chars/${name}.png`);
      const rows = OVERHEAD[name]!;
      expect(rows).toHaveLength(w / FRAME);
      const [plain, out] = [dressCarried(px, w, h, FRAME, zones[name]!, tones), dressCarried(px, w, h, FRAME, zones[name]!, tones, rows)];
      const rim = Array<number>(rows.length).fill(0);
      for (let i = 0; i < w * h; i++) {
        if (hex(out, i) === hex(plain, i)) continue;
        const f = Math.floor((i % w) / FRAME);
        expect(Math.floor(i / w)).toBeLessThan(rows[f]!);
        expect(Math.max(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!), 'only a dark pixel turns').toBeLessThan(100);
        expect(hex(out, i)).toBe('4c3c27');
        rim[f]!++;
      }
      rim.forEach((n, f) => (rows[f] ? expect(n).toBeGreaterThan(15) : expect(n).toBe(0)));
    });
  }

  it('a shade the ground does not hold takes the nearest tone, and no blue stays', () => {
    const px = stone.px.slice();
    for (let i = 0; i < px.length / 4; i++) if (hex(px, i) === '333b4c') px[i * 4 + 3] = 0;
    const few = carriedTones(px, recolour(stone.px, stone.w, stone.h, 'stone', set).data)!;
    expect(few.size).toBe(10);
    expect(few.get(0x333b4c)! >> 16).toBeGreaterThan(few.get(0x333b4c)! & 255);
  });

  it('names the ground\'s own colours: the two greys and the ink from light to dark, then its seven others', () => {
    const light = [...tones.values()].map((c) => (c >> 16) + ((c >> 8) & 255) + (c & 255));
    expect(light).toHaveLength(10);
    expect(light[0]!).toBeGreaterThan(light[1]!);
    expect(light[1]!).toBeGreaterThan(light[2]!);
    for (const c of tones.values()) expect(c >> 16, 'warm as the painting, not the kit\'s blue').toBeGreaterThan(c & 255);
  });
});
