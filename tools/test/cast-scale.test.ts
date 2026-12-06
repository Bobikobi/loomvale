import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { CAST_OBJECT_ART_H, FIGURE_ART_H, FIGURE_DRAWN_ART_H } from '../../game/src/contact.js';
import { castScaled, SMALL_PEOPLE_ROWS, smallPersonFit } from '../../game/src/painted-scale.js';
import { readPng } from '../src/pngcache.js';
import { buildCast, CAST_SCALE, carryPoint, castUrl, cutHeightOf, inCast, opaqueHeight, originOf, overlayOf, paletteOf, ratioOf, reduceCell, reduceSheet, shrinks, shrinkSheet, shrunkSize, type CastSprite, type Rgba } from '../src/kit/cast-scale.js';

const INK = [20, 20, 30] as const;
const SKIN = [200, 150, 120] as const;

/** a 32 x 32 cell: a body of `w` x `h` skin with a one pixel ink outline, its feet on row 31 */
function body(w: number, h: number): Rgba {
  const data = new Uint8Array(32 * 32 * 4);
  const x0 = 16 - Math.floor(w / 2);
  const y0 = 32 - h;
  for (let y = y0; y < 32; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const edge = x === x0 || x === x0 + w - 1 || y === y0 || y === 31;
      const c = edge ? INK : SKIN;
      data.set([c[0], c[1], c[2], 255], (y * 32 + x) * 4);
    }
  }
  return { width: 32, height: 32, data };
}

const heightOf = (img: Rgba): number => {
  let lo = 99;
  let hi = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3]! > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return hi - lo + 1;
};

describe('the cast factor', () => {
  test('is the figure height over the drawn adult, both from contact.ts', () => {
    expect(CAST_SCALE).toBe(FIGURE_ART_H / FIGURE_DRAWN_ART_H);
    expect(FIGURE_ART_H).toBe(50);
  });
  test('a clip shown at 0.698 is reduced by 0.698 x the factor, a sheet shown at 1:1 by the factor', () => {
    const base = { url: 'kit/x/a.png', w: 128, h: 128, frames: 1, density: 4 };
    expect(ratioOf({ ...base, clip: { anchor: [64, 99], fit_permille: 698 } })).toBeCloseTo(0.698 * CAST_SCALE, 9);
    expect(ratioOf(base)).toBeCloseTo(CAST_SCALE, 9);
    expect(96 * ratioOf({ ...base, clip: { anchor: [64, 99], fit_permille: 698 } })).toBeCloseTo(50, 0);
  });
});

