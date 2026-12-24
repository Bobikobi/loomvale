/**
 * The races' walk sheets in content/kit/core/chars (pnpm anim sheets): the clothed-width rule on the committed pictures,
 * the stride rule of the kit check, and the pieces the sheets are made of.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { GUST, MOVES } from '../../game/src/richground';

import { readSettings } from '../src/anim/clip';
import { plantSlide, widestRow } from '../src/anim/measure';
import { characterCredits, drawnFeet, FEET_FILE, type FeetFile, headTravel, HELD_GAITS, HELD_SLIDES, heldGaits, KIT_FILE, SHEET_DIR, sheetWidth, widthProblems } from '../src/anim/sheets';
import { strideProblem } from '../src/check';

const settings = readSettings();
const sheets = Object.values(settings.targets).flatMap((t) => (t.ships ? [t.ships.sheet] : []));

describe('the clothed width of the races', () => {
  test('every shipped sheet is committed, 128x128 frames with the standing frame last', () => {
    for (const sheet of sheets) {
      for (const view of ['down', 'up', 'left']) {
        const path = join(SHEET_DIR, `${sheet}_${view}.png`);
        expect(existsSync(path), path).toBe(true);
        const png = PNG.sync.read(readFileSync(path));
        expect(png.height).toBe(settings.frame.size[1]);
        expect(png.width % settings.frame.size[0]).toBe(0);
        expect(png.width / settings.frame.size[0]).toBeLessThanOrEqual(16);
      }
    }
  });

  test('no elf walk sheet, man or woman, is wider in any view than it was when the pair with the human was set aside', () => {
    // decisions/2026-12-22-elf-width-waits.md: the pairs [elf, human] and [elf_w, human] come back with the new elf's walk
    const widths: Record<string, number> = {};
    for (const sheet of sheets) for (const view of ['down', 'up', 'left']) widths[`${sheet}_${view}`] = sheetWidth(join(SHEET_DIR, `${sheet}_${view}.png`), settings.frame.size[0]);
    expect(Object.keys(settings.clothed_width.max_px ?? {}).sort()).toEqual(['elf', 'elf_w'].flatMap((s) => ['down', 'left', 'up'].map((v) => `${s}_${v}`)).sort());
    expect(widthProblems(widths, settings.clothed_width)).toEqual([]);
    // the skeleton is the smallest of the three
    expect(widths.skeleton_down).toBeLessThan(widths.elf_down as number);
  });

  test('the rule names the failing pair', () => {
    const rule = { max_pct: 80, pairs: [['elf', 'human']] as [string, string][] };
    expect(widthProblems({ elf_down: 30, human_down: 36 }, rule)).toHaveLength(1);
    expect(widthProblems({ elf_down: 28, human_down: 36 }, rule)).toEqual([]);
    const own = { max_pct: 80, pairs: [], max_px: { elf_left: 65 } };
    expect(widthProblems({ elf_left: 66 }, own)).toHaveLength(1);
    expect(widthProblems({ elf_left: 65 }, own)).toEqual([]);
  });

  test('the widest row counts from the first to the last solid pixel of a row', () => {
    const data = new Uint8Array(8 * 3 * 4);
    for (const [x, y] of [[1, 0], [4, 0], [2, 1], [3, 1]] as const) data[(y * 8 + x) * 4 + 3] = 255;
    expect(widestRow({ width: 8, height: 3, data })).toBe(4);
  });
});

describe('the stride of a sheet', () => {
  const ok = { w: 128, h: 128, frames: 16, stride: { travel_mpx: 14000, anchor: [64, 90] } };
  test('holds a ground point at the middle of the frame and inside it, and at least two poses and the standing frame', () => {
    expect(strideProblem(ok)).toBeUndefined();
    expect(strideProblem({ ...ok, frames: 2 })).toContain('3 frames');
    expect(strideProblem({ ...ok, stride: { travel_mpx: 14000, anchor: [60, 90] } })).toContain('middle');
    expect(strideProblem({ ...ok, stride: { travel_mpx: 14000, anchor: [64, 200] } })).toContain('anchor y');
    expect(strideProblem({ w: 64, h: 64, frames: 1 })).toBeUndefined();
  });

  test('a planted foot is on the ground at the pose instants and a half pose off between them', () => {
    // one foot planted in poses 14, 0 and 1 (a run across the end of the cycle) walking 10 px a pose, the foot moving -10 px a pose
    const plants = [{ foot: 'Left', poses: [14, 0, 1], ys: [100, 90, 80], icpt: 100 }];
    expect(plantSlide(plants, -10, 15, 14, 14)).toBe(0);
    expect(plantSlide(plants, -10, 15, 0, 15)).toBe(0);
    expect(plantSlide(plants, -10, 15, 1, 16)).toBe(0);
    expect(plantSlide(plants, -10, 15, 0, 15.4)).toBeCloseTo(4, 5);
    expect(plantSlide(plants, -10, 15, 5, 5)).toBeUndefined();
  });
});

describe('the credits of the characters', () => {
  test('every race that ships has its credit line, with the licence of the model it starts from', () => {
    const lines = characterCredits(settings);
    expect(lines.join('\n')).toContain('CC BY 4.0');
    expect(lines.join('\n')).toContain('CC BY 3.0');
    expect(lines.filter((l) => l.startsWith('- Skeleton')).length).toBe(1);
    expect(lines.filter((l) => l.startsWith('- Human')).length).toBe(2);
    expect(lines.filter((l) => l.startsWith('- Elf')).length).toBe(1);
  });
});

describe('the planted foot of a walk that is drawn', () => {
  test('her line in feet.json is what her side sheet shows today: two plants of five poses each, on her own distance', () => {
    const kit = JSON.parse(readFileSync(KIT_FILE, 'utf8')) as { kit: { sprites: Record<string, { stride?: { travel_mpx: number } }> } };
    const feet = JSON.parse(readFileSync(FEET_FILE, 'utf8')) as FeetFile;
    const read = drawnFeet(join(SHEET_DIR, 'human_left.png'), settings.frame.size[0], kit.kit.sprites['chars/human_left']!.stride!.travel_mpx / 1000);
    expect(feet.sheets.human).toEqual({ left: read });
    expect(read.plants.map((p) => p.poses)).toEqual([[0, 1, 2, 3, 4], [8, 9, 10, 11, 12]]);
  });
});

describe('the front and back jogs and runs, excused from the planted-foot bar', () => {
  test('the list only gets shorter: no name beyond the ten of 23.12.2026', () => {
    // never add a name here: a new sheet holds its foot, and the pull request that brings one takes the old name off HELD_SLIDES
    const first = ['human_jog_front', 'human_jog_back', 'elf_jog_front', 'elf_jog_back', 'skeleton_jog_front', 'skeleton_jog_back', 'human_run_front', 'human_run_back', 'elf_run_back', 'skeleton_run_back'];
    expect(HELD_GAITS.filter((name) => !first.includes(name))).toEqual([]);
  });

  test('each is named with its slide, and none slides further than its number', () => {
    const kit = JSON.parse(readFileSync(KIT_FILE, 'utf8')) as { kit: { sprites: Record<string, Record<string, unknown>> } };
    const { held } = JSON.parse(readFileSync(FEET_FILE, 'utf8')) as FeetFile;
    expect(Object.fromEntries(Object.entries(held).map(([name, h]) => [name, h.slide]))).toEqual(HELD_SLIDES);
    const now = heldGaits(kit, settings.frame.size[0]);
    console.info(`EXCUSED, the planted foot slides (art px under the longest plant, now / ceiling):\n${HELD_GAITS.map((n) => `${n}: ${now[n]!.slide} / ${held[n]!.slide} (${now[n]!.poses} of ${now[n]!.of} poses, ${now[n]!.travel} px a pose)`).join('\n')}`);
    for (const name of HELD_GAITS) {
      expect(now[name]!.poses, `${name}: a foot on the ground`).toBeGreaterThan(0);
      const ceiling = held[name]!.slide;
      // null: not measured, the clip has no travel; it gets its number the day it gets one
      if (ceiling === null) expect(now[name]!.slide, `${name}: it can be measured now, write its slide`).toBeNull();
      else expect(now[name]!.slide ?? Infinity, name).toBeLessThanOrEqual(ceiling);
    }
  });
});

describe('the bob on top of the poses', () => {
  const kit = JSON.parse(readFileSync(KIT_FILE, 'utf8')) as { kit: { sprites: Record<string, { stride?: { bob?: boolean } }> } };
  const travel = Object.fromEntries(sheets.map((sheet) => [sheet, headTravel(join(SHEET_DIR, `${sheet}_left.png`), settings.frame.size[0])]));

  test('the kit drops the code bob exactly where anim.json says the clip carries its own', () => {
    for (const target of Object.values(settings.targets)) {
      if (!target.ships) continue;
      for (const view of ['down', 'up', 'left']) {
        expect(kit.kit.sprites[`chars/${target.ships.sheet}_${view}`]?.stride?.bob, `${target.ships.sheet}_${view}`).toBe(target.ships.bob === false ? false : undefined);
      }
    }
  });

  test('a sheet that drops the bob carries more head travel than the human jog the bob was judged on', () => {
    console.info(`head travel, side view, art px: ${JSON.stringify(travel)}`);
    // the man's jog the bob was judged on: 4 art px, measured on his last committed sheet (chars/human_left.png before 2026-12-22)
    const human = 4;
    for (const target of Object.values(settings.targets)) {
      if (target.ships?.bob === false) expect(travel[target.ships.sheet], target.ships.sheet).toBeGreaterThan(human);
    }
  });
});

describe('the wind leaves a body alone', () => {
  // The sway shader (game/src/motion.ts) leans any screen pixel within GUST.tolerance of a colour in MOVES, whatever drew it,
  // so a figure drawn in one of those colours would lean like grass or drift like water (the elf's cloak, 2.11). richground.ts
  // says a body never moves; this holds every shipped character and creature sheet to it, with no one to remember to run it.
  const moving = [...MOVES.meadow, ...MOVES.water].map((c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const);
  const limit = GUST.tolerance * 255;
  const near = (r: number, g: number, b: number) => moving.some(([mr, mg, mb]) => Math.abs(r - mr) < limit && Math.abs(g - mg) < limit && Math.abs(b - mb) < limit);

  test('no pixel of a shipped character or creature sheet is within the sway tolerance of a colour that moves', () => {
    const found: string[] = [];
    for (const dir of ['chars', 'creatures']) {
      const root = join(SHEET_DIR, '..', dir);
      // a normal map (`_n.png`, tools/src/kit/normals.ts) is data the light reads, never drawn on screen
      for (const file of readdirSync(root).filter((f) => f.endsWith('.png') && !f.endsWith('_n.png'))) {
        const png = PNG.sync.read(readFileSync(join(root, file)));
        let hits = 0;
        for (let i = 0; i < png.data.length; i += 4) if ((png.data[i + 3] ?? 0) >= 128 && near(png.data[i] ?? 0, png.data[i + 1] ?? 0, png.data[i + 2] ?? 0)) hits += 1;
        if (hits > 0) found.push(`${dir}/${file}: ${hits} px`);
      }
    }
    expect(found).toEqual([]);
  });
});
