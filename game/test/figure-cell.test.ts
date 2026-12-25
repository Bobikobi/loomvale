/**
 * A figure's sheet is read by its own cell. The sheets of the first drawing (128 px a side) give the very numbers they gave when 128 was written into the code: each formula as it was is
 * laid beside the game's, over every such sheet of the kit. A sheet with another cell (the carry at 192, a drawing cut close at 72 x 88) stands on its own feet.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
vi.mock('../src/kitart', async (load) => ({ ...(await load<object>()), standingRows: (tex: { rows: unknown }) => tex.rows }));

import { readPng } from '../../tools/src/pngcache';
import { SOLE_BELOW_BOTTOM, bottomRow, standSole, topRow } from '../src/contact';
import { glowRow, wordRow } from '../src/figure-cell';
import { TORCH_PREFIX } from '../src/held-torch';
import { PaintedMount } from '../src/painted';
import { clipLay, standingBodyOf } from '../src/room-native';
import { whole } from '../src/torch-compose';

const KIT = new URL('../../content/kit/core/', import.meta.url);
interface Sheet { file: string; w: number; h: number; frames: number; cols?: number; density: number; clip?: { verb: string; anchor: [number, number]; fit_permille?: number; sole?: number }; stride?: { anchor: [number, number] } }
const kit = (JSON.parse(readFileSync(new URL('kit.json', KIT), 'utf8')) as { kit: { sprites: Record<string, Sheet> } }).kit.sprites;

/** A sheet's rows, frame by frame, and those of its standing frame. */
function rowsOf(s: Sheet): { soles: number[]; rows: { top: number; bottom: number; h: number } } {
  const png = readPng(fileURLToPath(new URL(s.file, KIT)));
  const cols = s.cols ?? s.frames;
  const at = (f: number, x: number, y: number): number => png.data[((Math.floor(f / cols) * s.h + y) * png.width + (f % cols) * s.w + x) * 4 + 3]!;
  const stand = s.stride ? s.frames - 1 : 0;
  return {
    soles: Array.from({ length: s.frames }, (_, f) => bottomRow(f, s.w, s.h, at) + SOLE_BELOW_BOTTOM),
    rows: { top: topRow(stand, s.w, s.h, at), bottom: bottomRow(stand, s.w, s.h, at), h: s.h },
  };
}
/** How many rows the woman stands. */
const HER_ROWS = 67;
/** Her standing body in a sheet of hers (room-native.ts standingBodyOf): the soles 13 rows under the ground point, as in her standing sheet from the front. */
const her = (s: Pick<Sheet, 'clip'>) => {
  const size = 1000 / (s.clip!.fit_permille ?? 1000);
  return { tall: HER_ROWS * size, sole: s.clip!.anchor[1] + 13 * size };
};
const figures = Object.entries(kit).filter(([name, s]) => name.startsWith('chars/') && (s.clip ?? s.stride));
const first = figures.filter(([, s]) => s.h === 128);
const read = new Map(figures.map(([name, s]) => [name, rowsOf(s)]));

interface Mount { drawnSole(p: unknown): [number, number]; standingSole(p: unknown): [number, number]; soleOf(p: unknown): [number, number]; gaitGround(p: unknown): [number, number] | undefined }
/** The mount's own rows for a sheet shown at a place, a frame at a time. `below` is a gait's row under her. */
function shown(s: Pick<Sheet, 'h' | 'clip' | 'stride'>, r: ReturnType<typeof rowsOf>, frame: number, below?: number) {
  const size = (s.h * ((s.clip?.fit_permille ?? 1000) / 1000)) / 5.36;
  const p = { x: 100, y: 200, originX: 0.5, originY: (s.clip ?? s.stride)!.anchor[1] / s.h, displayWidth: size, displayHeight: size, scaleX: size / s.h, flipX: false, texture: { key: 'k', rows: r.rows }, frame: { name: String(frame), cutHeight: s.h } };
  const feet = { x: 0, sole: new Map(r.soles.map((v, f) => [String(f), v])), stand: standSole(r.soles) };
  const m = Object.assign(Object.create(PaintedMount.prototype), { world: { player: p, gaitBelow: () => below }, feetOff: new Map([['k', feet]]) }) as Mount;
  return { p, m, feet };
}

