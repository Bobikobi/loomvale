/** Before the rain is filmed: at each stand the animals it is of stay calm to the end without the rain, and go to their trees with it (tools/src/calm-without.ts; the script asks the same and opens no browser until it holds). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

import { crownTiles } from '../../game/src/painted-wild';
import { type Land, answers, notToFilm } from '../src/calm-without';
import { REPO_ROOT } from '../src/load';
import { type RainStand, STANDS, rainFall, standOf } from '../src/rain-film-stands';
import { SHELTER } from '../src/shelter-trees';
import { type Valley, valley } from './helpers/picture.js';
import { loadBundle } from './helpers/world.js';

let v: Valley;
let land: Land;
beforeAll(async () => {
  v = await valley(loadBundle());
  land = { shut: v.shut, crowns: [...crownTiles(JSON.parse(readFileSync(join(REPO_ROOT, SHELTER), 'utf8')), 'valley-v1', v.scene.cell, 1, 1, v.b.map.width).keys()] };
}, 120_000);
const lacks = (p: RainStand): string[] => notToFilm(v.b, land, v.start, standOf(v.b, p), rainFall);

describe('the stands of the rain film', () => {
  test('a deer, a hare, a crow and a sparrow between them', () => expect(new Set(STANDS.flatMap((p) => Object.keys(p.cast)))).toEqual(new Set(['roe', 'hare', 'crow', 'sparrow'])));

  test.each(STANDS)('$name: calm without the rain, and to their trees with it', (p) => {
    expect(lacks(p)).toEqual([]);
    const got = answers(v.b, land, v.start, standOf(v.b, p), rainFall);
    for (const a of got) console.log(`ANSWER ${p.name}: ${a.kind}#${a.spot} sets off ${a.with} ms after the first drop`);
    expect(got.map((a) => a.kind.replace('core/', ''))).toEqual(Object.keys(p.cast));
    // no two in one picture of the film, 30 a second
    expect(new Set(got.map((a) => a.with)).size).toBe(got.length);
  });

  test('a stand beside the animals is refused: from (4,12) the deer minds her before the first drop', () => {
    const why = lacks({ ...STANDS[0]!, stand: [4, 12] });
    console.log(`REFUSED ${why.join(' ; ')}`);
    expect(why.length).toBeGreaterThan(0);
  });
});
