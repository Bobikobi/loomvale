/** The distance table follows common sense: loud things carry further, nearer is never quieter, and nothing is cut off as she walks away. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { BedId } from '../../src/audio/beds';
import { heardBy } from '../../src/audio/heard';
import { carried, DISTANCES, type DistanceId, HIGHS, NO_PLACE, ROW_OF, sideOf, type Reach, type SoundRow } from '../../src/audio/distance';
import { type Bird, BIRDS } from '../../src/audio/nature-schedule';
import { WILD_CARDS, type WildVoice } from '../../src/audio/wild-calls';
import type { NatureVoice } from '../../src/audio/nature-voices';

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
  for (const why of [...rows.map(([, row]) => row.why), ...Object.values(NO_PLACE).map((row) => row.why)]) expect(why.split(' ').length).toBeLessThanOrEqual(6);
  expect(new Set<DistanceId>(rows.map(([id]) => id as DistanceId)).size).toBe(rows.length);
});

describe('a sound keeps to its side of the wall', () => {
  test.each(rows)('%s', (id, row: SoundRow) => {
    const name = id as DistanceId;
    // whatever the world or another player does outside, she hears none of it in a house, right at its door
    for (const owner of ['world', 'other'] as const) expect(heardBy(name, { owner, tiles: 0 }, true)).toBeNull();
    // and what is heard where she stands is what may be made there
    expect(heardBy(name, { tiles: 0 }, true) !== null, 'in a room').toBe(row.where !== 'outside');
    expect(heardBy(name, { owner: 'world', tiles: 0 }) !== null, 'on the street').toBe(row.where !== 'house');
  });

  test('a sound for both sides says why, and through a roof come the rain and the thunder alone', () => {
    const reasons = [...rows.map(([, row]) => (row as SoundRow).where), ...Object.values(NO_PLACE).map(({ where }) => where)].filter((where) => typeof where === 'object');
    for (const { both } of reasons) expect(both.length).toBeGreaterThan(5);
    expect(Object.entries(NO_PLACE).filter(([, { where }]) => typeof where === 'object' && where.both.includes('roof')).map(([id]) => id)).toEqual(['rain', 'thunder']);
  });
});

test('the side follows where it stands: none in the middle, never one ear alone, and no jump as she walks past', () => {
  for (const [, { whole }] of rows) {
    expect(sideOf(0, 5, whole)).toBe(0);
    let was = sideOf(-60, 60, whole);
    expect(was).toBeGreaterThan(-0.7);
    for (let dx = -60; dx <= 60; dx += 0.05) {
      const now = sideOf(dx, Math.hypot(dx, 1), whole);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(0.05);
      was = now;
    }
  }
});

/** What the order of the table forbids: a small steady water heard as far as an axe. */
const outOfOrder = (water: Reach, axe: Reach): boolean => water.gone >= axe.gone || [2, 4, 8, 16].some((tiles) => carried(water, tiles).level > carried(axe, tiles).level);

test('a river that carries as far as an axe is refused, and the brook stands', () => {
  expect(outOfOrder({ whole: 4, gone: 24 }, DISTANCES.work)).toBe(true);
  expect(outOfOrder(DISTANCES.brook, DISTANCES.work)).toBe(false);
});

const src = join(import.meta.dirname, '../../src');
const read = (file: string) => readFileSync(join(src, file), 'utf8');

test('every bed, call and effect of the world has a row or a reason for none', () => {
  const place: Record<BedId | NatureVoice | WildVoice | Bird | 'purr', DistanceId | keyof typeof NO_PLACE> = {
    fire: 'bigFire', stream: 'brook', prowl: 'prowl', songbird: BIRDS.songbird.row, dove: BIRDS.dove.row, woodpecker: BIRDS.woodpecker.row, owl: 'owl', frog: 'frogs', insects: 'insects', leaves: 'leaves',
    sparrow: 'sparrow', 'sparrow-lift': 'sparrow', crow: 'crow', 'crow-lift': 'wings', roe: 'roe', 'roe-run': 'landing', 'hare-run': 'hare', 'hare-thump': 'hare', purr: 'purr',
  };
  for (const row of Object.values(place)) expect(row in DISTANCES || row in NO_PLACE, row).toBe(true);
  // and every row is some sound's: by its effect, or named where the sound is made
  const makers = ['soundscape.ts', 'sign-boards.ts', 'telegraph.ts', 'scenes/world.ts', 'audio/nature-schedule.ts'].map(read).join('\n');
  const used = new Set<string | null>([...Object.values(ROW_OF), ...Object.values(place)]);
  for (const { call, flee } of Object.values(WILD_CARDS)) for (const own of [call, flee]) if (own) expect(place[own.voice], own.voice).toBe(own.row);
  for (const [id] of rows) expect(used.has(id) || makers.includes(`DISTANCES.${id}`) || makers.includes(`'${id}')`), id).toBe(true);
});

test('no scene sets the side or the way of an effect by itself: it says where the sound stands', () => {
  const own = /sound\.sfx\([^;]*\bpan\b/;
  expect(own.test("sound.sfx('snap', { gain: 0.6, pan: (x - this.player.x) / 40 });")).toBe(true);
  for (const file of ['scenes/world.ts', 'scenes/room.ts', 'ui/feedback.ts', 'sign-boards.ts']) expect(read(file), file).not.toMatch(own);
});
