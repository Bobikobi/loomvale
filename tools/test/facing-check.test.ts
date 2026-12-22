/** A left sheet faces left (tools/src/facing-check.ts): the shipped sheets pass, and each of them mirrored, as two shipped until 22.12, fails. */
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { assemble } from '../src/assemble';
import { checkFacing, facingRatio, facings, headOf } from '../src/facing-check';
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
