/** The player in a house stands as tall in every sheet, with the soles on the ground point: the sheets draw the same person at different heights and rows. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPng } from '../../tools/src/pngcache';
import { SOLE_BELOW_BOTTOM, bottomRow, standTall, topRow } from '../src/contact';
import { BODY } from '../src/room-house';

const chars = join(__dirname, '../../content/kit/core/chars');
/** The bare walk sheets of the three races: their standing frame is the last one. */
const sheets = readdirSync(chars).filter((f) => /^(human|elf|skeleton)_reed-walker_(down|left|up)\.png$/.test(f));
const rowsOf = (f: string) => {
  const png = readPng(join(chars, f));
  const h = png.height, w = h;
  const at = (n: number, x: number, y: number): number => png.data[(y * png.width + n * w + x) * 4 + 3] ?? 0;
  const last = png.width / w - 1;
  return { top: topRow(last, w, h, at), bottom: bottomRow(last, w, h, at), h };
};

describe('the player in a house', () => {
  const rows = sheets.map(rowsOf);
  it('finds nine sheets that do not agree on a height, so one scale for all would make a figure grow or shrink as it stops', () => {
    expect(sheets).toHaveLength(9);
    const tall = rows.map((r) => r.bottom - r.top + 1);
    expect(Math.max(...tall) - Math.min(...tall)).toBeGreaterThan(10);
  });
  it('is a body tall in each of them, from the head to the sole on the ground point', () => {
    rows.forEach((r, i) => {
      const { scale, origin } = standTall(r, BODY)!;
      expect((r.bottom + 1 - r.top) * scale, sheets[i]).toBeCloseTo(BODY, 6);
      expect(origin * r.h, sheets[i]).toBeCloseTo(r.bottom + SOLE_BELOW_BOTTOM, 6);
    });
  });
  it('has no size to give for an empty frame', () => {
    expect(standTall({ top: -1, bottom: -1, h: 128 }, BODY)).toBeUndefined();
  });
});
