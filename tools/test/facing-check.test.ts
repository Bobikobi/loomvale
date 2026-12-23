/** A left sheet faces left (tools/src/facing-check.ts): the shipped sheets pass, and each of them mirrored, as two shipped until 22.12, fails. */
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { assemble } from '../src/assemble';
import { VIEW_BAR, checkFacing, facingRatio, facings, headOf, viewHeadOf, viewHeads, viewRatio } from '../src/facing-check';
import { loadAll } from '../src/load';
import { readPng } from '../src/pngcache';

const assembled = assemble(loadAll().files);
const all = facings(assembled);

/** One cell mirrored in place. */
function turned(file: string, w: number, h: number, cell: number): PNG {
  const src = readPng(file);
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src.data.copy(out.data, (y * w + x) * 4, (y * src.width + cell * w + (w - 1 - x)) * 4, (y * src.width + cell * w + (w - 1 - x)) * 4 + 4);
  return out;
}

describe('the way a left sheet faces', () => {
  test('every left clip of the three races is judged and faces left, with room to spare', () => {
    for (const race of ['human', 'elf', 'skeleton']) expect(all.filter((f) => f.name.startsWith(`chars/${race}_`)).length, race).toBeGreaterThan(12);
    expect(checkFacing(assembled)).toEqual([]);
    expect(Math.max(...all.map((f) => f.ratio))).toBeLessThan(0.96);
  });

  test('every one of them mirrored is refused, the two that shipped so among them', () => {
    const kept: string[] = [];
    for (const f of all) {
      const kit = assembled.kits[f.kitId]!;
      const s = kit.sprites[f.name]!;
      const core = assembled.kits['core/base-kit']!;
      const r = Object.values(core.sprites).find((g) => g.clip?.view === 'left' && g.clip.verb === 'hit' && g.clip.race === s.clip!.race)!;
      const ratio = facingRatio(headOf(turned(join(kit.dir, s.file), s.w, s.h, f.cell), s.w, s.h)!, headOf(readPng(join(core.dir, r.file)), r.w, r.h)!);
      if (ratio < 1) kept.push(`${f.name} ${ratio.toFixed(2)}`);
    }
    expect(kept).toEqual([]);
    expect(all.map((f) => f.name)).toEqual(expect.arrayContaining(['chars/skeleton_jog_left', 'chars/elf_dig_left']));
  });
});

describe('the side a front or back sheet shows', () => {
  const heads = viewHeads(assembled);
  const ratios = heads.map((q) => ({ name: q.name, ratio: viewRatio(q, heads) }));

  test('every front and back clip of the three races is judged and shows its own side, with room to spare', () => {
    for (const race of ['human', 'elf', 'skeleton']) expect(heads.filter((q) => q.name.startsWith(`chars/${race}_`)).length, race).toBeGreaterThan(20);
    expect(ratios.filter((r) => r.ratio === undefined)).toEqual([]);
    expect(ratios.filter((r) => r.ratio! > 1.15)).toEqual([]);
  });

  test("the skeleton's front run that showed its back until 23.12 is refused", () => {
    const cell = readPng(join(import.meta.dirname, 'fixtures/facing/skeleton_run_front_cell0.png'));
    const wrong = { kitId: 'core/base-kit', name: 'chars/skeleton_run_front', file: '', race: 'core/skeleton', view: 'front' as const, head: viewHeadOf(cell, 128, 128)! };
    expect(viewRatio(wrong, heads)).toBeGreaterThan(VIEW_BAR + 0.1);
  });

  test('put under the other view, all but a few of them are refused', () => {
    // a sheet under the wrong view reads the inverse of its ratio
    const missed = ratios.filter((r) => 1 / r.ratio! < VIEW_BAR).map((r) => `${r.name} ${r.ratio!.toFixed(2)}`);
    expect(missed.length, missed.join(', ')).toBeLessThanOrEqual(8);
  });
});
