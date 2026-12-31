import { describe, expect, test } from 'vitest';
import type { Bundle } from '@game/kernel';
import { checkObjectSizes, placedProps } from '../src/object-sizes-check.js';
import { ART_PX_PER_M, OBJECT_SIZES, artHeightOf, bandOf, sizeProblem, type ObjectSize } from '../src/kit/object-sizes.js';
import { runCheck } from '../src/check.js';

const with_ = (path: string, row: Partial<ObjectSize>): Record<string, ObjectSize> => ({ ...OBJECT_SIZES, [path]: { ...OBJECT_SIZES[path]!, ...row } });
const without = (path: string): Record<string, ObjectSize> => Object.fromEntries(Object.entries(OBJECT_SIZES).filter(([k]) => k !== path));

describe('the band of a real height beside the figure of 50 art px and 1.75 m', () => {
  test('a metre is 28.6 art px', () => expect(ART_PX_PER_M).toBeCloseTo(28.57, 2));
  test('over half a metre: within 15% of life', () => {
    expect(bandOf(2)[0]).toBeCloseTo(48.57, 2);
    expect(bandOf(2)[1]).toBeCloseTo(65.71, 2);
  });
  test('half a metre and under: life to twice life', () => {
    expect(bandOf(0.4)[0]).toBeCloseTo(11.43, 2);
    expect(bandOf(0.4)[1]).toBeCloseTo(22.86, 2);
  });
});

describe('a prop placed on a painted land is held to the figure', () => {
  test('every row of the table stands in its band or names the day the owner picked it', () => {
    for (const path of Object.keys(OBJECT_SIZES)) expect(sizeProblem(path), path).toBeUndefined();
  });
  test('small mushrooms at 64 (their sheet\'s own rows until 19.12) fail', () => {
    expect(sizeProblem('props/mushrooms_small', with_('props/mushrooms_small', { art: 64 }))).toMatch(/drawn 64 art px tall/);
  });
  test('a fire ring lies flat: it is held by its width, so a built fire 24 wide fails and 51 stands', () => {
    expect(sizeProblem('props/campfire_lit', with_('props/campfire_lit', { flat: { m: 1.8, art: 24 } }))).toMatch(/drawn 24 art px wide/);
    expect(sizeProblem('props/campfire_unlit', with_('props/campfire_unlit', { flat: { m: 1.8, art: 24 } }))).toMatch(/wide/);
    expect(sizeProblem('props/campfire_lit')).toBeUndefined();
    expect(OBJECT_SIZES['props/campfire_lit']!.flat!.art).toBe(51);
  });
  test('a prop with no row fails', () => expect(sizeProblem('props/new_thing')).toMatch(/no row/));
  test('only a dated pick of the owner stands outside the band', () => {
    expect(sizeProblem('props/tree_oak', with_('props/tree_oak', { pick: undefined }))).toMatch(/art px tall/);
    expect(sizeProblem('props/tree_oak', with_('props/tree_oak', { pick: 'yes' }))).toMatch(/no date/);
  });
  test('a drawn variant takes its base\'s row', () => {
    expect(artHeightOf('props/herb_plant_b')).toBe(OBJECT_SIZES['props/herb_plant']!.art);
    expect(sizeProblem('props/campfire_lit_c')).toBeUndefined();
  });
});

describe('the check over the real map', () => {
  const { bundle, origin } = runCheck().assembled;
  const b = bundle as Bundle;
  const errors = (table: Record<string, ObjectSize>) => checkObjectSizes(b, origin, table);
  test('it reaches props, nodes and their stages, dig spots, camps and the plan\'s cover', () => {
    const placed = [...placedProps(b).keys()].map((r) => r.slice(r.indexOf(':') + 1));
    for (const p of ['props/standing_stone', 'props/mushroom_patch', 'props/stump', 'props/fig_tree_empty', 'props/dig_spot', 'props/shelf', 'props/mushrooms_small', 'props/campfire_lit']) expect(placed).toContain(p);
    expect(placed).not.toContain('props/crossing_mark');
  });
  test('the land as it stands has no finding', () => expect(errors({ ...OBJECT_SIZES })).toEqual([]));
  test('mushrooms_small at 64, or with no row, is an error', () => {
    for (const table of [with_('props/mushrooms_small', { art: 64 }), without('props/mushrooms_small')]) {
      const found = errors(table);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({ level: 'error', where: 'art.size.core/base-kit:props/mushrooms_small' });
    }
  });
});
