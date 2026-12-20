import { describe, expect, test } from 'vitest';
import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CONTENT_DIR } from '../src/load';

import { HELD_OBJECTS, HELD_TOLERANCE, HELD_WAIVERS, type HeldRow, heldProblems, heldRows, sizeOf, heldBody, stoneGrey } from '../src/kit/held.js';
import { STONE_SCALE } from '../../game/src/stone-art';

/** One frame `w` x `h` with a grey rectangle `bw` x `bh` at (x, y) and a skin-coloured pixel row that is no stone. */
function frame(w: number, h: number, box?: { x: number; y: number; bw: number; bh: number }): PNG {
  const png = new PNG({ width: w, height: h });
  if (box) for (let y = box.y; y < box.y + box.bh; y++) for (let x = box.x; x < box.x + box.bw; x++) png.data.set([143, 148, 168, 255], (y * w + x) * 4);
  // a skin patch far from the stone: not grey, never counted
  png.data.set([237, 168, 58, 255], (0 * w + 0) * 4);
  return png;
}
const view = (png: PNG) => ({ data: png.data, sheetW: png.width, x0: 0, w: png.width, h: png.height });

describe('the rule: a held object stays solid', () => {
  test('a hollow ring fails even when it spans the same size as a solid stone', () => {
    const png = frame(40, 40, { x: 8, y: 8, bw: 24, bh: 24 });
    const solid = heldBody(view(png), [20, 20]);
    expect(solid?.fill).toBe(1);
    for (let y = 10; y < 30; y++) png.data.fill(0, (y * 40 + 10) * 4, (y * 40 + 30) * 4);
    const ring = heldBody(view(png), [20, 20]);
    expect(ring).toMatchObject({ w: solid?.w, h: solid?.h, fill: 176 / 576 });

    // Ink splits the grey rim in two. Opaque skin covers half the interior.
    for (const y of [8, 9, 30, 31]) png.data.set([27, 26, 46, 255], (y * 40 + 20) * 4);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 20; x++) png.data.set([237, 168, 58, 255], (y * 40 + x) * 4);
    expect(heldBody(view(png), [20, 20])).toMatchObject({ w: 12, h: 24, fill: 376 / 576 });
  });

  test('a round stone stays solid with a hand across half of it and open background beside it', () => {
    const png = frame(40, 40);
    for (let y = 8; y <= 32; y++) for (let x = 8; x <= 32; x++) {
      if (Math.hypot(x - 20, y - 20) <= 12) png.data.set(x < 20 ? [143, 148, 168, 255] : [237, 168, 58, 255], (y * 40 + x) * 4);
    }
    expect(heldBody(view(png), [20, 20])).toMatchObject({ fill: 1 });
    // Give the visible stone an exterior notch, between two grey edges.
    png.data.fill(0, (20 * 40 + 8) * 4, (20 * 40 + 15) * 4);
    expect(heldBody(view(png), [20, 20])).toMatchObject({ fill: 1 });
  });

  test('the hollow contact-sheet frames are rejected and the mended frames pass', () => {
    // Panels 0–8 of the supplied pair, cropped around the stone and hands.
    // The exact green ground (70, 96, 58) was keyed to alpha 0 in each crop.
    const dir = join(import.meta.dirname, 'fixtures', 'held');
    const stone = { file: 'solid.png', w: 48, h: 40, frames: 1, density: 4 };
    const hand = Array.from({ length: 9 }, () => [21, 24] as const);
    const sprites = (name: string) => ({
      'items/stone': stone,
      [name]: { ...stone, file: `${name}.png`, frames: hand.length, clip: { verb: 'carry', hand, fit_permille: 700 } },
    });
    const hollow = heldRows(dir, sprites('hollow'));
    const problems = heldProblems(hollow, {});
    for (const row of hollow) {
      expect(row.fill, `hollow frame ${row.frame}`).toBeLessThan(0.9);
      expect(problems).toContainEqual({ clip: 'hollow', message: expect.stringMatching(new RegExp(`frame ${row.frame} .*% opaque`)) });
    }
    const solid = heldRows(dir, sprites('solid'));
    for (const row of solid) expect(row.fill, `solid frame ${row.frame}`).toBeGreaterThanOrEqual(0.9);
    expect(heldProblems(solid, {})).toEqual([]);
  });

  test('every measured frame of the shipped held sheets meets the minimum', () => {
    const dir = join(CONTENT_DIR, 'kit', 'core');
    const { kit } = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')) as { kit: { sprites: Parameters<typeof heldRows>[1] } };
    const shipped = heldRows(dir, kit.sprites);
    expect(shipped.length).toBeGreaterThan(0);
    for (const row of shipped) {
      if (row.ratio !== undefined) expect(row.fill, `${row.clip} frame ${row.frame}`).toBeGreaterThanOrEqual(0.9);
    }
  });
});