describe('a prop shrinks with its frame; a hand-cut object goes to its height', () => {
  test('only a placed prop shrinks its frame, never a figure, an animal or an item', () => {
    const base = { url: '', w: 64, h: 64, frames: 1, density: 4 };
    expect(shrinks('core/base-kit:props/tree_oak', base)).toBe(true);
    expect(shrinks('core/base-kit:props/x', { ...base, stride: { travel_mpx: 1, anchor: [32, 60] } })).toBe(false);
    expect(shrinks('core/base-kit:items/trowel', base)).toBe(false);
    expect(shrinks('core/base-kit:chars/human_down', base)).toBe(false);
  });
  test('the shrunk frame is an even width and a whole height, and the sheet is cut by it', () => {
    expect(shrunkSize(36, 192, 0.40625)).toEqual({ w: 16, h: 78 });
    const src: Rgba = { width: 64, height: 32, data: new Uint8Array(64 * 32 * 4) };
    for (let f = 0; f < 2; f++) for (let y = 8; y < 32; y++) for (let x = 12; x < 20; x++) src.data.set([200, 150, 120, 255], (y * 64 + f * 32 + x) * 4);
    const r = shrinkSheet(src, 32, 32, 2, 2, 0.5);
    expect([r.w, r.h, r.img.width, r.img.height]).toEqual([16, 16, 32, 16]);
    expect(opaqueHeight(r.img, 16, 16, 2, 2)).toBe(12);
    // the foot row of the source is the foot row of the new frame, in both cells
    for (const f of [0, 1]) expect(r.img.data[(15 * 32 + f * 16 + 8) * 4 + 3]).toBe(255);
  });
  test('the tallest drawing of a sheet is its opaque height, and the two cut objects are named by path', () => {
    const src: Rgba = { width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) };
    for (let y = 10; y < 30; y++) src.data.set([1, 2, 3, 255], (y * 32 + 5) * 4);
    expect(opaqueHeight(src, 32, 32, 1, 1)).toBe(20);
    expect(cutHeightOf('core/base-kit:props/lantern_post')).toBe(78);
    expect(cutHeightOf('core/base-kit:props/sign')).toBe(32);
    expect(cutHeightOf('core/base-kit:props/tree_oak')).toBe(95);
    expect(cutHeightOf('ceosisrael/base-kit:props/fig_bush')).toBe(50);
    expect(cutHeightOf('core/base-kit:props/herb_plant')).toBeUndefined();
    const o = overlayOf({ url: '', w: 36, h: 192, frames: 1, density: 4 }, 'x', 0.40625, { w: 16, h: 78 });
    expect([o.w, o.h]).toEqual([16, 78]);
  });
});
describe('the hand-cut object table', () => {
  test('every path in it names a sprite of a shipped kit, and no target is taller than its sheet draws', () => {
    const kitDir = fileURLToPath(new URL('../../content/kit/', import.meta.url));
    const sprites = new Map<string, { file: string; w: number; h: number; frames?: number; cols?: number }>();
    for (const id of ['core', 'ceosisrael']) {
      const kit = JSON.parse(readFileSync(`${kitDir}${id}/kit.json`, 'utf8')) as { kit: { sprites: Record<string, { file: string; w: number; h: number; frames?: number; cols?: number }> } };
      for (const [name, s] of Object.entries(kit.kit.sprites)) if (!sprites.has(name)) sprites.set(name, { ...s, file: `${id}/${s.file}` });
    }
    for (const [path, target] of Object.entries(CAST_OBJECT_ART_H)) {
      const s = sprites.get(path);
      expect(s, `${path} is not a kit sprite`).toBeDefined();
      const png = readPng(`${kitDir}${s!.file}`);
      expect(target, path).toBeLessThanOrEqual(opaqueHeight(png, s!.w, s!.h, s!.cols ?? s!.frames ?? 1, s!.frames ?? 1));
    }
  });
});

describe('the rubble heap keeps the height it had before the table (DECISIONS 2026-11-30: "kept at today\'s height")', () => {
  test('no row of the table sets it, so it follows the figure\'s factor: its 54 px sheet is reduced to 40', () => {
    expect(CAST_OBJECT_ART_H['props/rubble']).toBeUndefined();
    expect(Math.round((54 * FIGURE_ART_H) / FIGURE_DRAWN_ART_H)).toBe(40);
  });
});

describe('the camp fires keep their opaque heights from before the table', () => {
  test.each([['campfire_lit', 43], ['campfire_unlit', 38]])('%s is reduced to %i art px', (name, height) => {
    const publicDir = mkdtempSync(join(tmpdir(), 'cast-campfire-'));
    try {
      const ref = `core/base-kit:props/${name}`;
      const url = `kit/core/props/${name}.png`;
      mkdirSync(join(publicDir, 'kit/core/props'), { recursive: true });
      copyFileSync(new URL(`../../content/${url}`, import.meta.url), join(publicDir, url));
      const { overlay } = buildCast({ [ref]: { url, w: 64, h: 64, frames: 1, density: 4 } }, publicDir);
      const cast = overlay[ref]!;
      const png = readPng(join(publicDir, cast.url));
      expect(opaqueHeight(png, cast.w!, cast.h!, 1, 1)).toBe(height);
      expect(cutHeightOf(ref)).toBeUndefined();
    } finally {
      rmSync(publicDir, { recursive: true, force: true });
    }
  });
});

describe('the painted hanging sign is a kit prop at the size it has in the painting', () => {
  test('both facings stand 73 art px high on the sheet and are cut to 73, so the reduction is the identity (ratio 1)', () => {
    for (const name of ['sign_hanging', 'sign_hanging_r']) {
      const png = readPng(fileURLToPath(new URL(`../../content/kit/core/props/${name}.png`, import.meta.url)));
      expect([png.width, png.height]).toEqual([64, 128]);
      expect(opaqueHeight(png, 64, 128, 1, 1)).toBe(CAST_OBJECT_ART_H[`props/${name}`]);
    }
  });
});