describe("the first drawing's sheets keep every number", () => {
  test('the kit has them, and sheets with another cell beside them', () => {
    expect(first.length).toBeGreaterThan(150);
    expect(figures.filter(([, s]) => s.h === 192).length).toBe(18);
  });

  test('her patch and ring, the pool of a light she holds, the glow and the shadow (painted.ts), in every frame', () => {
    let most = 0;
    for (const [name, s] of first) {
      const r = read.get(name)!;
      r.soles.forEach((sole, f) => {
        const { p, m, feet } = shown(s, r, f);
        const was = p.y + (94.7 / 128 - p.originY) * p.displayHeight;
        const pairs = [
          [m.soleOf(p)[1], was],
          [m.drawnSole(p)[1], was + (sole - 94.7) * (p.displayHeight / 128)],
          [m.standingSole(p)[1], was + (feet.stand - 94.7) * (p.displayHeight / 128)],
          [shown(s, r, f, 3).m.gaitGround({ ...p, y: 200 })?.[1] ?? NaN, 203 - (SOLE_BELOW_BOTTOM / 128) * p.displayHeight],
        ];
        for (const [now, old] of pairs) if (!Number.isNaN(now!)) most = Math.max(most, Math.abs(now! - old!));
      });
    }
    expect(most).toBeLessThan(1e-9);
  });

  test('where they stand in a room and a house (room-native.ts): each sheet on the row under its soles, 118 in the first drawing', () => {
    const inRooms = first.filter(([, s]) => s.clip && ['idle', 'hit', 'jog', 'slow_walk', 'run', 'sneak'].includes(s.clip.verb));
    expect(inRooms.length).toBeGreaterThan(20);
    for (const [name, s] of inRooms) {
      const { bottom } = read.get(name)!.rows;
      // the woman's sheets stand three rows lower than the first drawing's
      const under = name.startsWith('chars/human_') ? bottom + 1 : 118;
      const scale = (s.clip!.fit_permille ?? 1000) / 1000 / s.density;
      expect(clipLay(s, bottom), name).toEqual({ scale, origin: (under + 6.75 / scale) / 128 });
      expect(clipLay(s, bottom, 1.4), name).toEqual({ scale: scale * 1.4, origin: under / 128 });
    }
  });

  test('in a room the woman walks on the row she stands on, within a row, whatever her first drawing steps on', () => {
    for (const view of ['front', 'left', 'back']) {
      const row = (verb: string): number => kit[`chars/human_${verb}_${view}`]!.clip!.sole ?? read.get(`chars/human_${verb}_${view}`)!.rows.bottom;
      expect(Math.abs(row('jog') - row('idle')), view).toBeLessThanOrEqual(1);
    }
  });

  test("a fight's word begins at the cell's top edge (world.ts)", () => {
    for (const [name, s] of figures) {
      const { p } = shown(s, read.get(name)!, 0);
      for (const share of [1, 0.5207]) expect(wordRow(p, s.h, share, () => { throw new Error('not asked'); }), name).toBe(p.y - (p.displayHeight * p.originY) / share);
    }
  });
});