describe('the stone body in a frame', () => {
  test('is the grey body at the hand point, by its box and its pixels', () => {
    const b = heldBody(view(frame(40, 40, { x: 10, y: 12, bw: 20, bh: 15 })), [20, 20]);
    expect(b).toEqual({ w: 20, h: 15, area: 300, fill: 1 });
  });
  test('is nothing where the hand holds no grey, and skin is not stone', () => {
    expect(heldBody(view(frame(40, 40)), [20, 20])).toBeUndefined();
    expect(heldBody(view(frame(40, 40, { x: 30, y: 30, bw: 8, bh: 8 })), [2, 2])).toBeUndefined();
  });
  test('ink and half-transparent pixels are not grey', () => {
    const png = frame(20, 20, { x: 4, y: 4, bw: 10, bh: 10 });
    png.data.set([27, 26, 46, 255], (4 * 20 + 4) * 4); // the ink corner leaves the body
    png.data.set([143, 148, 168, 100], (13 * 20 + 13) * 4); // a soft pixel too
    expect(heldBody(view(png), [8, 8])).toMatchObject({ w: 10, h: 10, area: 98 });
  });
});

describe('what is stone grey', () => {
  test('the stone ramp and the core greys are', () => {
    for (const [r, g, b] of [[143, 148, 168], [93, 97, 119], [198, 202, 214], [111, 125, 140], [74, 86, 104], [62, 61, 64]]) expect(stoneGrey(r!, g!, b!)).toBe(true);
  });
  test('a warm desaturated edge (dark skin, brown shorts) is not, so a figure drawn without its ink line is not read as the stone', () => {
    for (const [r, g, b] of [[125, 94, 84], [74, 61, 57], [87, 75, 68], [60, 49, 45]]) expect(stoneGrey(r!, g!, b!)).toBe(false);
  });
  test('ink, a saturated colour and the dark are still not', () => {
    for (const [r, g, b] of [[27, 26, 46], [237, 168, 58], [20, 20, 22]]) expect(stoneGrey(r!, g!, b!)).toBe(false);
  });
  test('the body next to the hand stops at a warm edge: the stone box is the stone only', () => {
    const png = frame(40, 40, { x: 10, y: 12, bw: 20, bh: 15 });
    for (let y = 12; y < 27; y++) png.data.set([125, 94, 84, 255], (y * 40 + 30) * 4); // a warm edge line touching the stone's right side
    expect(heldBody(view(png), [20, 20])).toEqual({ w: 20, h: 15, area: 300, fill: 1 });
  });
  test("the kit's two lifted stones lose no grey pixel to the cool test (neither picture has a warm grey)", () => {
    for (const name of ['stone', 'stone_small']) {
      const png = PNG.sync.read(readFileSync(join(CONTENT_DIR, 'kit', 'core', 'items', `${name}.png`)));
      let old = 0;
      let now = 0;
      for (let i = 0; i < png.data.length; i += 4) {
        if (png.data[i + 3]! < 128) continue;
        const [r, g, b] = [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!];
        if (Math.floor((r * 30 + g * 59 + b * 11) / 100) >= 45 && Math.max(r, g, b) - Math.min(r, g, b) <= 45) old++;
        if (stoneGrey(r, g, b)) now++;
      }
      expect(old).toBeGreaterThan(100);
      expect(now).toBe(old);
    }
  });
});

