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
import { carriedSheetOf, carriedTones, dressCarried, type CarriedZones } from '../../game/src/painted-carried-core';

const KIT = join(import.meta.dirname, '..', '..', 'content', 'kit', 'core');
const FRAME = 192;
const zones = zoneData as unknown as CarriedZones;
const load = (path: string): { px: Uint8ClampedArray; w: number; h: number } => {
  const png = PNG.sync.read(readFileSync(join(KIT, path)));
  return { px: new Uint8ClampedArray(png.data), w: png.width, h: png.height };
};
const hex = (d: Uint8ClampedArray, i: number): string => [0, 1, 2].map((k) => d[i * 4 + k]!.toString(16).padStart(2, '0')).join('');
const GREY = new Set(['8f94a8', '5d6177']);
const sheets = readdirSync(join(KIT, 'chars')).filter((f) => f.endsWith('.png') && carriedSheetOf(`core/base-kit:chars/${f.slice(0, -4)}`)).map((f) => f.slice(0, -4)).sort();

const stone = load('items/stone.png');
const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);
const tones = carriedTones(stone.px, recolour(stone.px, stone.w, stone.h, 'stone', set).data)!;

/** Each sheet as its boxes were read off it: the picture's own hash (its pixels), and how many grey pixels the figure keeps (her clothes; the skeleton wears none). */
const READ: Readonly<Record<string, readonly [string, number]>> = {
  elf_carry_back: ['2f4722ccdcfd', 2393],
  elf_carry_front: ['2b76b1de15ca', 1892],
  elf_carry_left: ['807e78a43449', 1474],
  elf_lift_back: ['d6fdde102e80', 2558],
  elf_lift_front: ['7a27bb55e4f7', 818],
  elf_lift_left: ['e013c35a509b', 828],
  human_carry_back: ['94bb292b8d3e', 2311],
  human_carry_front: ['9e303b00bbf0', 2642],
  human_carry_left: ['e375f6c7486a', 1567],
  human_lift_back: ['8b3d3e6f398d', 2472],
  human_lift_front: ['45c1e16680c3', 1065],
  human_lift_left: ['d39de84e660d', 676],
  skeleton_carry_back: ['8b0823111e95', 0],
  skeleton_carry_front: ['17c81c6ed005', 0],
  skeleton_carry_left: ['cd8495936c99', 0],
  skeleton_lift_back: ['64ef2a0db687', 0],
  skeleton_lift_front: ['6b09c0a80940', 0],
  skeleton_lift_left: ['1b91e75b8ab4', 0],
};

describe('the stone a figure lifts and carries on the painted land', () => {
  it('every lift and carry sheet of the kit is known here, and every race that wears the greys has its boxes', () => {
    expect(sheets).toEqual(Object.keys(READ).sort());
    expect(Object.keys(zones).sort()).toEqual(sheets.filter((s) => !s.startsWith('skeleton_')));
    for (const s of Object.keys(zones)) expect([1, 9]).toContain(zones[s]!.length);
  });

  for (const name of sheets) {
    it(`${name}: the stone takes the ground's colours, the clothes and the alpha stay`, () => {
      const { px, w, h } = load(`chars/${name}.png`);
      expect(createHash('sha256').update(px).digest('hex').slice(0, 12), 'the sheet was redrawn: read its boxes again (painted-carried.json)').toBe(READ[name]![0]);
      const out = dressCarried(px, w, h, FRAME, zones[name], tones);
      const land = new Set([...tones.values()].map((c) => c.toString(16).padStart(6, '0')));
      const turned = Array<number>(w / FRAME).fill(0);
      let kept = 0;
      for (let i = 0; i < w * h; i++) {
        if (out[i * 4 + 3] !== px[i * 4 + 3]) throw new Error(`alpha moved at ${i}`);
        if (px[i * 4 + 3]! < 128) continue;
        if (GREY.has(hex(out, i))) kept++;
        if (hex(out, i) === hex(px, i)) continue;
        if (!land.has(hex(out, i))) throw new Error(`${hex(out, i)} is no colour of the ground's stone`);
        turned[Math.floor((i % w) / FRAME)]!++;
      }
      expect(kept).toBe(READ[name]![1]);
      // from behind she hides most of it
      if (name.includes('lift_back')) expect(turned.reduce((a, b) => a + b, 0)).toBeGreaterThan(1500);
      else for (const n of turned) expect(n).toBeGreaterThan(700);
    });
  }

  it('names the ground\'s own colours: three, from the light face down to the ink', () => {
    const light = [...tones.values()].map((c) => (c >> 16) + ((c >> 8) & 255) + (c & 255));
    expect(light).toHaveLength(3);
    expect(light[0]!).toBeGreaterThan(light[1]!);
    expect(light[1]!).toBeGreaterThan(light[2]!);
    for (const c of tones.values()) expect(c >> 16, 'warm as the painting, not the kit\'s blue').toBeGreaterThan(c & 255);
  });
});
