/**
 * Buildings name themselves (public #1517): the name shows near, goes away, and a press opens a card whose last line is "Built by <the maker's chosen name>".
 */
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { buildingCard, creditCard, nameOf, FAR_TILES, NEAR_TILES, nameShownAt, namedBuildings, tilesFrom, unnamedBuildings, type NamedBuilding } from '../src/building-names';

const b = loadBundle();
const house: NamedBuilding = { slot: 'a', name: 'A', x: 10, y: 10, w: 3, h: 3 };
const stall: NamedBuilding = { slot: 'b', name: 'B', x: 20, y: 10, w: 1, h: 1 };

describe('how far a tile is from a building', () => {
  test('inside is 0; beside it counts the gap on the longer axis', () => {
    expect(tilesFrom([11, 11], house)).toBe(0);
    expect(tilesFrom([14, 11], house)).toBe(2);
    expect(tilesFrom([9, 8], house)).toBe(2);
    expect(tilesFrom([16, 16], house)).toBe(4);
  });
});

describe('the name shows near and goes when she steps away', () => {
  test('within 3 tiles of the footprint it shows; at 4 it is gone', () => {
    expect(nameShownAt([12 + NEAR_TILES + 1, 11], [house])).toBeUndefined();
    expect(nameShownAt([12 + NEAR_TILES, 11], [house])).toBe('a');
  });
  test('a shown name stays out to 4 tiles and goes at 5, so it does not flicker on the edge', () => {
    expect(nameShownAt([12 + FAR_TILES, 11], [house], 'a')).toBe('a');
    expect(nameShownAt([12 + FAR_TILES + 1, 11], [house], 'a')).toBeUndefined();
    expect(nameShownAt([12 + FAR_TILES, 11], [house])).toBeUndefined();
  });
  test('the nearest of two shows, and a far one never does', () => {
    expect(nameShownAt([15, 10], [house, stall])).toBe('a');
    expect(nameShownAt([18, 10], [house, stall])).toBe('b');
    expect(nameShownAt([40, 40], [house, stall])).toBeUndefined();
  });
});

describe('the buildings of the core map', () => {
  const named = namedBuildings(b);
  test('houses, stalls and the bridge show a name', () => {
    const names = named.map((n) => n.name);
    for (const name of ["Elder Maru's house", "Pell's shop", 'Old bridge', 'Workshop stall', "Trainers' stall"]) expect(names, name).toContain(name);
  });
  test('no name, nothing shown: the town edge (its houses have no use yet) and the reserved corners show no name and have no card', () => {
    const slots = named.map((n) => n.slot);
    expect(named.map((n) => n.name)).not.toContain('Ruined house');
    for (const id of ['core/town-edge', 'core/town-corner', 'core/grove-clearing']) {
      expect(slots, id).not.toContain(id);
      expect(buildingCard(b, id), id).toBeUndefined();
      expect(nameShownAt([b.map.slots.find((s) => s.id === id)!.x, b.map.slots.find((s) => s.id === id)!.y], named), id).not.toBe(id);
    }
    expect(unnamedBuildings(b).find((u) => u.slot === 'core/town-edge')?.why).toMatch(/^held/);
  });
  test('a reserved corner shows no name, and is listed as unnamed with its reason', () => {
    expect(named.map((n) => n.slot)).not.toContain('core/town-corner');
    const un = unnamedBuildings(b);
    expect(un.find((u) => u.slot === 'core/town-corner')?.why).toMatch(/^reserved/);
    expect(un.map((u) => u.slot)).toContain('core/grove-clearing');
  });
  test('areas and resources never show a name', () => {
    const slots = new Map(b.map.slots.map((s) => [s.id, s]));
    for (const n of named) expect(['npc', 'building', 'restore']).toContain(slots.get(n.slot)!.kind);
  });
});

describe('the card a press opens', () => {
  test('the name, the slot\'s words, and one bottom line naming the maker as the maker set it', () => {
    const card = buildingCard(b, 'core/old-bridge')!;
    expect(card.title).toBe('Old bridge');
    expect(card.description).toBe('The bridge over the river, whole and open.');
    expect(card.builtBy).toBe(`Built by ${b.creators.core!.name}`);
  });
  test('the bottom line never speaks of waiting or mending', () => {
    for (const n of namedBuildings(b)) {
      const card = buildingCard(b, n.slot)!;
      expect(card.builtBy).toMatch(/^Built by \S/);
      expect(JSON.stringify(card)).not.toMatch(/Awaiting|restoration|Mended/i);
    }
  });
  test('a slot with no name has no card', () => {
    expect(buildingCard(b, 'core/town-corner')).toBeUndefined();
    expect(buildingCard(b, 'core/river-fishing')).toBeUndefined();
  });
});

describe('the town has one sign, and no building has one', () => {
  test('the map carries one sign: the town\'s, a post and a board on the same tile, whose words are the town square\'s', () => {
    const signs = b.map.props.filter((p) => p.sign !== undefined);
    expect(signs.map((p) => [p.sprite, p.x, p.y, p.solid])).toEqual([['core/base-kit:props/sign_town', 23, 4, true]]);
    const board = b.map.props.filter((p) => p.sprite === 'core/base-kit:props/sign_town_board');
    expect(board.map((p) => [p.x, p.y, p.solid])).toEqual([[23, 4, false]]);
    const square = b.map.slots.find((sl) => sl.id === signs[0]!.sign);
    expect(square?.description).toMatch(/^The town\./);
    // no sign at a building: nothing else on the map hangs a sign
    expect(b.map.props.filter((p) => /sign_hanging/.test(p.sprite))).toEqual([]);
  });
});


describe('nobody loses a credit: a resource or camp a creator made opens the same card', () => {
  const slotOf = (id: string) => b.map.slots.find((x) => x.id === id)!;
  const res = Object.values(b.resources).find((r) => !['npc', 'building', 'restore'].includes(slotOf(r.place.slot)?.kind ?? 'npc') && nameOf(b, slotOf(r.place.slot)) !== undefined)!;
  test('core\'s own resources show no card', () => {
    expect(creditCard(b, res.place.slot)).toBeUndefined();
  });
  test('another creator\'s resource gets the name and "Built by" the maker set', () => {
    const other = { ...b, creators: { ...b.creators, zed: { ...b.creators.core!, name: 'Zed the Maker' } }, resources: { ...b.resources, [res.id]: { ...res, creator: 'zed' } } };
    const card = creditCard(other, res.place.slot)!;
    expect(card.builtBy).toBe('Built by Zed the Maker');
    expect(card.title).toBe(nameOf(other, slotOf(res.place.slot)));
  });
  test('a building has no credit card of its own: it has its name card', () => {
    expect(creditCard(b, 'core/old-bridge')).toBeUndefined();
  });
});