describe('the size of a stone', () => {
  test('is its longer side at the scale it shows at over its density', () => {
    expect(sizeOf({ w: 40, h: 30 }, 0.7, 4)).toBeCloseTo(7);
    expect(sizeOf({ w: 20, h: 30 }, 1, 1)).toBe(30);
  });
  test('the held stone is the large one at the one scale the game draws it at (game/src/stone-art.ts)', () => {
    expect(HELD_OBJECTS.lift!.scale).toBe(STONE_SCALE.large);
    expect(HELD_OBJECTS.carry!.world).toBe('items/stone');
  });
});

const rows = (clip: string, ratios: (number | undefined)[]): HeldRow[] => ratios.map((ratio, frame) => ({ clip, verb: 'carry', frame, ratio, fill: undefined }));

describe('the rule: an object keeps its size in the hands', () => {
  test('holds at the world size within the tolerance', () => {
    expect(HELD_TOLERANCE).toBe(0.1);
    expect(heldProblems(rows('chars/a_carry_front', [0.95, 1, 1.05, 1.1]), {})).toEqual([]);
  });
  test('a frame bigger than the world stone names the clip, the frame and the ratio', () => {
    const p = heldProblems(rows('chars/a_carry_front', [1, 1, 1.25]), {});
    expect(p).toHaveLength(1);
    expect(p[0]!.clip).toBe('chars/a_carry_front');
    expect(p[0]!.message).toContain('frame 2');
    expect(p[0]!.message).toContain('125%');
  });
  test('a clip whose largest frame is under the tolerance is too small, with that frame and its ratio', () => {
    const p = heldProblems(rows('chars/a_carry_front', [0.6, 0.62, 0.59]), {});
    expect(p[0]!.message).toContain('largest frame (1)');
    expect(p[0]!.message).toContain('62%');
  });
  test('a frame where the body hides the stone does not fail a clip that shows it whole elsewhere', () => {
    expect(heldProblems(rows('chars/a_lift_back', [0.3, 0.5, 1, undefined]), {})).toEqual([]);
  });
  test('a clip that shows no stone at its hand point cannot be held', () => {
    expect(heldProblems(rows('chars/a_carry_front', [undefined, undefined]), {})[0]!.message).toContain('no frame shows');
  });
  test('a waiver hides a failing clip, and is refused once the clip passes or the clip is gone', () => {
    const bad = rows('chars/a_carry_front', [0.5]);
    expect(heldProblems(bad, { 'chars/a_carry_front': 'art lane' })).toEqual([]);
    expect(heldProblems(rows('chars/a_carry_front', [1]), { 'chars/a_carry_front': 'art lane' })[0]!.message).toContain('take it off HELD_WAIVERS');
    expect(heldProblems([], { 'chars/gone': 'art lane' })[0]!.message).toContain('draws no held object');
  });
  test('the existing size waivers leave the 90% fill minimum in force', () => {
    const clip = 'chars/a_carry_front';
    const frames = rows(clip, [0.5, 0.5]);
    frames[0]!.fill = 0.9;
    frames[1]!.fill = 0.895;
    expect(heldProblems(frames, { [clip]: 'art lane' })).toEqual([
      { clip, message: 'frame 1 draws the large stone 89.50% opaque inside its outline (minimum 90%)' },
    ]);
  });
  test('the waiver list names only clips of the kit', () => {
    for (const name of Object.keys(HELD_WAIVERS)) expect(name).toMatch(/^chars\/[a-z]+_(lift|carry)_(front|back|left)$/);
  });
});
