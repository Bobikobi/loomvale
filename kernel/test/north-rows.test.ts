/**
 * The five shut rows on top of the valley (frame 3): the map grew and nothing on it moved. Each test holds today's map beside the same map with
 * the rows taken off again, so it stays true when the content on it changes.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, gridOrigin, layoutInstances, newState, preyKey, tagAt, type Bundle, type Tile } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';

const ROWS = 5;
let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

/** Today's map with the rows on top taken off: what was laid on frame 2. */
function without(map: Bundle['map']): Bundle['map'] {
  const m = structuredClone(map);
  m.height -= ROWS;
  m.ground = m.ground.slice(ROWS);
  for (const slot of m.slots) {
    slot.y -= ROWS;
    for (const tile of slot.tiles ?? []) tile.y -= ROWS;
  }
  for (const prop of m.props) prop.y -= ROWS;
  delete m.moved;
  return m;
}

describe('the valley with five shut rows on top', () => {
  test('its size, its frame, and the step a save of the first map takes before this one', () => {
    expect([b.map.width, b.map.height, b.map.frame]).toEqual([41, 35, 3]);
    expect(b.map.ground).toHaveLength(35);
    expect(b.map.levels).toHaveLength(35);
    expect(b.map.moved).toEqual({ dx: 0, dy: ROWS });
    expect(b.map.remap).toBeUndefined();
    expect(b.map.earlier?.map((e) => [e.frame, e.width, e.height, e.moved, (e.remap?.slots.length ?? 0) > 0])).toEqual([[2, 41, 30, undefined, true]]);
    expect(gridOrigin(b.map)).toEqual([0, ROWS]);
  });

  test('no foot stands on the new rows and nothing is placed there', () => {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < b.map.width; x++) expect(b.map.legend[b.map.ground[y]![x]!]!.solid, `${x},${y} ${tagAt(b.map, x, y)}`).toBe(true);
    expect(b.map.props.filter((p) => p.y < ROWS)).toEqual([]);
    expect(Object.entries(b.instances).filter(([, i]) => i.y < ROWS)).toEqual([]);
  });

  test('every node and dig spot lies on the ground it lay on, though the step is odd and the layout is a checkerboard', () => {
    const before = layoutInstances(without(b.map), b.resources, b.treasures);
    const now = layoutInstances(b.map, b.resources, b.treasures);
    expect(Object.keys(before).length).toBeGreaterThan(20);
    expect(now).toEqual(Object.fromEntries(Object.entries(before).map(([id, i]) => [id, { ...i, y: i.y + ROWS }])));
  });

  test("a save of frame 2 stands on the same painted cell, with its fire, its pack, what it dropped and its cooldowns", () => {
    const spot = b.map.creatures!.spots[0]!;
    const at: Tile = [b.pockets['core/north-meadow']!.wake.x, b.pockets['core/north-meadow']!.wake.y - ROWS];
    const saved = newState(b, 7);
    saved.frame = 2;
    saved.content = 'older-map';
    saved.player.at = [...at] as Tile;
    saved.player.own = { at: [at[0] + 1, at[1]], lit: 0, until: 1, log: 1 };
    saved.player.packs = [{ id: 1, at: [at[0], at[1] + 1], items: { 'core/berry': 1 }, until: 100 }];
    saved.player.ground = { [`${at[0]},${at[1]}`]: { 'core/berry': 2 } };
    saved.player.stones = { taken: { '0': true }, placed: { '18,3': { 'core/stone': 2 } }, returns: [] };
    saved.player.preyReturns = { [preyKey({ ...spot, y: spot.y - ROWS })]: 90 };
    const p = adaptState(b, saved)!.player;
    expect(p.at).toEqual([at[0], at[1] + ROWS]);
    expect(p.own!.at).toEqual([at[0] + 1, at[1] + ROWS]);
    expect(p.packs![0]!.at).toEqual([at[0], at[1] + 1 + ROWS]);
    expect(p.ground).toEqual({ [`${at[0]},${at[1] + ROWS}`]: { 'core/berry': 2 } });
    expect(p.stones).toMatchObject({ taken: { '0': true }, placed: { '18,8': { 'core/stone': 2 } } });
    expect(p.preyReturns).toEqual({ [preyKey(spot)]: 90 });
  });

  test('a save of the first map takes both steps', () => {
    const saved = newState(b, 7);
    delete saved.frame;
    saved.content = 'first-map';
    // the old bridge's slot stood at 13,17 on the first map, at 8,6 on the painted one, and lies five rows lower now
    saved.player.ground = { '13,17': { 'core/berry': 1 } };
    const now = adaptState(b, saved)!;
    expect(now.frame).toBe(3);
    expect(now.player.ground).toEqual({ '8,11': { 'core/berry': 1 } });
  });
});