describe('reducing a frame', () => {
  test('the height follows the ratio and the feet stay on the ground row', () => {
    const src = body(12, 30);
    const dst: Rgba = { width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) };
    reduceCell(src, dst, 0, 0, 32, 32, 16, 32, 0.5, paletteOf(src));
    expect(heightOf(dst)).toBe(15);
    expect(dst.data[(31 * 32 + 16) * 4 + 3]).toBe(255);
    expect(dst.data[(16 * 32 + 16) * 4 + 3]).toBe(0);
  });
  test('only colours of the source sheet come out, and the one pixel outline stays ink', () => {
    const src = body(12, 30);
    const dst = reduceSheet(src, 32, 32, 1, 1, 16, 32, 0.6154);
    const pal = new Set<string>();
    for (let i = 0; i < paletteOf(src).length; i += 3) pal.add(paletteOf(src).slice(i, i + 3).join(','));
    let boundary = 0;
    let broken = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const p = (y * 32 + x) * 4;
        if (dst.data[p + 3] === 0) continue;
        expect(pal.has([dst.data[p], dst.data[p + 1], dst.data[p + 2]].join(','))).toBe(true);
        const open = (xx: number, yy: number): boolean => xx < 0 || yy < 0 || xx > 31 || yy > 31 || dst.data[(yy * 32 + xx) * 4 + 3] === 0;
        if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1)) {
          boundary++;
          if (dst.data[p]! > 100) broken++;
        }
      }
    }
    expect(boundary).toBeGreaterThan(20);
    expect(broken / boundary).toBeLessThan(0.2); // a plain box with a 1 px outline split between two boxes: far under the 22-29% the nearest pass broke
  });
  test('a sheet is reduced cell by cell, never across a frame', () => {
    const one = body(12, 30);
    const data = new Uint8Array(64 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) for (let c = 0; c < 4; c++) { data[(y * 64 + x) * 4 + c] = one.data[(y * 32 + x) * 4 + c]!; data[(y * 64 + 32 + x) * 4 + c] = one.data[(y * 32 + x) * 4 + c]!; }
    const dst = reduceSheet({ width: 64, height: 32, data }, 32, 32, 2, 2, 16, 32, 0.6);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) expect(dst.data[(y * 64 + x) * 4 + 3]).toBe(dst.data[(y * 64 + 32 + x) * 4 + 3]);
  });
});

describe('what a reduced sprite carries', () => {
  const walk: CastSprite = { url: 'kit/core/chars/human_down.png', w: 128, h: 128, frames: 11, density: 4, stride: { travel_mpx: 14428, anchor: [64, 90] } };
  const clip: CastSprite = { url: 'kit/core/chars/human_lift_front.png', w: 192, h: 192, frames: 20, density: 4, clip: { anchor: [96, 167], fit_permille: 698, hand: [[100, 130], [96, 167]] } };
  test('scope: a density 4 sprite of chars, creatures, props and items; never a tile or a 16 px stand-in', () => {
    expect(inCast('core/base-kit:chars/human_down', walk)).toBe(true);
    expect(inCast('ceosisrael/base-kit:props/fig_bush', walk)).toBe(true);
    expect(inCast('core/base-kit:tiles/grass', walk)).toBe(false);
    expect(inCast('core/base-kit:chars/elder', { density: 1 })).toBe(false);
  });
  test('a clip takes its fit into the picture and its hand points follow the reduction about the anchor', () => {
    const o = overlayOf(clip, castUrl(clip.url));
    expect(o.url).toBe('kit/cast/core/chars/human_lift_front.png');
    expect(o.clip?.fit_permille).toBe(1000);
    expect(o.clip?.anchor).toEqual([96, 167]);
    expect(o.clip?.hand?.[1]).toEqual([96, 167]);
    const r = 0.698 * CAST_SCALE;
    expect(o.clip?.hand?.[0]).toEqual([Math.round(96 + 4 * r), Math.round(167 - 37 * r)]);
  });
  test('a walk sheet keeps its anchor and its cycle shrinks with the picture so the feet keep the ground', () => {
    const o = overlayOf(walk, castUrl(walk.url));
    expect(o.stride?.anchor).toEqual([64, 90]);
    expect(o.stride?.travel_mpx).toBe(Math.round(14428 * CAST_SCALE));
  });
  test('the painted cast scales the travel of a distance-driven clip by the same ratio as its pixels', () => {
    const gait = { ...clip, clip: { ...clip.clip!, travel_mpx: 5750 } };
    expect(overlayOf(gait, castUrl(gait.url)).clip?.travel_mpx).toBe(Math.round(5750 * 0.698 * CAST_SCALE));
  });
  test('the origin is the anchor of a clip or stride, else the bottom middle', () => {
    expect(originOf(walk)).toEqual([64, 90]);
    expect(originOf({ url: '', w: 64, h: 160, frames: 1, density: 4 })).toEqual([32, 160]);
    expect(carryPoint([10, 20], [10, 20], 0.5)).toEqual([10, 20]);
  });
  test('an anchor off the frame middle is the origin in both coordinates, so the feet column stays where the overlay keeps its anchor', () => {
    const roe: CastSprite = { url: '', w: 128, h: 128, frames: 1, density: 4, creature_clip: { anchor: [74, 122], fit_permille: 700, head: [80, 60] } };
    expect(originOf(roe)).toEqual([74, 122]);
    const src: Rgba = { width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) };
    for (let y = 8; y < 32; y++) for (let x = 22; x < 26; x++) src.data.set([200, 150, 120, 255], (y * 32 + x) * 4);
    const dst: Rgba = { width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) };
    reduceCell(src, dst, 0, 0, 32, 32, 24, 32, 0.5, paletteOf(src));
    const cols: number[] = [];
    for (let x = 0; x < 32; x++) if (dst.data[(31 * 32 + x) * 4 + 3]! > 0) cols.push(x);
    expect(cols).toEqual([23, 24]);
  });
  test('the adult the kit draws is the 67 FIGURE_DRAWN_ART_H says: the human idle front clip, 96 rows at fit 0.698', () => {
    const png = readPng(fileURLToPath(new URL('../../content/kit/core/chars/human_idle_front.png', import.meta.url)));
    let lo = 128;
    let hi = -1;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (png.data[(y * png.width + x) * 4 + 3]! > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    expect(Math.round((hi - lo + 1) * 0.698)).toBe(FIGURE_DRAWN_ART_H);
  });
});

