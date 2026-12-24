import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { BODY_ART_PX, FIGURE_ART_H, FIGURE_DRAWN_ART_H, FIGURE_NATIVE_ART_H, KIT_ART_PX, isBodyPath, isCreaturePath, isFigurePath } from '../../game/src/contact.js';
import { castScaled, SMALL_PEOPLE_ROWS, smallPersonFit } from '../../game/src/painted-scale.js';
import { DRAW_STEP } from '../../game/src/view.js';
import { readPng } from '../src/pngcache.js';
import { buildCast, CAST_SCALE, cutHeightOf, densityFor, factorOf, inCast, opaqueHeight, opaqueWidth, overlayOf, type CastSprite } from '../src/kit/cast-scale.js';
import { CAST_OBJECT_ART_H } from '../src/kit/object-sizes.js';

/** the cast step's overlay for one kit sheet copied into a fresh public folder */
function castOne(ref: string, url: string, s: Omit<CastSprite, 'url'>): ReturnType<typeof buildCast>['overlay'][string] {
  const publicDir = mkdtempSync(join(tmpdir(), 'cast-one-'));
  try {
    mkdirSync(join(publicDir, url, '..'), { recursive: true });
    copyFileSync(new URL(`../../content/${url}`, import.meta.url), join(publicDir, url));
    return buildCast({ [ref]: { url, ...s } }, publicDir).overlay[ref]!;
  } finally {
    rmSync(publicDir, { recursive: true, force: true });
  }
}

describe('the cast factor (the owner, 07.12: the kit one to one; 16.12: the figure at 50, a person\'s body at 50/67 of its sheet)', () => {
  test('is one art pixel a sheet pixel: a whole number of device pixels wherever the painting\'s own pixel is one', () => {
    expect(CAST_SCALE).toBe(KIT_ART_PX);
    expect(KIT_ART_PX).toBe(1);
    expect(DRAW_STEP * KIT_ART_PX).toBe(DRAW_STEP);
    expect(densityFor(KIT_ART_PX)).toBe(4);
  });
  test('the adult stands 50 art px, the height the yardstick says, from a native 67 at the body\'s factor', () => {
    expect(FIGURE_ART_H).toBe(50);
    expect(FIGURE_NATIVE_ART_H).toBe(67);
    expect(BODY_ART_PX).toBeCloseTo(50 / 67, 12);
    expect(FIGURE_DRAWN_ART_H).toBe(FIGURE_ART_H);
    expect(Math.round(FIGURE_NATIVE_ART_H * KIT_ART_PX * BODY_ART_PX)).toBe(FIGURE_ART_H);
  });
  test('a person\'s body (human, elf, skeleton: walk, clips, dresses) follows the body\'s factor; a creature follows it too (the manager, 16.12: the 06.12 ratio back); a prop, an item and the hand-cut people do not through it', () => {
    for (const ref of ['core/base-kit:chars/human_down', 'core/base-kit:chars/human_hit_front', 'core/base-kit:chars/elf_left', 'core/base-kit:chars/skeleton_up', 'core/base-kit:chars/human_reed-walker_left']) expect(factorOf(ref), ref).toBeCloseTo(BODY_ART_PX, 12);
    for (const ref of ['core/base-kit:creatures/roe_walk_left', 'core/base-kit:creatures/wolf_idle_front', 'core/base-kit:creatures/trout_swim_left']) expect(factorOf(ref), ref).toBeCloseTo(BODY_ART_PX, 12);
    for (const ref of ['core/base-kit:props/tree_oak', 'core/base-kit:items/apple', 'core/base-kit:chars/elder', 'core/base-kit:chars/trader']) expect(factorOf(ref), ref).toBe(CAST_SCALE);
    expect(isBodyPath('chars/human_down')).toBe(true);
    expect(isBodyPath('creatures/human_like')).toBe(false);
    expect(isCreaturePath('creatures/roe_walk_left')).toBe(true);
    expect(isCreaturePath('chars/human_down')).toBe(false);
    // the figures drawn smooth at the screen's pixels (the owner's pick of 16.12): bodies, creatures, the town's two; never a prop or an item
    for (const f of ['chars/human_down', 'chars/elf_left', 'chars/skeleton_up', 'creatures/roe_walk_left', 'chars/elder', 'chars/elder_blink', 'chars/trader_blink']) expect(isFigurePath(f), f).toBe(true);
    for (const f of ['props/tree_oak', 'items/apple', 'tiles/grass', 'chars/player_down']) expect(isFigurePath(f), f).toBe(false);
  });
  test('the town\'s people grew with the figure: each keeps the ratio picked on 07.12 (elder 46, trader 50 beside an adult of 50.25)', () => {
    for (const [ref, picked] of [['chars/elder', 46], ['chars/elder_blink', 46], ['chars/trader', 50], ['chars/trader_blink', 50]] as const) {
      expect(CAST_OBJECT_ART_H[ref]! / (FIGURE_DRAWN_ART_H * KIT_ART_PX), ref).toBeCloseTo(picked / 50.25, 12);
    }
    expect(CAST_OBJECT_ART_H['chars/trader']).toBeCloseTo(49.751, 3);
    expect(CAST_OBJECT_ART_H['chars/elder']).toBeCloseTo(45.771, 3);
  });
});

