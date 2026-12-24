/**
 * A find is home when she brings it home (G33). Put down on the way and picked up again, or left lying where it had no room, it is still a find of
 * the walk: a fall lays it in the pack. What she brought from home and put down stays hers. Same world as once-find-fall.test.ts.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, adaptState, groundKey, newState, spotOpen, step } from '@game/kernel';

import { loadPixelBundle } from '../../tools/test/helpers/world.js';

type Tile = [number, number];
const NIGHT = 500_000;
const PIT: Tile = [7, 22];
const BESIDE_PIT: Tile = [6, 22];
const AXE = 'core/axe';

let b: Bundle;
let spot: string;
let bySpot: Tile;

beforeAll(() => {
  b = structuredClone(loadPixelBundle());
  b.map.props = [
    ...b.map.props.filter((p) => !p.hazard),
    { id: 'test/pit', sprite: 'core/base-kit:props/standing_stone', x: PIT[0], y: PIT[1], w: 1, h: 1, solid: false, hazard: { kind: 'pit', window: ['night'] } },
  ];
  b.params.hazard.pit.harm_pct = 100;
  const [id, inst] = Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && i.source === 'core/bank-axe')!;
  spot = id;
  bySpot = [inst.x, inst.y + 1];
});

function act(s: State, a: Action, tick = s.tick): State {
  const r = step(b, s, a, tick);
  if (!r.ok) throw new Error(`${a.t} refused: ${r.error}`);
  return r.state;
}
function place(s: State, at: Tile, tick: number): State {
  const out = structuredClone(s);
  Object.assign(out.player, { at: [...at], movedAt: tick, busyUntil: Math.min(out.player.busyUntil, tick) });
  out.tick = tick;
  return out;
}
/** On a walk, `own` axes brought from home in the bag. */
function out(own: number): State {
  const s = act(newState(b, 7), { t: 'start', race: 'core/human', name: '' }, 0);
  s.player.pocket = 'core/west-bank';
  delete s.player.bag[AXE];
  if (own > 0) s.player.bag[AXE] = own;
  s.player.outing = { gained: {}, solved: [], visited: [] };
  return s;
}
const dig = (s: State, tick = 100): State => act(place(s, bySpot, tick), { t: 'dig', spot, at: bySpot }, tick);
const free = (s: State): State => place(s, s.player.at as Tile, Math.max(s.tick, s.player.busyUntil));
const drop = (s: State, qty = 1): State => act(free(s), { t: 'drop', item: AXE, qty, at: s.player.at });
const pickup = (s: State, qty?: number): State => act(free(s), { t: 'pickup', item: AXE, at: s.player.at, ...(qty === undefined ? {} : { qty }) });
const fall = (s: State): State => act(place(s, BESIDE_PIT, NIGHT), { t: 'move', at: PIT }, NIGHT + 190);
const packed = (s: State): number => s.player.packs?.[0]?.items[AXE] ?? 0;

describe('a find put down on the walk', () => {
  test('and picked up again is still at stake, and its spot is still told', () => {
    const fell = fall(pickup(drop(dig(out(0)))));
    expect(fell.player.bag[AXE]).toBeUndefined();
    expect(fell.player.packs).toMatchObject([{ items: { [AXE]: 1 }, once: [{ spot, item: AXE }] }]);
  });

  test('comes back to its spot when the pack\'s day is over', () => {
    const fell = fall(pickup(drop(dig(out(0)))));
    const later = fell.player.packs![0]!.until;
    expect(spotOpen(b, act(place(fell, fell.player.at as Tile, later), { t: 'move', at: fell.player.at }, later), spot)).toBe(true);
  });

  test('is still at stake when it is fetched on the next walk', () => {
    const down = drop(dig(out(0)));
    const next = structuredClone(down);
    next.player.outing = { gained: {}, solved: [], visited: [] };
    const fell = fall(pickup(next));
    expect(packed(fell)).toBe(1);
    expect(fell.player.packs![0]!.once).toEqual([{ spot, item: AXE }]);
  });

  test('is home once it is picked up on safe ground', () => {
    const down = drop(dig(out(0)));
    down.player.outing = null;
    const up = pickup(down);
    expect(up.player.groundFinds).toBeUndefined();
    up.player.outing = { gained: {}, solved: [], visited: [] };
    expect(fall(up).player.bag[AXE]).toBe(1);
  });

  test('left lying by a fall, it is not in the pack', () => {
    const down = drop(dig(out(0)));
    const fell = fall(down);
    expect(fell.player.packs).toBeUndefined();
    expect(fell.player.ground![groundKey(down.player.at)]).toEqual({ [AXE]: 1 });
  });
});

