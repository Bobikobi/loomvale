import { describe, expect, test } from 'vitest';
import { appearPictures, LEAN, LEAN_SPREAD, LIT_LEFT, LIT_RIGHT, MIRRORED, mirroredAt, plantLook } from '../src/plantlook';

describe('how a tuft stands', () => {
  const looks = Array.from({ length: 400 }, (_, i) => plantLook(i % 20, Math.floor(i / 20)));

  test('the same tile always stands the same way', () => {
    expect(plantLook(16, 9)).toEqual(plantLook(16, 9));
  });

  test('about half are flipped, and neighbours differ', () => {
    const flipped = looks.filter((l) => l.flip).length / looks.length;
    expect(flipped).toBeGreaterThan(0.4);
    expect(flipped).toBeLessThan(0.6);
    expect(new Set(looks.map((l) => `${l.dx},${l.dy}`)).size).toBeGreaterThan(60);
  });

  test('one lean leads: every tuft leans the wind\'s way within the spread, and the mean is the lean', () => {
    for (const l of looks) {
      expect(l.angle).toBeGreaterThanOrEqual(LEAN - LEAN_SPREAD);
      expect(l.angle).toBeLessThanOrEqual(LEAN + LEAN_SPREAD);
    }
    const mean = looks.reduce((a, l) => a + l.angle, 0) / looks.length;
    expect(Math.abs(mean - LEAN)).toBeLessThan(0.6);
  });

  test('a tuft stays within its tile', () => {
    for (const l of looks) {
      expect(Math.abs(l.dx)).toBeLessThanOrEqual(12);
      expect(Math.abs(l.dy)).toBeLessThanOrEqual(3);
    }
  });
});

describe('which natural things stand mirrored', () => {
  const tiles = Array.from({ length: 400 }, (_, i) => [i % 20, Math.floor(i / 20)] as const);

  test('the same tile always gives the same answer', () => {
    for (const [x, y] of tiles) expect(mirroredAt('dead_tree', x, y)).toBe(mirroredAt('dead_tree', x, y));
  });

  test('a thing drawn lit from the left never stands mirrored, one lit from the right always does (the valley\'s sun is on the left)', () => {
    for (const name of LIT_LEFT) expect(tiles.some(([x, y]) => mirroredAt(name, x, y))).toBe(false);
    for (const name of LIT_RIGHT) expect(tiles.every(([x, y]) => mirroredAt(name, x, y))).toBe(true);
  });

  test('about half of the kinds with no lit side are mirrored, and the choice is the tile\'s, not the kind\'s', () => {
    const flipped = tiles.filter(([x, y]) => mirroredAt('dead_tree', x, y)).length / tiles.length;
    expect(flipped).toBeGreaterThan(0.4);
    expect(flipped).toBeLessThan(0.6);
    for (const name of MIRRORED) expect(tiles.every(([x, y]) => mirroredAt(name, x, y) === mirroredAt('dead_tree', x, y))).toBe(true);
  });

  test('a sign, a building or a made thing never is', () => {
    for (const name of ['sign', 'shop_sign_food', 'house_small', 'market_stall', 'lantern_post', 'ruin_arch', 'standing_stone', 'totem', 'fence']) {
      expect(tiles.some(([x, y]) => mirroredAt(name, x, y))).toBe(false);
    }
  });
});

describe('the picture of a node a reaction makes appear', () => {
  const slot = (id: string, sprite: string) => ({ id, def: { sprite } });
  test('deals the drawn variants in turn, so two neighbours differ, and leaves a sprite with one drawing alone', () => {
    const slots = [slot('a#0', 'k:props/berries_fallen'), slot('m#0', 'k:props/mushroom_patch'), slot('a#1', 'k:props/berries_fallen'), slot('a#2', 'k:props/berries_fallen')];
    const got = appearPictures(slots, (ref) => ref === 'k:props/berries_fallen_b');
    expect([...got.values()]).toEqual(['k:props/berries_fallen', 'k:props/mushroom_patch', 'k:props/berries_fallen_b', 'k:props/berries_fallen']);
  });
});
