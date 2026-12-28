import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { addMissedWater, fadeTone, growToShore, MISSED, SEAM, SHALLOWS, seamPixels, toneAtScene, TONE_SHORE } from '../src/waterseam.js';

/** a plate of `w` x `h` art pixels at art 1: the top `cut` rows `top`, the rest `bottom` (RGB) */
function plateOf(w: number, h: number, cut: number, top: number[], bottom: number[]): Uint8ClampedArray {
  const p = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = y < cut ? top : bottom;
      p.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
    }
  }
  return p;
}

const W = 40;
const H = 220;
const water = new Uint8Array(W * H).fill(1);
const BLUE = [77, 136, 202];
const TEAL = [42, 72, 75];

describe('the seam band of a body painted in two tones', () => {
  test('a light blue over a deep teal on a hard cut: the blue meets the teal on one colour and fades back to itself over the band', () => {
    const r = seamPixels(plateOf(W, H, 110, BLUE, TEAL), W, H, 1, water, W, H);
    expect(r.seam).toBeGreaterThan(0);
    const at = (y: number, c: number): number => r.rgba[(y * W + 20) * 4 + c]!;
    // next to the cut the light water keeps well under three quarters of its colour in every channel (the full ratio is TEAL / BLUE, 0.37 to 0.55)
    for (let c = 0; c < 3; c++) expect(at(108, c)).toBeLessThan(0.75 * 255);
    // untouched a band away, and everywhere under the cut
    for (let c = 0; c < 3; c++) {
      expect(at(110 - SEAM.band - 2, c)).toBe(255);
      expect(at(180, c)).toBe(255);
    }
    // it only takes light off, and it fades in monotonely toward the cut
    for (let y = 110 - SEAM.band; y < 109; y++) for (let c = 0; c < 3; c++) expect(at(y + 1, c)).toBeLessThanOrEqual(at(y, c));
  });

  test('a smooth depth gradient is left alone: no hard cut, no change', () => {
    const p = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p.set([Math.round(77 - (35 * y) / H), Math.round(136 - (64 * y) / H), Math.round(202 - (127 * y) / H), 255], (y * W + x) * 4);
    const r = seamPixels(p, W, H, 1, water, W, H);
    expect(r.seam).toBe(0);
    expect(r.rgba.every((v) => v === 255)).toBe(true);
  });

  test('a dark tone of the same hue is a depth, not a second painting: left alone', () => {
    const r = seamPixels(plateOf(W, H, 110, BLUE, [38, 68, 101]), W, H, 1, water, W, H);
    expect(r.seam).toBe(0);
  });

  test('one tone and no water give a multiplier of 1', () => {
    expect(seamPixels(plateOf(W, H, 0, BLUE, BLUE), W, H, 1, water, W, H).seam).toBe(0);
    expect(seamPixels(plateOf(W, H, 110, BLUE, TEAL), W, H, 1, new Uint8Array(W * H), W, H).rgba.every((v) => v === 255)).toBe(true);
  });
});

describe('a flat patch of painted water the bed missed', () => {
  const w = 120;
  const h = 80;
  /** a bed of water on the left half; the plate is water blue in a patch on its right edge and land green elsewhere */
  const scene = (): { mask: Uint8Array; plate: Uint8ClampedArray } => {
    const mask = new Uint8Array(w * h);
    const plate = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const water = x < 40;
        mask[y * w + x] = water ? 1 : 0;
        const patch = x >= 40 && x < 80 && y >= 20 && y < 60;
        plate.set(patch ? [77, 136, 202, 255] : water ? [60, 110, 150, 255] : [90, 120, 60, 255], (y * w + x) * 4);
      }
    }
    return { mask, plate };
  };

  test('a blue patch that touches the bed joins it, grown by its edge', () => {
    const { mask, plate } = scene();
    const added = addMissedWater(mask, plate, w, h);
    expect(added).toBeGreaterThanOrEqual(40 * 40);
    expect(mask[40 * w + 60]).toBe(1);
    expect(mask[40 * w + 100]).toBe(0); // the green land stays land
  });

  test('a blue patch away from the water, or a small one, is not water', () => {
    const far = scene();
    far.mask.fill(0);
    for (let y = 0; y < h; y++) far.mask[y * w + 2] = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < 40; x++) far.plate.set([90, 120, 60, 255], (y * w + x) * 4);
    expect(addMissedWater(far.mask, far.plate, w, h)).toBe(0);
    const small = scene();
    for (let y = 0; y < h; y++) for (let x = 40; x < 80; x++) if (!(x < 40 + 10 && y >= 20 && y < 30)) small.plate.set([90, 120, 60, 255], (y * w + x) * 4);
    expect(10 * 10).toBeLessThan(MISSED.area);
    expect(addMissedWater(small.mask, small.plate, w, h)).toBe(0);
  });
});

