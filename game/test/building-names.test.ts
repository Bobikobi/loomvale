/**
 * Buildings name themselves (public #1517): the name shows near, goes away, and a press opens a card whose last line is "Built by <the maker's chosen name>".
 */
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { loadBundle, loadCoreBundle } from '../../tools/test/helpers/world';
import { buildingCard, creditCard, nameOf, FAR_TILES, NEAR_TILES, nameShownAt, namedBuildings, tilesFrom, unnamedBuildings, type NamedBuilding } from '../src/building-names';
import { ECHOES } from '../src/lore';
import { NAME_HELD, STALL_SLOT, emptyPlaceWords, isVacantPost, mapPlaces } from '../src/places';
import { mapSvg } from '../src/ui/map';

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
    for (const name of ["Elder Maru's house", "Pell's shop", 'Old bridge', 'Workshop stall']) expect(names, name).toContain(name);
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
  test('a held name is held in both places: over the building and on the chart, once the place has been entered', () => {
    for (const id of Object.keys(NAME_HELD)) {
      const slot = b.map.slots.find((s) => s.id === id)!;
      expect(slot.label, `${id} has a name to hold`).toBeTruthy();
      expect(named.map((n) => n.slot), id).not.toContain(id);
      expect(mapPlaces(b, new Set([id]), [slot.x, slot.y]).find((p) => p.id === id), id).toMatchObject({ label: undefined });
      expect(mapSvg(b, { seen: new Set([id]), chunks: new Set(), at: [slot.x, slot.y] }), id).not.toContain(slot.label);
    }
  });
  test('which empty place says what: a held one its one line and no name, every other its label and all four echoes', () => {
    for (const id of Object.keys(NAME_HELD)) {
      expect(emptyPlaceWords(b.map.slots.find((s) => s.id === id)), id).toEqual({
        look: 'Look at this place',
        title: 'An empty place',
        echoes: ['Dust and silence. This place is waiting for a reason to wake.'],
        held: true,
      });
    }
    const hall = b.map.slots.find((s) => s.id === 'core/ruins-hall')!;
    expect(emptyPlaceWords(hall)).toEqual({ look: 'Look at the Collapsed hall', title: 'Collapsed hall', echoes: ECHOES, held: false });
    expect(ECHOES).toHaveLength(4);
    expect(emptyPlaceWords({ ...hall, label: undefined })).toMatchObject({ look: 'Look at the mist', title: 'An empty place', echoes: ECHOES });
    // both games take their words from here, and the 3D game's line about a restoration is left out at a held place
    const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const f of ['scenes/world.ts', 'play3d/world3d.ts']) {
      expect(src(f), f).toContain('emptyPlaceWords(fog).look');
      expect(src(f), f).toContain('pickOf(words.echoes)');
    }
    expect(src('play3d/world3d.ts')).toContain('words.held ? [pickOf(words.echoes)] : [pickOf(words.echoes), waits]');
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
    expect(signs.map((p) => [p.sprite, p.x, p.y, p.solid])).toEqual([['core/base-kit:props/sign_town', 25, 9, true]]);
    const board = b.map.props.filter((p) => p.sprite === 'core/base-kit:props/sign_town_board');
    expect(board.map((p) => [p.x, p.y, p.solid])).toEqual([[25, 9, false]]);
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

describe("a townsperson's place nobody fills has no name, no card and no pin", () => {
  // core alone: the place is empty there, and a creator may stand on it
  const b = loadCoreBundle();
  const post = b.map.slots.find((s) => s.id === 'core/trainers-stall')!;
  const at: [number, number] = [post.x, post.y];
  const pins = (bundle: typeof b) => mapPlaces(bundle, new Set(bundle.map.slots.map((s) => s.id)), at);
  const pin = (bundle: typeof b, id: string) => pins(bundle).find((p) => p.id === id);
  const filled = { ...b, npcs: { ...b.npcs, 'zed/wren': { ...b.npcs['core/trader']!, id: 'zed/wren', creator: 'zed', place: { slot: post.id } } } };

  test('empty: nothing floats over it, a press opens nothing and the map does not know it', () => {
    expect(isVacantPost(b, post)).toBe(true);
    expect(namedBuildings(b).map((n) => n.slot)).not.toContain(post.id);
    expect(buildingCard(b, post.id)).toBeUndefined();
    expect(pin(b, post.id)).toBeUndefined();
    expect(unnamedBuildings(b).find((u) => u.slot === post.id)?.why).toMatch(/^vacant/);
  });
  test('filled by a townsperson: the name, the card and the pin, as before', () => {
    expect(namedBuildings(filled).find((n) => n.slot === post.id)?.name).toBe(post.label);
    expect(buildingCard(filled, post.id)?.title).toBe(post.label);
    expect(pin(filled, post.id)?.label).toBe(post.label);
  });
  test('a reserved corner, a crossing and a resource ground keep what they have', () => {
    expect(pin(b, STALL_SLOT)?.label).toBe('Empty corner');
    expect(pin(b, 'core/old-bridge')?.label).toBe('Old bridge');
    expect(pin(b, 'core/west-glade')?.label).toBe('Quiet glade');
    for (const id of [STALL_SLOT, 'core/old-bridge', 'core/west-glade']) expect(isVacantPost(b, b.map.slots.find((s) => s.id === id)!), id).toBe(false);
  });
});
