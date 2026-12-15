/**
 * The tile check and the body disagree: 23 open tiles in a column, a trunk foot circle on tile 12, and the held walk stops after 13.
 * `tileRun` is what a rig that picked its route by the tile check believed; `walkRun` is the real walker over the same tiles and discs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { LIGHT_STEP_MS, tileRun, walkRun } from '../src/route-run';
import { ART_PX, type Disc, type Open } from '../src/walking';

/** A column of open tiles at x = 5, rows 0 to 22, walls everywhere else (the walk box is 28 px wide, the column 64). */
const column: Open = (x, y) => x === 5 && y >= 0 && y <= 22;
const SOUTH = [0, 1] as const;
/** A foot circle on the middle of tile (5, 12), radius 24 px: wider than the gap the box needs beside it in a 64 px column. */
const trunk: Disc = { x: 5.5 * ART_PX, y: 12.5 * ART_PX, r: 24 };

describe('a straight run: the tile check against the feet', () => {
  test('the tile check counts every open tile of the column', () => {
    expect(tileRun([5, -1], SOUTH, column)).toBe(23);
  });

  test('with no disc the walker crosses them all', () => {
    expect(walkRun([5, -1], SOUTH, column, [], { cap: 40 })).toBe(23);
  });

  test('a foot circle on tile 12 stops her at 13 where the tile check says 23', () => {
    const feet = walkRun([5, -1], SOUTH, column, [trunk], { cap: 40 });
    expect(tileRun([5, -1], SOUTH, column)).toBe(23);
    expect(feet).toBe(13);
  });

  test('a run in the open is capped', () => {
    expect(tileRun([0, 0], SOUTH, () => true, 10)).toBe(10);
    expect(walkRun([0, 0], SOUTH, () => true, [], { cap: 10 })).toBe(10);
  });
});

describe('the pace the run assumes', () => {
  test('the default tile time is the params file\'s empty-handed step, not the game\'s loaded 406', () => {
    const params = JSON.parse(readFileSync(join(__dirname, '../../content/core/params.json'), 'utf8')) as { [k: string]: unknown };
    const find = (o: unknown): number | undefined => {
      if (o === null || typeof o !== 'object') return undefined;
      const r = o as Record<string, unknown>;
      const light = r.light_step_ms as { value?: number } | undefined;
      if (light && typeof light.value === 'number') return light.value;
      for (const v of Object.values(r)) { const f = find(v); if (f !== undefined) return f; }
      return undefined;
    };
    expect(find(params)).toBe(LIGHT_STEP_MS);
    expect(walkRun([5, -1], SOUTH, column, [trunk], { cap: 40 })).toBe(walkRun([5, -1], SOUTH, column, [trunk], { cap: 40, stepMs: LIGHT_STEP_MS }));
  });
});