describe('what she brought from home', () => {
  test('put down and picked up stays hers', () => {
    const fell = fall(pickup(drop(out(1))));
    expect(fell.player.bag[AXE]).toBe(1);
    expect(fell.player.packs).toBeUndefined();
  });

  test('is picked up first from a pile that holds a find too', () => {
    const both = drop(dig(out(1)), 2);
    const one = fall(pickup(both, 1));
    expect(one.player.bag[AXE]).toBe(1);
    expect(one.player.packs).toBeUndefined();
    const two = fall(pickup(both));
    expect(two.player.bag[AXE]).toBe(1);
    expect(packed(two)).toBe(1);
  });
});

test('goods that had no room lie at her feet, and are finds when they are picked up', () => {
  const rich = structuredClone(b);
  const drops = rich.map.creatures!.kinds['core/roe']!.hunt!.drops;
  for (const d of drops) d.qty = 500;
  let s = out(0);
  for (let part = 0; part < 4 && (part === 0 || s.player.carcasses!.length > 0); part++) {
    if (part === 0) s.player.carcasses = [{ id: 1, kind: 'core/roe', at: [s.player.at[0], s.player.at[1]], grade: 1, since: 0 }];
    s = free(s);
    const r = step(rich, s, { t: 'dress', carcass: 1, at: s.player.at }, s.tick);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  const key = groundKey(s.player.at);
  expect(Object.keys(s.player.ground![key]!).length).toBeGreaterThan(0);
  expect(s.player.groundFinds).toEqual({ [key]: { items: s.player.ground![key] } });
});

test('when a find in a pile spoils, what is left is hers', () => {
  const key = (s: State): string => groundKey(s.player.at);
  const lying = (n: number, bag: number): State => {
    const s = free(out(bag));
    s.player.ground = { [key(s)]: { [AXE]: n } };
    s.player.groundFinds = { [key(s)]: { items: { [AXE]: 1 } } };
    s.player.huntStock = { bag: {}, ground: { [key(s)]: { [AXE]: [{ qty: 1, until: 0 }] } } };
    return s;
  };
  // her own unit beside the spoiled one
  const beside = pickup(lying(2, 0));
  expect(beside.player.bag[AXE]).toBe(1);
  expect(beside.player.outing!.gained).toEqual({});
  // her own unit put down in the very step the find is gone
  const after = drop(lying(1, 1));
  expect(after.player.groundFinds).toBeUndefined();
  expect(pickup(after).player.outing!.gained).toEqual({});
});

test('a found stone that is thrown and lifted again is still a find, one from home is not', () => {
  const STONE = 'core/stone';
  const again = (found: number): State => {
    let s = place(out(0), BESIDE_PIT, 100);
    s.player.bag[STONE] = 1;
    s.player.outing!.gained = found > 0 ? { [STONE]: found } : {};
    const from = s.player.at as Tile;
    s = act(s, { t: 'throw', at: from, aim: [from[0] - 1, from[1]] });
    const [x, y] = Object.keys(s.player.ground!)[0]!.split(',').map(Number) as Tile;
    s = act(place(s, [x, y], s.player.busyUntil), { t: 'lift', kind: STONE, at: [x, y] });
    expect(s.player.bag[STONE]).toBe(1);
    return s;
  };
  expect(again(1).player.outing!.gained).toEqual({ [STONE]: 1 });
  expect(again(0).player.outing!.gained).toEqual({});
});

test('a new content lets it go: the pile stays, and nothing of an old walk is at stake', () => {
  const down = drop(dig(out(0)));
  const moved = adaptState(b, down)!;
  expect(moved.player.groundFinds).toBeUndefined();
  expect(Object.values(moved.player.ground!)).toEqual([{ [AXE]: 1 }]);
});