describe('the people still drawn at 16 px, on a painted land', () => {
  const kit = JSON.parse(readFileSync(fileURLToPath(new URL('../../content/kit/core/kit.json', import.meta.url)), 'utf8')) as {
    kit: { sprites: Record<string, { file: string; w: number; h: number; density?: number }> };
  };
  const nameOf = (ref: string): string => ref.slice(ref.indexOf(':') + 1);

  test('each is shown as tall as the figure, within one art pixel, from the rows its first frame covers', () => {
    for (const [ref, rows] of Object.entries(SMALL_PEOPLE_ROWS)) {
      const s = kit.kit.sprites[nameOf(ref)];
      expect(s, ref).toBeDefined();
      const png = readPng(fileURLToPath(new URL(`../../content/kit/core/${s!.file}`, import.meta.url)));
      let top = s!.h;
      let low = -1;
      for (let y = 0; y < s!.h; y++) for (let x = 0; x < s!.w; x++) if ((png.data[(y * png.width + x) * 4 + 3] ?? 0) > 0) [top, low] = [Math.min(top, y), Math.max(low, y)];
      expect(low - top + 1, ref).toBe(rows);
      expect(Math.abs((rows * 4 * smallPersonFit(rows)) / 1000 - FIGURE_ART_H), ref).toBeLessThanOrEqual(1);
    }
  });
  test('every person of the core drawn at 16 px has a row, so none shows oversized', () => {
    const dir = fileURLToPath(new URL('../../content/core/npcs/', import.meta.url));
    for (const f of readdirSync(dir)) {
      const { npc } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { npc: { sprite: string } };
      const s = kit.kit.sprites[nameOf(npc.sprite)];
      if ((s?.density ?? 1) !== 1) continue;
      expect(Object.keys(SMALL_PEOPLE_ROWS), f).toContain(npc.sprite);
      if (kit.kit.sprites[`${nameOf(npc.sprite)}_blink`]) expect(Object.keys(SMALL_PEOPLE_ROWS), f).toContain(`${npc.sprite}_blink`);
    }
  });
  test('the painted copy names the factor and the bundle entry it was laid over stays as it was', () => {
    const was = { url: '', w: 16, h: 24, frames: 1, density: 1 };
    const rich = { ...was, density: 4 };
    const bundle = { 'core/base-kit:chars/elder': was, 'core/base-kit:chars/trader': rich };
    const out = castScaled({ ...bundle } as unknown as Parameters<typeof castScaled>[0]) as unknown as Record<string, { stand_fit_permille?: number }>;
    expect(out['core/base-kit:chars/elder']?.stand_fit_permille).toBe(595);
    expect(out['core/base-kit:chars/trader']?.stand_fit_permille).toBeUndefined();
    expect(was).not.toHaveProperty('stand_fit_permille');
  });
});
