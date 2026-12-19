/**
 * The bag as a grid (DECISIONS.md, 2026-12-09, small cells 2026-12-19): footprints, first fit, refusing when there is no room, `arrange`
 * and `sort`, and an old save that gets its layout from the counts.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Action,
  type Bundle,
  type State,
  type StepResult,
  bagGrid,
  bagLayout,
  bagUsed,
  itemSize,
  newState,
  placeRoom,
  serialize,
  step,
  unplacedWith,
} from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;

beforeAll(() => {
  b = structuredClone(loadBundle());
  // a thing that weighs nothing, so room is the only limit in these tests
  for (const id of ['x/pebble', 'x/plank', 'x/slab']) {
    b.items[id] = { ...structuredClone(b.items['core/branch']!), id, name: id, weight: 0 };
    b.values[id] = b.values['core/branch']!;
  }
  // the test things in small cells (DECISIONS.md, 2026-12-19): the pebble is the default 2 x 2 and stacks, the others are twice the old size
  b.items['x/plank']!.size = [2, 6];
  b.items['x/slab']!.size = [4, 4];
});

function started(race = 'core/elf'): State {
  const r = step(b, newState(b, 1), { t: 'start', race, name: 'Carrier' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.worn = {};
  r.state.player.looks = {};
  r.state.player.bag = {};
  delete r.state.player.layout;
  return r.state;
}

const act = (s: State, a: Action): StepResult => step(b, s, a, Math.max(s.tick, s.player.busyUntil));
function ok(s: State, a: Action): State {
  const r = act(s, a);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
/** A step that changes nothing but lets the kernel lay the bag out and keep the layout: a move onto its own spot. */
const settle = (s: State): State => {
  const first = bagLayout(b, s).layout[0];
  return first ? ok(s, { t: 'arrange', from: first.at, to: first.at }) : ok(s, { t: 'sort' });
};
const at = (s: State, item: string) => bagLayout(b, s).layout.filter((e) => e.item === item).map((e) => e.at);

describe('footprints and the grid', () => {
  test('the content names them: a garment 4 x 4, a long tool 2 x 6, a small tool 2 x 4, a food the default 2 x 2 with no size written', () => {
    expect(b.items['core/work-clothes']!.size).toEqual([4, 4]);
    expect(b.items['core/walking-staff']!.size).toEqual([2, 6]);
    expect(b.items['core/axe']!.size).toEqual([2, 4]);
    expect(b.items['core/log']!.size).toEqual([2, 4]);
    expect(b.items['core/berry']!.size).toBeUndefined();
    expect(itemSize(b, 'core/berry')).toEqual([2, 2]);
    // a coin takes one small cell, a shard two
    expect(itemSize(b, 'core/old-coin')).toEqual([1, 1]);
    expect(itemSize(b, 'core/pottery-shard')).toEqual([2, 1]);
  });

  test('no bag 8 x 6, a satchel 12 x 8, a frame pack 12 x 12; a human two columns wider in any bag, a chest two rows', () => {
    const s = started();
    expect(bagGrid(b, s)).toEqual([8, 6]);
    s.player.bag = { 'core/satchel': 1, 'core/frame-pack': 1 };
    s.player.worn.back = 'core/satchel';
    expect(bagGrid(b, s)).toEqual([12, 8]);
    s.player.worn.back = 'core/frame-pack';
    expect(bagGrid(b, s)).toEqual([12, 12]);
    const h = started('core/human');
    expect(bagGrid(b, h)).toEqual([8, 6]);
    h.player.bag = { 'core/satchel': 1 };
    h.player.worn.back = 'core/satchel';
    expect(bagGrid(b, h)).toEqual([14, 8]);
    h.player.camp = ['core/storage-chest'];
    expect(bagGrid(b, h)).toEqual([14, 10]);
  });
});

