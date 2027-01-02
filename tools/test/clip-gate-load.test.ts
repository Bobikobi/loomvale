import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { CAMERA_DEG, type ClipMeta, checkMeta, gamePace } from '../src/clip-gate';
import { checkCarryLoad } from '../src/clip-gate-load';
import { REPO_ROOT } from '../src/load';

const { params } = JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/params.json'), 'utf8')) as {
  params: { load: { base: { value: number }; max_permille: { value: number }; heavy_step_ms: { value: number }; light_step_ms: { value: number } }; per_point: { might: { value: number } }; liftables: Record<string, { weight: { value: number } }> };
};
const HEAVY = params.load.heavy_step_ms.value;
const LIGHT = params.load.light_step_ms.value;
const STONE = params.liftables['core/large-stone']!.weight.value;
const load = { carries: 'core/large-stone', weight: STONE, might: 1 };

const carry = (ms: number, change: Partial<ClipMeta> = {}): ClipMeta => ({
  body: 'figure-carry', view: 'front', load, elev_deg: CAMERA_DEG, art_px_scale: 1, studio: 'a test render', pace_ms_per_tile: ms, ground_speed_art_px_per_s: 64000 / ms,
  poses: 10, cycle_ms: 828, steps_per_cycle: 2, facings: 4, heading_samples: [{ heading_deg: 180, facing_deg: 180 }], ...change,
});
const failed = (meta: ClipMeta): string[] => checkMeta(meta).filter((c) => !c.pass).map((c) => c.id);

describe('a walk under a heavy object', () => {
  test("its pace is the content's own number for a heavy load", () => {
    expect(gamePace('figure-carry')).toEqual({ ms: HEAVY, source: expect.stringMatching(/^content\/core\/params\.json:\d+$/) });
    expect(HEAVY).toBeGreaterThan(LIGHT);
  });

  test('a carry at the heavy pace passes, the same clip at the light walk fails', () => {
    expect(failed(carry(HEAVY))).toEqual([]);
    expect(failed(carry(LIGHT))).toEqual(['pace', 'ground-speed']);
  });

  test('a clip that does not name its load is no carry', () => {
    expect(failed(carry(HEAVY, { load: undefined }))).toEqual(['load']);
  });

  test('a plain walk owes no load, and the heavy pace is not its own', () => {
    expect(failed(carry(LIGHT, { body: 'figure-walk', load: undefined }))).toEqual([]);
    expect(failed(carry(HEAVY, { body: 'figure-walk' }))).toEqual(['pace', 'ground-speed']);
  });
});

describe('the load line', () => {
  /** The least might that carries the stone within the limit. */
  const enough = Math.ceil((STONE - params.load.base.value) / params.per_point.might.value);

  test('the large stone is over the limit at one point of might, and says so with its numbers', () => {
    expect(checkCarryLoad(load)).toMatchObject({ id: 'load', pass: true, value: { counted: STONE, limit: params.load.base.value + params.per_point.might.value, over: true } });
  });

  test.each([
    ['nothing named', undefined],
    ['no might', { carries: 'core/large-stone', weight: STONE }],
    ['no weight', { carries: 'core/large-stone', might: 1 }],
    ['a stone for one hand', { carries: 'core/stone', weight: 90, might: 1 }],
    ['an object the game has not', { carries: 'core/anvil', weight: 90, might: 1 }],
    ['less than the stone weighs', { ...load, weight: STONE - 1, might: 0 }],
    ['a figure strong enough to walk on', { ...load, might: enough }],
    ['a race the game has not', { ...load, race: 'core/giant' }],
    ['a name that leaves the folder', { ...load, race: 'core/../params' }],
  ])('%s fails', (_name, value) => {
    expect(checkCarryLoad(value).pass).toBe(false);
  });

  test('the most that might can lift passes, one more is a load the game refuses', () => {
    const most = Math.floor(((params.load.base.value + params.per_point.might.value) * params.load.max_permille.value) / 1000);
    expect(checkCarryLoad({ ...load, weight: most }).pass).toBe(true);
    expect(checkCarryLoad({ ...load, weight: most + 1 })).toMatchObject({ pass: false, value: { problem: `might 1 lifts at most ${most}` } });
  });

  test("a light frame counts less of the weight: the elf's stone is not heavy where the human's is", () => {
    expect(checkCarryLoad({ ...load, race: 'core/human' }).pass).toBe(true);
    expect(checkCarryLoad({ ...load, race: 'core/elf' })).toMatchObject({ pass: false, value: { counted: Math.floor(STONE * 0.8) } });
  });
});
