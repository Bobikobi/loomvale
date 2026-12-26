/**
 * Whose key draws what (DECISIONS 2026-12-23, one sky for all): the world's key draws the sky and nothing else, and every other draw stays on the
 * player's own. The values below were taken under kernel 0.59.0, before the sky left the player's key.
 */
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Bundle, type Seed, dayOf, draw, newState, reactionHolds, seaEventIndex, wakePocket, widenSeed } from '@game/kernel';

import { groupDraws } from '../src/wild/groups';
import { play } from '../../tools/src/random-player/player';
import { loadPixelBundle } from '../../tools/test/helpers/world.js';

const drawn = vi.hoisted(() => [] as { key: string; entity: string }[]);
vi.mock('../src/rng', async (load) => {
  const real = await load<typeof import('../src/rng')>();
  const seen = <A extends [Seed, string, number]>(f: (...a: A) => number) => (...a: A): number => {
    drawn.push({ key: a[0].join(), entity: a[1] });
    return f(...a);
  };
  return { ...real, draw: seen(real.draw), drawBasisPoints: seen(real.drawBasisPoints) };
});

let b: Bundle;
beforeAll(() => {
  b = loadPixelBundle();
});
beforeEach(() => {
  drawn.length = 0;
});

describe('whose key draws what', () => {
  test.each([1, 2])("a player at random, seed %i: under the player's key no sky, under the world's nothing else", (seed) => {
    const own = play(b, seed, 1500).state.seed.join();
    const sky = (entity: string): boolean => entity.startsWith('weather@') || entity.startsWith('sky@');
    const world = drawn.filter((d) => sky(d.entity));
    expect(world.length).toBeGreaterThan(0);
    expect(new Set(world.map((d) => d.key)).size).toBe(1);
    expect(world[0]!.key).not.toBe(own);
    expect(drawn.filter((d) => d.key === world[0]!.key && !sky(d.entity))).toEqual([]);
    const rest = drawn.filter((d) => d.key === own).map((d) => d.entity);
    // the wake, the find of a dig, a reaction's chance and the seat of prey that comes back
    for (const kind of [/^pocket$/, /#\d+$/, /^core\/fish-at-dusk@/, /^preyseat:/]) expect(rest.some((e) => kind.test(e)), String(kind)).toBe(true);
  });

  test('the draws that stay give what they gave before', () => {
    const seed = widenSeed(77);
    const range = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const passage = { id: 'test/bay', events: [{ weight: 5 }, { weight: 3 }, { weight: 2 }] } as unknown as Parameters<typeof seaEventIndex>[0];
    const pockets = { pockets: { a: {}, b: {}, c: {} } } as unknown as Bundle;
    const spot = { id: 'test/spot', x: 0, y: 0 } as unknown as Parameters<typeof reactionHolds>[3];
    const chance = { id: 'test/chance', when: { chance_pct: 40 } } as unknown as Parameters<typeof reactionHolds>[2];
    const s = newState(b, seed);
    const day = b.params.day_length_ms;
    expect(dayOf(b, day)).toBe(1);
    expect({
      wake: range.map((n) => wakePocket(pockets, widenSeed(n))).join(''),
      sea: range.map((n) => seaEventIndex(passage, seed, n)).join(''),
      groups: groupDraws(seed, 'wolf@3,4', 5),
      chance: range.map((n) => Number(reactionHolds(b, s, chance, spot, n * day))).join(''),
      fall: draw(seed, 'fall', 3),
    }).toEqual({ wake: 'abbabbcccaca', sea: '021111010220', groups: { bp: 4193, r: 1156785809 }, chance: '001101000101', fall: 3179964100 });
  });
});