describe('a new player', () => {
  test('wears the whole outfit, looks too, so every race carries one oak\'s three logs beside the staff and the axe', () => {
    for (const race of Object.keys(b.races)) {
      const r = step(b, newState(b, 1), { t: 'start', race, name: 'Carrier' }, 0);
      if (!r.ok) throw new Error(r.error);
      expect(bagUsed(b, r.state), race).toBe(0);
      r.state.player.bag['core/walking-staff'] = 1;
      r.state.player.bag['core/axe'] = 1;
      expect(placeRoom(b, r.state, 'core/log'), race).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('first fit', () => {
  test('a gain goes to the first free spot, rows top to bottom and cells left to right', () => {
    let s = started();
    s.player.bag = { 'x/slab': 1 };
    s = settle(s);
    expect(at(s, 'x/slab')).toEqual([[0, 0]]);
    s.player.bag['x/pebble'] = 1;
    s = settle(s);
    expect(at(s, 'x/pebble')).toEqual([[4, 0]]);
    s.player.bag['x/plank'] = 1;
    s = settle(s);
    expect(at(s, 'x/plank')).toEqual([[6, 0]]);
    s.player.bag['x/slab'] = 2;
    s = settle(s);
    // the pebble and the plank take the rest of the top rows, so a second slab has no room
    expect(at(s, 'x/slab')).toEqual([[0, 0]]);
    expect(unplacedWith(b, s, {})).toBe(1);
  });

  test('only things that fit in 2 x 2 stack, ten to a footprint; a loss comes off the last stack of its kind', () => {
    let s = started();
    s.player.bag = { 'x/pebble': 25 };
    s = settle(s);
    expect(bagLayout(b, s).layout.map((e) => e.n)).toEqual([10, 10, 5]);
    expect(bagUsed(b, s)).toBe(12);
    s.player.bag['x/pebble'] = 12;
    s = settle(s);
    expect(bagLayout(b, s).layout.map((e) => e.n)).toEqual([10, 2]);
    s.player.bag = { 'x/plank': 2 };
    s = settle(s);
    expect(bagLayout(b, s).layout.map((e) => e.n)).toEqual([1, 1]);
  });

  test('a gain that finds no spot is refused with the old words, and room counts what first fit can place', () => {
    const s = started();
    s.player.bag = { 'x/slab': 2, 'x/plank': 1 };
    const full = settle(s);
    // 8 x 6: two slabs side by side use the first four rows; a plank needs six
    expect(placeRoom(b, full, 'x/slab')).toBe(0);
    expect(unplacedWith(b, full, {})).toBe(1);
  });

  test('where earlier things lie never refuses a gain that a repack would place: the bag settles itself', () => {
    let s = started();
    // 8 x 6: a plank takes columns 0-1, a slab columns 2-5, a pebble the top of columns 6-7; a second plank has no free columns
    for (const bag of [{ 'x/plank': 1 }, { 'x/plank': 1, 'x/slab': 1 }, { 'x/plank': 1, 'x/slab': 1, 'x/pebble': 1 }] as Record<string, number>[]) {
      s.player.bag = bag;
      s = settle(s);
    }
    expect(at(s, 'x/pebble')).toEqual([[6, 0]]);
    // a repack (planks side by side, the slab beside them, the pebble under it) places the second plank
    expect(placeRoom(b, s, 'x/plank')).toBe(1);
    s.player.bag = { 'x/plank': 2, 'x/slab': 1, 'x/pebble': 1 };
    s = settle(s);
    expect(unplacedWith(b, s, {})).toBe(0);
  });

  test('room is exact: placeRoom more fit, one more does not', () => {
    for (const items of [{}, { 'x/pebble': 15 }, { 'x/slab': 1, 'x/pebble': 3 }, { 'x/plank': 2 }] as Record<string, number>[]) {
      for (const item of ['x/pebble', 'x/slab', 'x/plank']) {
        let s = started();
        s.player.bag = { ...items };
        s = settle(s);
        const room = placeRoom(b, s, item);
        const more = (n: number) => unplacedWith(b, s, { [item]: n });
        expect(more(room), `${item} on ${JSON.stringify(items)}`).toBe(0);
        expect(more(room + 1)).toBeGreaterThan(0);
      }
    }
  });
});

describe('arrange and sort', () => {
  test('arrange moves an entry, and refuses an overlap, a spot off the grid and an empty cell', () => {
    let s = started();
    s.player.bag = { 'x/slab': 1, 'x/pebble': 1 };
    s = settle(s);
    s = ok(s, { t: 'arrange', from: [0, 0], to: [2, 2] });
    expect(at(s, 'x/slab')).toEqual([[2, 2]]);
    expect(act(s, { t: 'arrange', from: [2, 2], to: [6, 0] })).toEqual({ ok: false, error: 'That spot is off the bag.' });
    expect(act(s, { t: 'arrange', from: [6, 4], to: [0, 0] })).toEqual({ ok: false, error: 'There is nothing there to move.' });
    const pebble = at(s, 'x/pebble')[0]!;
    expect(act(s, { t: 'arrange', from: [pebble[0], pebble[1]], to: [4, 2] })).toEqual({ ok: false, error: 'Something is already there.' });
    expect(act(s, { t: 'arrange', from: [2, 2], to: [0.5, 0] as unknown as [number, number] }).ok).toBe(false);
  });

  test('a thing that stacks dropped on a stack of its own kind merges up to the stack size', () => {
    let s = started();
    s.player.bag = { 'x/pebble': 12 };
    s.player.layout = [
      { item: 'x/pebble', at: [0, 0], n: 6 },
      { item: 'x/pebble', at: [2, 0], n: 6 },
    ];
    s = ok(s, { t: 'arrange', from: [2, 0], to: [0, 0] });
    expect(bagLayout(b, s).layout.map((e) => [e.at, e.n])).toEqual([[[0, 0], 10], [[2, 0], 2]]);
    expect(act(s, { t: 'arrange', from: [2, 0], to: [0, 0] })).toEqual({ ok: false, error: 'That stack is full.' });
  });

  test('sort packs the largest first and gives the same layout for the same counts', () => {
    let a = started();
    a.player.bag = { 'x/pebble': 3, 'x/slab': 1, 'x/plank': 1, 'core/herb': 12 };
    a = settle(a);
    const b2 = started();
    b2.player.bag = { 'core/herb': 12, 'x/plank': 1, 'x/slab': 1, 'x/pebble': 3 };
    // put the pebbles somewhere odd first, then sort both
    const first = ok(settle(b2), { t: 'arrange', from: [0, 0], to: [0, 0] });
    expect(JSON.stringify(bagLayout(b, ok(first, { t: 'sort' })).layout)).toBe(JSON.stringify(bagLayout(b, a).layout));
    expect(at(a, 'x/slab')).toEqual([[0, 0]]);
  });
});

describe('an old save and the layout', () => {
  test('a save with no layout gets one from its counts, and the counts do not change', () => {
    const s = started();
    s.player.bag = { 'x/pebble': 11, 'x/slab': 1 };
    const before = structuredClone(s.player.bag);
    expect(s.player.layout).toBeUndefined();
    const r = ok(s, { t: 'sort' });
    expect(r.player.bag).toEqual(before);
    expect(r.player.layout!.length).toBe(3);
  });

  test('an old save that holds more than its grid fits keeps what it has and takes nothing new', () => {
    const s = started();
    s.player.bag = { 'x/pebble': 130 };
    expect(unplacedWith(b, s, {})).toBe(10);
    expect(placeRoom(b, s, 'x/pebble')).toBe(0);
    const r = ok(s, { t: 'sort' });
    expect(r.player.bag['x/pebble']).toBe(130);
  });

  test('the layout survives a save and a load, and an arrangement is still there', () => {
    let s = started();
    s.player.bag = { 'x/slab': 1, 'x/pebble': 2 };
    s = settle(s);
    s = ok(s, { t: 'arrange', from: [0, 0], to: [2, 2] });
    const loaded = JSON.parse(serialize(s)) as State;
    expect(loaded.player.layout).toEqual(s.player.layout);
    expect(bagLayout(b, loaded).layout).toEqual(s.player.layout);
  });

  test('a gain from play keeps the arrangement', () => {
    let s = started();
    s.player.bag = { 'x/slab': 1 };
    s = settle(s);
    s = ok(s, { t: 'arrange', from: [0, 0], to: [2, 2] });
    s.player.bag['x/pebble'] = 1;
    s = settle(s);
    expect(at(s, 'x/slab')).toEqual([[2, 2]]);
    expect(at(s, 'x/pebble')).toEqual([[0, 0]]);
  });
});
