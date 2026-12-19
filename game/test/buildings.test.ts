import { beforeAll, describe, expect, test } from 'vitest';

import type { Bundle } from '@game/kernel';
import { BUILDING_REACH, buildingAt, buildingsOf, distanceToSlot } from '../src/buildings';
import { loadBundle } from '../../tools/test/helpers/world';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

describe('buildings name themselves (#1517)', () => {
  test('the map has no sign prop at a building, and the town has no more than one', () => {
    expect(bundle.map.props.filter((p) => p.sign !== undefined).length).toBeLessThanOrEqual(1);
  });

  test('every house, stall and the bridge has a name and a card', () => {
    // the shipped map's own words (the frozen pixel map has none)
    const list = buildingsOf(bundle);
    const names = Object.fromEntries(list.map((p) => [p.slot.id, p.name]));
    expect(names['core/elder-house']).toBe("Elder Maru's house");
    expect(names['core/trader-stall']).toBe("Pell's shop");
    expect(names['core/workshop-stall']).toBe('Workshop stall');
    expect(names['core/trainers-stall']).toBe("Trainers' stall");
    expect(names['core/town-edge']).toBe('Ruined house');
    expect(names['core/old-bridge']).toBe('Old bridge');
    expect(names['core/arch-way']).toBe('Broken arch');
    for (const p of list) expect(p.text.length).toBeGreaterThan(0);
  });

  test('a card names the maker as the maker\'s own profile does, and none for a place nobody made', () => {
    const list = buildingsOf(bundle);
    const by = (id: string) => list.find((p) => p.slot.id === id)!;
    expect(by('core/old-bridge').maker).toBe(bundle.creators.core!.name);
    expect(by('core/workshop-stall').maker).toBeUndefined();
    for (const p of list) expect(p.text + p.name).not.toMatch(/Awaiting restoration|Mended by/);
  });

  test('a press finds the building by any tile of it, and the name shows within its reach', () => {
    const list = buildingsOf(bundle);
    const house = bundle.map.slots.find((s) => s.id === 'core/elder-house')!;
    expect(buildingAt(list, house.x + 1, house.y + 1)?.slot.id).toBe('core/elder-house');
    expect(buildingAt(list, house.x + house.w, house.y)?.slot.id).not.toBe('core/elder-house');
    expect(distanceToSlot(house, house.x + 1, house.y + 1)).toBe(0);
    expect(distanceToSlot(house, house.x - BUILDING_REACH, house.y)).toBe(BUILDING_REACH);
    expect(distanceToSlot(house, house.x - BUILDING_REACH - 1, house.y)).toBeGreaterThan(BUILDING_REACH);
  });

  test('the town sign stands on the grass at the top of the stairs, right of the stairs, on row 4 above the wall, whole and in no one\'s way', () => {
    const signs = bundle.map.props.filter((p) => p.sign !== undefined);
    expect(signs.map((p) => [p.sprite, p.x, p.y, p.solid])).toEqual([['core/base-kit:props/sign_town', 20, 4, true]]);
    const sign = signs[0]!;
    // the wall's top edge is row 5; the sign's foot is on row 4, so the whole sign stands above it, in the town, right of the stairs (x 17)
    expect(sign.y).toBeLessThan(5);
    expect(sign.x).toBeGreaterThan(17);
    // it stands on no slot, no way and no other prop, and the stairs' foot (17,6) and the statue (19,6) keep their own tiles
    for (const slot of bundle.map.slots) expect(sign.x >= slot.x && sign.x < slot.x + slot.w && sign.y >= slot.y && sign.y < slot.y + slot.h && slot.kind !== 'area').toBe(false);
    expect(bundle.map.props.filter((p) => p !== sign && p.x === sign.x && p.y === sign.y)).toEqual([]);
    // its card is the town's: the words of the town square slot, no creator's words
    const square = bundle.map.slots.find((sl) => sl.id === sign.sign);
    expect(square?.description).toMatch(/^The town\./);
  });
});