describe('a kit picture is never reduced again on a painted land', () => {
  const generated = JSON.parse(readFileSync(fileURLToPath(new URL('../../game/src/generated/cast-scale.json', import.meta.url)), 'utf8')) as Record<string, Record<string, unknown>>;
  test('the built overlay keeps every sheet the kit\'s own: no url, no frame size, no fit, no point of its own; only the density, a travel, an item\'s share on the ground and the rows a race stands on', () => {
    expect(Object.keys(generated).length).toBeGreaterThan(300);
    for (const [ref, o] of Object.entries(generated)) {
      expect(Object.keys(o).filter((k) => !['density', 'stride', 'clip', 'ground_permille', 'stand_rows'].includes(k)), ref).toEqual([]);
      expect(o, ref).not.toHaveProperty('url');
    }
  });
  test('the rows a body stands on are read from its standing sheet from the front, and from no other sheet', () => {
    const stand = Object.entries(generated).filter(([, o]) => o.stand_rows !== undefined);
    expect(stand.map(([ref]) => ref).filter((ref) => !/:chars\/(human|elf|skeleton)_idle_front(_v\d+)?$/.test(ref))).toEqual([]);
    const of = (race: string) => generated[`core/base-kit:chars/${race}_idle_front`]!.stand_rows;
    // the woman is drawn 67 rows tall, the elf 96 and the skeleton 97 (shown smaller by their fit)
    expect({ human: of('human'), elf: of('elf'), skeleton: of('skeleton') }).toEqual({ human: [54, 120], elf: [22, 117], skeleton: [21, 117] });
  });
  test('every sprite that follows the factor is shown at it: the camera\'s ratio is carried by the density, never by a reduced sheet', () => {
    let follow = 0;
    for (const [ref, o] of Object.entries(generated)) {
      if (cutHeightOf(ref) !== undefined) continue;
      follow++;
      expect(o.density, ref).toBeCloseTo(4 / factorOf(ref), 12);
    }
    expect(follow).toBeGreaterThan(300);
  });
  test('a clip keeps its fit, anchor and hand points; a walk keeps its anchor and its cycle is carried by the factor', () => {
    const walk: CastSprite = { url: '', w: 128, h: 128, frames: 11, density: 4, stride: { travel_mpx: 14428, anchor: [64, 90] } };
    const gait: CastSprite = { url: '', w: 192, h: 192, frames: 20, density: 4, clip: { anchor: [96, 167], fit_permille: 698, hand: [[100, 130]], travel_mpx: 5750 } };
    expect(overlayOf(walk, CAST_SCALE)).toEqual({ density: 4 / CAST_SCALE, stride: { travel_mpx: Math.round(14428 * CAST_SCALE), anchor: [64, 90] } });
    const o = overlayOf(gait, CAST_SCALE);
    expect(o.clip).toEqual({ anchor: [96, 167], fit_permille: 698, hand: [[100, 130]], travel_mpx: Math.round(5750 * CAST_SCALE) });
    expect(overlayOf({ ...gait, clip: { anchor: [96, 167], fit_permille: 698 } }, CAST_SCALE)).toEqual({ density: 4 / CAST_SCALE });
  });
  test('scope: a density 4 sprite of chars, creatures, props and items; never a tile or a 16 px stand-in', () => {
    const s = { density: 4 };
    expect(inCast('core/base-kit:chars/human_down', s)).toBe(true);
    expect(inCast('ceosisrael/base-kit:props/fig_tree', s)).toBe(true);
    expect(inCast('core/base-kit:tiles/grass', s)).toBe(false);
    expect(inCast('core/base-kit:chars/elder', { density: 1 })).toBe(false);
  });
  test('the painted mount lays the density over the entry and keeps the sheet', () => {
    const ref = Object.keys(generated).find((r) => r.endsWith('chars/human_idle_front'))!;
    const was = { url: 'kit/x/idle.png', w: 128, h: 128, frames: 17, density: 4, clip: { anchor: [64, 99], fit_permille: 698 } };
    const out = castScaled({ [ref]: was } as unknown as Parameters<typeof castScaled>[0]) as unknown as Record<string, typeof was>;
    expect(out[ref]).toEqual({ ...was, density: 4 / (KIT_ART_PX * BODY_ART_PX), stand_rows: generated[ref]!.stand_rows });
  });
});

