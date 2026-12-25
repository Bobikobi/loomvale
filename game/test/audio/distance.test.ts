/** The distance table follows common sense: loud things carry further, nearer is never quieter, and nothing is cut off as she walks away. */
import { expect, test } from 'vitest';
import { carried, DISTANCES, type DistanceId, HIGHS, NO_PLACE } from '../../src/audio/distance';

const rows = Object.entries(DISTANCES).map(([id, row]) => [id, row] as const);
/** The order as the owner's rule gives it; `louder` rows must all be heard further than `softer` ones. */
const further = (row: { gone: number }, than: { gone: number }) => row.gone > than.gone;

test('loud things carry further: bell and howl, the work and what falls, a big fire, the small sounds', () => {
  const ladder: { gone: number }[][] = [
    [DISTANCES.bell, DISTANCES.howl], [DISTANCES.fall, DISTANCES.work], [DISTANCES.bigFire], [DISTANCES.brook, DISTANCES.smallFire], [DISTANCES.body],
  ];
  for (let i = 1; i < ladder.length; i += 1) for (const loud of ladder[i - 1]!) for (const soft of ladder[i]!) expect(further(loud, soft)).toBe(true);
});

test.each(rows)('%s: whole beside it, never louder farther off, silent past its end, and nowhere cut off', (_id, row) => {
  expect(row.gone).toBeGreaterThan(row.whole);
  let was = carried(row, 0);
  expect(was).toEqual({ level: 1 });
  for (let tiles = 0.05; tiles < row.gone + 2; tiles += 0.05) {
    const now = carried(row, tiles);
    expect(now.level).toBeLessThanOrEqual(was.level);
    // a twentieth of a tile is a frame or two of a run: the level and the highs move by a hair
    expect(was.level - now.level).toBeLessThan(0.06);
    expect(now.highs ?? HIGHS[0]).toBeLessThanOrEqual(was.highs ?? HIGHS[0]);
    expect((now.highs ?? HIGHS[0]) / (was.highs ?? HIGHS[0])).toBeGreaterThan(0.93);
    if (tiles >= row.gone) expect(now.level).toBe(0);
    was = now;
  }
});

test('every row says why in a few words', () => {
  for (const why of [...rows.map(([, row]) => row.why), ...Object.values(NO_PLACE)]) expect(why.split(' ').length).toBeLessThanOrEqual(6);
  expect(new Set<DistanceId>(rows.map(([id]) => id as DistanceId)).size).toBe(rows.length);
});