describe('a sheet with a cell of its own', () => {
  test('carrying a stone (192) the patch lies under her feet, not half a body below them', () => {
    for (const view of ['front', 'left', 'back']) {
      const s = kit[`chars/human_carry_${view}`]!;
      const r = read.get(`chars/human_carry_${view}`)!;
      const { p, m } = shown(s, r, s.frames - 1);
      const sole = p.y + (r.soles.at(-1)! / 192 - p.originY) * p.displayHeight;
      expect(m.drawnSole(p)[1]).toBeCloseTo(sole, 9);
      expect(m.standingSole(p)[1]).toBeCloseTo(p.y + (standSole(r.soles) / 192 - p.originY) * p.displayHeight, 9);
      // as it was: 40 art px and more under her
      const was = p.y + (94.7 / 128 - p.originY) * p.displayHeight + (r.soles.at(-1)! - 94.7) * (p.displayHeight / 128);
      expect((was - sole) * 4).toBeGreaterThan(40);
      // the glow is laid from as far over her sole as on the sheet she stands on, whatever she holds over her head
      const stand = read.get(`chars/human_idle_${view}`)!;
      const onGround = (of: Sheet, rows: typeof r.rows): number => of.clip!.anchor[1] - glowRow(of.h, () => rows, her(of));
      expect(onGround(s, r.rows)).toBeCloseTo(onGround(kit[`chars/human_idle_${view}`]!, stand.rows), 9);
    }
  });

  // the same body drawn at 67 rows, once in each cell, on the same ground point
  const body = (h: number, ground: number) => {
    const rows = { top: ground + 13 - 67, bottom: ground + 12, h };
    return { s: { h, clip: { verb: 'jog', anchor: [0, ground] as [number, number], fit_permille: 1000 } }, r: { rows, soles: [rows.bottom + SOLE_BELOW_BOTTOM, rows.bottom - 2 + SOLE_BELOW_BOTTOM] } };
  };
  test('one drawing cut at 72 x 88 and at 192 puts the patch, the light, the glow and the shadow on the same rows', () => {
    const [small, large] = [body(88, 72), body(192, 166)].map(({ s, r }) => [0, 1].map((f) => {
      const { p, m } = shown(s, r, f);
      const ground = shown(s, r, f, 3);
      return [m.drawnSole(p)[1], m.standingSole(p)[1], m.soleOf(p)[1], ground.m.gaitGround(ground.p)![1]];
    }));
    small!.forEach((rows, f) => rows.forEach((v, i) => expect(v).toBeCloseTo(large![f]![i]!, 9)));
    // and the patch on the drawn sole
    const { s, r } = body(88, 72);
    const { p, m } = shown(s, r, 0);
    expect(m.drawnSole(p)[1]).toBeCloseTo(200 + 12 * (1 / 5.36) + (SOLE_BELOW_BOTTOM / 5.36), 9);
    // the glow is laid from the same share of her height as in the first drawing
    expect(r.soles[0]! - glowRow(88, () => r.rows)).toBeCloseTo((23 / 96) * 67, 9);
  });

  test('in a room its soles stand where the first drawing stood them', () => {
    const { r } = body(88, 72);
    const lay = clipLay({ h: 88, density: 4, clip: { fit_permille: 1000 } }, r.rows.bottom);
    expect((lay.origin * 88 - (r.rows.bottom + 1)) * lay.scale).toBeCloseTo(6.75, 9);
    expect(clipLay({ h: 88, density: 4 }, r.rows.bottom, 1.4).origin * 88).toBeCloseTo(r.rows.bottom + 1, 9);
  });

  test("a fight's word begins as high over her as over the first drawing", () => {
    const over = (s: Pick<Sheet, 'h' | 'clip' | 'stride'>, r: ReturnType<typeof rowsOf>, share: number, race = ''): number => {
      const { p } = shown(s, r, 0);
      return p.y + (r.soles[0]! / s.h - p.originY) * p.displayHeight - wordRow(p, s.h, share, () => r.rows, race === 'human' ? { ...her(s), facing: 'down' } : undefined);
    };
    const { s, r } = body(88, 72);
    const cut = over(s, r, 4 / 5.36);
    for (const race of ['human', 'elf', 'skeleton']) {
      const name = `chars/${race}_idle_front`;
      const stand = kit[name]!;
      expect(Math.abs(cut - over(stand, read.get(name)!, ((4 / 5.36) * stand.clip!.fit_permille!) / 1000, race)), race).toBeLessThan(0.6);
    }
  });

  test('over the woman a word stands as far from her hair as over the first human drawing, and her glow is one height over her sole, on every sheet of hers', () => {
    // hair to word over the first human drawing, art px (its standing sheets: rows 22 to 117, ground rows 99, 100 and 101, fits 0.698, 0.719 and 0.740)
    const was = { front: 58.9, left: 58.1, back: 57.4 };
    const facing = { front: 'down', left: 'left', back: 'up' } as const;
    const where = new Map<string, number>();
    let seen = 0;
    for (const [name, s] of figures) {
      const at = /^chars\/human_(\w+)_(front|left|back)$/.exec(name);
      if (!at || !s.clip) continue;
      const view = at[2] as keyof typeof was;
      const r = read.get(name)!;
      const { p } = shown(s, r, 0);
      // over the ground point, world units: one place in a view on every sheet, a gait's and a knock's too
      const word = p.y - wordRow(p, s.h, 4 / 5.36, () => r.rows, { ...her(s), facing: facing[view] });
      const glow = (s.clip.anchor[1] - glowRow(s.h, () => r.rows, her(s))) * ((s.clip.fit_permille ?? 1000) / 1000);
      for (const [what, v] of [[`word ${view}`, word], ['glow', glow]] as const) {
        if (!where.has(what)) where.set(what, v);
        // the edge of a row is not scaled with a sheet's fit: 0.3 of a row for the glow, 0.07 world units (0.3 art px) for the word at most
        expect(Math.abs(v - where.get(what)!), `${what} ${name}`).toBeLessThan(what === 'glow' ? 0.3 : 0.07);
      }
      if (at[1] === 'idle') {
        expect(r.rows.bottom - r.rows.top + 1, name).toBe(HER_ROWS);
        expect(Math.abs(r.rows.bottom - her(s).sole), name).toBeLessThanOrEqual(1);
        const hair = p.y + (r.rows.top / s.h - p.originY) * p.displayHeight;
        expect(Math.abs((hair - (p.y - word)) * 4 - was[view]), name).toBeLessThan(0.1);
      }
      seen++;
    }
    expect(seen).toBeGreaterThan(15);
  });

  test('her standing body is read from her standing sheet and laid on the ground point of the sheet she shows', () => {
    const sprites = Object.fromEntries(Object.entries(kit).map(([n, s]) => [`core/base-kit:${n}`, s])) as never;
    for (const name of ['idle_front', 'jog_front', 'run_front', 'carry_left', 'hit_heavy_back']) {
      expect(standingBodyOf(sprites, 'core/human', `core/base-kit:chars/human_${name}`), name).toEqual(her(kit[`chars/human_${name}`]!));
    }
    // the same sheet with a torch in the hand goes by a name of its own
    expect(standingBodyOf(sprites, 'core/human', `${TORCH_PREFIX}core/base-kit:chars/human_idle_front`)).toEqual(her(kit['chars/human_idle_front']!));
    // the elf and the skeleton fill the first drawing's rows and keep its numbers
    for (const race of ['elf', 'skeleton']) expect(standingBodyOf(sprites, `core/${race}`, `core/base-kit:chars/${race}_idle_front`), race).toBeUndefined();
  });

  test("the torch's patch is taken only from pictures of whole cells", () => {
    expect(whole({ width: 128, height: 128 }, 72, 88)).toBe(false);
    expect(whole({ width: 72 * 28, height: 88 }, 72, 88)).toBe(true);
    expect(whole({ width: 72 * 28, height: 88 }, 128, 128)).toBe(false);
    expect(whole({ width: 1008, height: 44 }, 36, 44)).toBe(true);
    expect(whole({ width: 64, height: 64 }, 36, 44)).toBe(false);
    expect(whole({ width: 32, height: 32 }, 128, 128)).toBe(false);
    for (const [name, s] of Object.entries(kit)) if (/^chars\/(human|elf|skeleton)_(torch|hit|idle|jog|slow_walk)_/.test(name)) {
      const png = readPng(fileURLToPath(new URL(s.file, KIT)));
      expect(whole(png, s.w, s.h), name).toBe(true);
    }
  });
});