describe('the hand-set objects stand at their row of object-sizes.ts', () => {
  test('the tallest drawing of a sheet is its opaque height, and the cut objects are named by path', () => {
    const src = { width: 32, height: 32, data: new Uint8Array(32 * 32 * 4) };
    for (let y = 10; y < 30; y++) src.data.set([1, 2, 3, 255], (y * 32 + 5) * 4);
    expect(opaqueHeight(src, 32, 32, 1, 1)).toBe(20);
    expect(cutHeightOf('core/base-kit:props/lantern_post')).toBe(78);
    expect(cutHeightOf('core/base-kit:props/sign')).toBe(32);
    expect(cutHeightOf('core/base-kit:props/tree_oak')).toBe(104);
    expect(cutHeightOf('ceosisrael/base-kit:props/fig_tree')).toBe(80);
    expect(cutHeightOf('core/base-kit:items/apple')).toBeUndefined();
  });
  test.each([['tree_oak', 104], ['broken_statue', 114.75], ['lantern_post', 78], ['sign_hanging', 73]])('%s stands %i art px: its tallest drawing times its factor', (name, height) => {
    const url = `kit/core/props/${name}.png`;
    const png = readPng(fileURLToPath(new URL(`../../content/${url}`, import.meta.url)));
    const o = castOne(`core/base-kit:props/${name}`, url, { w: png.width, h: png.height, frames: 1, density: 4 });
    expect((opaqueHeight(png, png.width, png.height, 1, 1) * 4) / o.density).toBeCloseTo(height, 9);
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

describe('a find on the ground is no more than half the berry bush wide (contact.ts GROUND_FIND, 07.12)', () => {
  const kitDir = fileURLToPath(new URL('../../content/', import.meta.url));
  const entry = (name: string): [string, CastSprite] => [`core/base-kit:${name}`, { url: `kit/core/${name}.png`, w: 64, h: 64, frames: 1, density: 4 }];
  const items = ['items/berry', 'items/mushroom', 'items/axe', 'items/branch'];
  const { overlay } = buildCast(Object.fromEntries(['props/bush_berry', ...items].map(entry)), kitDir);
  const drawnWidth = (name: string): number => {
    const png = readPng(join(kitDir, `kit/core/${name}.png`));
    const o = overlay[`core/base-kit:${name}`]!;
    return (opaqueWidth(png, 64, 64, 1, 1) * 4 * (o.ground_permille ?? 1000)) / o.density / 1000;
  };
  test.each(items)('%s laid on the ground', (name) => {
    const bush = drawnWidth('props/bush_berry');
    expect(bush).toBeGreaterThan(30);
    expect(drawnWidth(name)).toBeLessThanOrEqual(bush / 2);
    expect(drawnWidth(name)).toBeGreaterThan(bush / 2 - 0.1);
  });
  test('the item itself keeps its size (the bag, the hand), and nothing but an item is capped', () => {
    expect(overlay['core/base-kit:items/berry']?.density).toBe(4);
    expect(overlay['core/base-kit:props/bush_berry']?.ground_permille).toBeUndefined();
  });
  test('every place that draws a find on the ground lays it there', () => {
    for (const file of ['senses.ts', 'scenes/world.ts', 'scenes/piles.ts']) expect(readFileSync(fileURLToPath(new URL(`../../game/src/${file}`, import.meta.url)), 'utf8'), file).toContain('layOnGround(');
    expect(readFileSync(fileURLToPath(new URL('../../game/src/scenes/packs.ts', import.meta.url)), 'utf8')).toContain('groundFit(ref)');
  });
});

describe('the adult the kit draws', () => {
  test('is the 67 FIGURE_NATIVE_ART_H says at the sheet\'s own pixels (the human idle front clip at its fit) and the 50 FIGURE_DRAWN_ART_H says on a painted land', () => {
    const png = readPng(fileURLToPath(new URL('../../content/kit/core/chars/human_idle_front.png', import.meta.url)));
    const kit = JSON.parse(readFileSync(fileURLToPath(new URL('../../content/kit/core/kit.json', import.meta.url)), 'utf8')) as { kit: { sprites: Record<string, { clip?: { fit_permille?: number } }> } };
    const fit = (kit.kit.sprites['chars/human_idle_front']!.clip!.fit_permille ?? 1000) / 1000;
    let lo = 128;
    let hi = -1;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (png.data[(y * png.width + x) * 4 + 3]! > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    expect(Math.round((hi - lo + 1) * fit)).toBe(FIGURE_NATIVE_ART_H);
    expect(Math.round((hi - lo + 1) * fit * BODY_ART_PX)).toBe(FIGURE_DRAWN_ART_H);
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
    // the elder and the trader are rich sheets now, so the 16 px sample is a person of a test's own
    const bundle = { 'core/base-kit:chars/old_sample': was, 'core/base-kit:chars/trader': rich };
    const out = castScaled({ ...bundle } as unknown as Parameters<typeof castScaled>[0], { 'core/base-kit:chars/old_sample': 21, 'core/base-kit:chars/trader': 23 }) as unknown as Record<string, { stand_fit_permille?: number }>;
    expect(out['core/base-kit:chars/old_sample']?.stand_fit_permille).toBe(595);
    expect(out['core/base-kit:chars/trader']?.stand_fit_permille).toBeUndefined();
    expect(was).not.toHaveProperty('stand_fit_permille');
  });
});

describe('the town people who play sheets of their own (townsfolk lane, public #1523)', () => {
  test('every sheet of Maru follows one factor: he stands as tall as the elder still did (the others of the four are held to their own table rows)', () => {
    for (const sheet of ['idle_front', 'idle_left', 'idle_back', 'shift_front', 'sky_front']) expect(factorOf(`core/base-kit:chars/maru_${sheet}`)).toBe(factorOf('core/base-kit:chars/maru_idle_front'));
    expect(factorOf('core/base-kit:chars/maru_idle_front') * 65).toBeCloseTo(CAST_OBJECT_ART_H['chars/elder']!, 1);
    expect(densityFor(factorOf('core/base-kit:chars/maru_idle_front'))).toBeCloseTo(4 / factorOf('core/base-kit:chars/maru_idle_front'), 12);
  });
  test('they are figures, drawn smooth at the screen\'s pixels like the elder, and not a person\'s body (no BODY_ART_PX on top)', () => {
    expect(isFigurePath('chars/maru_idle_front')).toBe(true);
    expect(isBodyPath('chars/maru_idle_front')).toBe(false);
    expect(isFigurePath('chars/maru_sky_front')).toBe(true);
    for (const who of ['pell', 'wenna', 'ketil']) expect(isFigurePath(`chars/${who}_walk_left`), who).toBe(true);
    expect(isBodyPath('chars/pell_walk_left')).toBe(false);
  });
});