describe('the seam multiplier at scene resolution', () => {
  test('a dark pixel of a cell on the cut keeps no share of the cell\'s multiplier, a light one all of it', () => {
    // 8 x 4 scene pixels, art 4: two cells; the left cell holds a light column and a dark column
    const sw = 8;
    const sh = 4;
    const plate = new Uint8ClampedArray(sw * sh * 4);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) plate.set(x % 4 < 2 ? [77, 136, 202, 255] : [42, 72, 75, 255], (y * sw + x) * 4);
    const art = new Uint8ClampedArray([100, 120, 140, 255, 255, 255, 255, 255]);
    const t = toneAtScene(art, new Uint8Array(2), 2, plate, sw, sh, 4, { x: 0, y: 0 });
    expect([t[0], t[1], t[2]]).toEqual([100, 120, 140]); // light pixel, in the multiplied cell
    expect([t[2 * 4], t[2 * 4 + 1], t[2 * 4 + 2]]).toEqual([255, 255, 255]); // dark pixel, same cell
  });

  test('a light pixel in a cell that has no multiplier takes the strongest of the cells around it', () => {
    const sw = 8;
    const sh = 4;
    const plate = new Uint8ClampedArray(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) plate.set([77, 136, 202, 255], i * 4);
    const art = new Uint8ClampedArray([255, 255, 255, 255, 100, 120, 140, 255]);
    const t = toneAtScene(art, new Uint8Array(2), 2, plate, sw, sh, 4, { x: 0, y: 0 });
    expect([t[0], t[1], t[2]]).toEqual([100, 120, 140]);
  });

  test('a middle tone of a cell whose outline was drawn down takes the multiplier, and not otherwise', () => {
    const sw = 4;
    const sh = 4;
    const plate = new Uint8ClampedArray(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) plate.set([51, 101, 159, 255], i * 4); // luma .38: between the dark and the light class
    const art = new Uint8ClampedArray([100, 120, 140, 255]);
    const plain = toneAtScene(art, new Uint8Array(1), 1, plate, sw, sh, 4, { x: 0, y: 0 });
    const fixed = toneAtScene(art, new Uint8Array([1]), 1, plate, sw, sh, 4, { x: 0, y: 0 });
    expect(plain[0]).toBeGreaterThan(240);
    expect(fixed[0]).toBeLessThan(110);
  });
});

