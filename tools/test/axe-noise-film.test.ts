/** Before the felling is filmed: at its stand the animals it is of stay calm for 12 s without the axe, and mind it with the axe (tools/src/calm-without.ts; the script asks the same and opens no browser until it holds). */
import { beforeAll, describe, expect, test } from 'vitest';
import { wildStep, wildWorld } from '@game/kernel';

import { type FellingStand, STANDS, axeOf, standOf } from '../src/axe-film-stands';
import { answers, notToFilm } from '../src/calm-without';
import { type Valley, valley } from './helpers/picture.js';
import { loadBundle } from './helpers/world.js';

let v: Valley;
beforeAll(async () => { v = await valley(loadBundle()); }, 120_000);
const lacks = (p: FellingStand): string[] => notToFilm(v.b, v.shut, v.start, standOf(v.b, p), axeOf(v.b, p));

describe('the stand of the felling film', () => {
  test('there is one', () => expect(STANDS.length).toBeGreaterThan(0));

  test.each(STANDS)('$tree from $stand: calm without the axe, and its answer comes from the axe', (p) => {
    expect(lacks(p)).toEqual([]);
    for (const a of answers(v.b, v.shut, v.start, standOf(v.b, p), axeOf(v.b, p))) console.log(`ANSWER ${p.tree} from ${p.stand}: ${a.kind}#${a.spot} minds the axe after ${a.with} ms, nothing without it`);
  });

  test('the stand that failed on 24.12 is refused: from (29,7) at 12:00 the animals beside her mind her before the first blow', () => {
    const bad: FellingStand = { tree: 'core/oak-trees#8', at: [29, 6], stand: [29, 7], minute: 720, wait: 2, look: [29, 7], who: [] };
    // the hares and birds in the picture round her when she is put there
    const s = structuredClone(v.start);
    s.player.at = [...bad.stand];
    const world = wildWorld(v.b, v.shut);
    wildStep(v.b, world, s, { face: [0, -1], gait: 'still', asleep: false }, standOf(v.b, bad).tick);
    bad.who = world.animals.filter((a) => a.stepped && a.kind !== 'core/trout' && Math.abs(a.c.at[0] - bad.stand[0]) <= 5 && Math.abs(a.c.at[1] - bad.stand[1]) <= 3).map((a) => a.spot);
    expect(bad.who.length).toBeGreaterThan(0);
    const why = lacks(bad);
    console.log(`REFUSED ${why.join(' ; ')}`);
    expect(why.some((q) => q.includes('not calm without the cause'))).toBe(true);
  });

  test('a stand that names no animal is refused', () => expect(lacks({ ...STANDS[0]!, who: [] })).toEqual(['no animal is named']));
});