describe('the painted shallows between the bed and the shore', () => {
  const w = 120;
  const h = 20;
  const at = (colour: (x: number) => readonly [number, number, number]): { mask: Uint8Array; plate: Uint8ClampedArray } => {
    const mask = new Uint8Array(w * h);
    const plate = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { mask[y * w + x] = x < 30 ? 1 : 0; plate.set([...colour(x), 255], (y * w + x) * 4); }
    return { mask, plate };
  };
  const PALE = [110, 150, 175] as const; // the pale shallows
  const SAND = [226, 190, 120] as const;
  const GRASS = [90, 120, 60] as const;

  test('the bed floods through them and stops at the sand and at the grass', () => {
    for (const land of [SAND, GRASS]) {
      const { mask, plate } = at((x) => (x < 44 ? PALE : land));
      expect(growToShore(mask, plate, w, h)).toBe(14 * h);
      expect(mask[10 * w + 43]).toBe(1);
      expect(mask[10 * w + 44]).toBe(0);
    }
  });

  test('blue that is not joined to the bed is not water, and the flood has a reach', () => {
    const gap = at((x) => (x < 30 || x > 40 ? PALE : SAND));
    expect(growToShore(gap.mask, gap.plate, w, h)).toBe(0);
    const wide = at(() => PALE);
    expect(growToShore(wide.mask, wide.plate, w, h)).toBe(Math.min(2 * SHALLOWS.reach + SHALLOWS.wet.reach, w - 30) * h); // a reach for the clear shallows, one more for the murky, a short one for the wet sand
  });

  test('the murky shallows past the clear ones join too, heather and grass in shade do not', () => {
    const MURKY = [126, 146, 133] as const; // the beach pool's rim: the sand shows through
    for (const land of [[120, 95, 130], [60, 82, 56], SAND] as const) {
      const { mask, plate } = at((x) => (x < 36 ? PALE : x < 50 ? MURKY : land));
      expect(growToShore(mask, plate, w, h)).toBe(20 * h);
    }
  });

  test('the wet sand under the last wave joins, a short reach only, and dry sand does not', () => {
    const WET = [150, 142, 118] as const;
    const { mask, plate } = at((x) => (x < 36 ? PALE : WET));
    expect(growToShore(mask, plate, w, h)).toBe((6 + SHALLOWS.wet.reach) * h);
    const strip = at((x) => (x < 36 ? PALE : x < 40 ? WET : SAND));
    expect(growToShore(strip.mask, strip.plate, w, h)).toBe(10 * h);
    const bank = at((x) => (x < 36 ? PALE : GRASS));
    expect(growToShore(bank.mask, bank.plate, w, h)).toBe(6 * h);
    expect(SHALLOWS.wet.reach).toBeLessThan(SHALLOWS.reach / 2);
  });

  test('a painted foam line in the shallows leaves no hole', () => {
    const { mask, plate } = at((x) => (x < 44 ? PALE : SAND));
    for (let y = 4; y < 14; y++) plate.set([225, 228, 222, 255], (y * w + 36) * 4);
    expect(growToShore(mask, plate, w, h)).toBe(14 * h);
    expect(mask[8 * w + 36]).toBe(1);
  });

  test('a small dry spot inside the bed\'s own water stays dry while the shallows join', () => {
    const { mask, plate } = at((x) => (x < 44 ? PALE : SAND));
    for (let y = 6; y < 12; y++) for (let x = 10; x < 16; x++) { mask[y * w + x] = 0; plate.set([...SAND, 255], (y * w + x) * 4); }
    expect(growToShore(mask, plate, w, h)).toBe(14 * h);
    expect(mask[8 * w + 12]).toBe(0);
  });

  test('the seam band lets go toward the shore and is whole far from it', () => {
    const tw = 40; // 160 x 8 scene px, water in the left 30 texels
    const water = new Uint8Array(tw * 2).map((_, i) => (i % tw < 30 ? 1 : 0));
    const tone = new Uint8ClampedArray(160 * 8 * 4).fill(80);
    fadeTone(tone, water, tw, 4, 160, 8);
    const px = (x: number): number => tone[(4 * 160 + x) * 4]!;
    expect(px(119)).toBe(255);
    expect(px(120 - TONE_SHORE.from)).toBe(255);
    expect(px(120 - TONE_SHORE.to)).toBe(80);
    for (let x = 60; x < 119; x++) expect(px(x + 1) - px(x)).toBeLessThanOrEqual(8); // no step a player can see
  });

  test('a river above the lake keeps its tone to the byte, and the letting go comes in under it with no level edge', () => {
    // a river 24 texels wide down the whole picture, toned dark all over; the lake's rows begin at 40
    const w = 24;
    const top = 40;
    const h = top + TONE_SHORE.rise + 40;
    const tone = new Uint8ClampedArray(w * 4 * h * 4).fill(80);
    const water = new Uint8Array(w * (h / 4)).fill(1);
    for (let y = 0; y < h / 4; y++) water[y * w] = water[y * w + w - 1] = 0;
    const was = tone.slice(0, top * w * 4 * 4);
    fadeTone(tone, water, w, 4, w * 4, h, top);
    expect(tone.slice(0, was.length)).toEqual(was);
    const bank = (y: number): number => tone[(y * w * 4 + 8) * 4]!; // 4 px off the bank
    for (let y = 1; y < h; y++) expect(bank(y) - bank(y - 1)).toBeLessThanOrEqual(4);
    expect(bank(top + TONE_SHORE.rise)).toBe(255);
  });
});

describe('the seam band held to the lake', () => {
  // the ground of the valley's upper river with its stones, a gap of land wider than the band under it, then a lake painted in two tones
  const river = JSON.parse(readFileSync(new URL('fixtures/valley-upper-river.json', import.meta.url), 'utf8')) as { w: number; h: number; rgb: string; bed: string };
  const gap = SEAM.band + 20;
  const lake = river.h + gap;
  const h = lake + 80;
  const rgb = Buffer.from(river.rgb, 'base64');
  const bits = Buffer.from(river.bed, 'base64');
  const plate = plateOf(river.w, h, lake + 40, BLUE, TEAL);
  const bed = new Uint8Array(river.w * h).fill(1, river.w * lake);
  for (let i = 0; i < river.w * river.h; i++) {
    plate.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
    bed[i] = (bits[i >> 3]! >> (i & 7)) & 1;
  }

  test('the shade under the river stones is no second tone: nothing is toned there, and the lake keeps its band', () => {
    const r = seamPixels(plate, river.w, h, 1, bed, river.w, h);
    expect(r.rgba.subarray(0, river.w * river.h * 4).every((v) => v === 255)).toBe(true);
    expect(r.rgba[((lake + 38) * river.w + 30) * 4]).toBeLessThan(0.75 * 255);
  });

  test('a dark body smaller than a second painting makes no band', () => {
    const p = plateOf(W, H, H, BLUE, TEAL);
    for (let y = 100; y < 120; y++) for (let x = 10; x < 30; x++) p.set(TEAL, (y * W + x) * 4);
    expect(20 * 20).toBeLessThan(SEAM.body);
    expect(seamPixels(p, W, H, 1, water, W, H).seam).toBe(0);
  });
});
