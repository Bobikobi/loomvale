/**
 * The torch (DECISIONS.md, 2026-11-12 and the owner's word of 22.11): lit at any burning fire, held in one hand, thrown
 * with the charged throw, and burning where it fell. The world is a few tiles of the real content's rules.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import {
  type Action,
  type Bundle,
  type GameEvent,
  type State,
  type Tile,
  FULL_POWER,
  OWN_FIRE,
  adaptState,
  bagCapacity,
  bagUsed,
  campTile,
  carryLog,
  fightHurt,
  fireEmbersAt,
  flameAt,
  gridOrigin,
  hpCap,
  isSafe,
  isSafeGround,
  looseCounts,
  lyingTorches,
  newState,
  nightFalls,
  placeRoom,
  replay,
  serialize,
  step,
  throwFlight,
  torchFireId,
  unplacedWith,
  valleyDay,
  weatherOf,
} from '@game/kernel';
import { loadPixelBundle } from '../../tools/test/helpers/world.js';
import { shiftedMap } from './helpers/shifted-map';

const base: Bundle = loadPixelBundle();
const TORCH = 'core/torch';
const STONE = 'core/stone';
const LOG = 'core/log';
const PICK = 'core/rust-pick';
const HEARTH = 'test/hearth';
const START: Tile = [2, 2];
/** Two game hours, the owner's number of 12.11, as `params.torch.burn_ms` holds it. */
const BURN = 100_000;
const FULL_BAR_MS = 15_000;

interface Layout {
  ground?: string[];
  slots?: Bundle['map']['slots'];
  props?: Bundle['map']['props'];
  camps?: Bundle['camps'];
}

const hearth = (x: number, y: number) => ({ id: HEARTH, sprite: 'core/base-kit:props/campfire_unlit', x, y, w: 1, h: 1, solid: false, fire: true as const });

function world({ ground = Array.from({ length: 6 }, () => '............'), slots = [], props = [hearth(1, 2)], camps }: Layout = {}): Bundle {
  return {
    ...base,
    ...(camps ? { camps } : {}),
    map: { ...base.map, width: ground[0]!.length, height: ground.length, ground, levels: undefined, slots, props, spawn: { x: START[0], y: START[1] }, stones: { spots: [] } },
    instances: {},
    npcs: {},
    quests: {},
    restores: {},
    pockets: Object.fromEntries(Object.entries(base.pockets).map(([id, pocket]) => [id, { ...pocket, wake: { x: START[0], y: START[1] } }])),
  };
}

function apply(b: Bundle, s: State, action: Action, tick = Math.max(s.tick, s.player.busyUntil)) {
  const result = step(b, s, action, tick);
  if (!result.ok) throw new Error(result.error);
  return result;
}

function refusal(b: Bundle, s: State, action: Action, tick = Math.max(s.tick, s.player.busyUntil)): string {
  const before = serialize(s);
  const result = step(b, s, action, tick);
  expect(serialize(s)).toBe(before);
  return result.ok ? '' : result.error;
}

/** Awake beside the hearth, a torch in the hand and wood in the bag; the hearth is cold. */
function holding(b: Bundle): State {
  const s = apply(b, newState(b, 7), { t: 'start', race: 'core/human', name: 'Tess' }, 0).state;
  s.player.bag[TORCH] = 1;
  s.player.bag[LOG] = 3;
  s.player.bag[STONE] = 1;
  return apply(b, s, { t: 'wear', item: TORCH, slot: 'hand' }).state;
}

const light = (fire: string, at: Tile = START): Action => ({ t: 'feed', fire, item: TORCH, at });
const throwTo = (aim: Tile, power = FULL_POWER, at: Tile = START): Action => ({ t: 'throw', at, aim, kind: TORCH, power });

/** The same with the hearth burning and the torch lit from it. */
function lit(b: Bundle): State {
  const s = apply(b, holding(b), { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;
  return apply(b, s, light(HEARTH)).state;
}

/** Thrown to the east: lies on (7, 2) at full power. */
function thrown(b: Bundle, power = FULL_POWER): { state: State; events: GameEvent[]; tick: number; at: Tile; id: string } {
  const r = apply(b, lit(b), throwTo([11, 2], power));
  const torch = r.state.player.torches![0]!;
  return { state: r.state, events: r.events, tick: r.state.tick, at: torch.at, id: torch.id };
}

describe('the torch in the hand', () => {
  test('it takes one hand and no place in the bag', () => {
    const b = world();
    const s = holding(b);
    expect(s.player.worn.hand).toBe(TORCH);
    expect(looseCounts(b, s, {})[TORCH] ?? 0).toBe(0);
  });

  test('it lights only from a burning fire, and the fire loses nothing', () => {
    const b = world();
    const cold = holding(b);
    expect(refusal(b, cold, light(HEARTH))).toBe('The fire is out.');
    expect(refusal(b, cold, light('test/none'))).toBe('There is no fire there.');
    expect(refusal(b, cold, light(OWN_FIRE))).toBe('There is no fire there.');
    const burning = apply(b, cold, { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;
    const r = apply(b, burning, light(HEARTH));
    expect(r.state.player.torchLit).toBe(TORCH);
    expect(r.state.player.fires).toEqual(burning.player.fires);
    expect(r.state.player.bag).toEqual(burning.player.bag);
    expect(r.events).toContainEqual({ e: 'torch_lit', item: TORCH });
    const until = burning.player.fires[HEARTH]!.until;
    expect(refusal(b, burning, light(HEARTH), until)).toBe('The fire is out.');
    expect(refusal(b, r.state, light(HEARTH))).toBe('The torch burns already.');
    expect(refusal(b, burning, light(HEARTH, [6, 2]))).not.toBe('');
  });

  test('it lights at a fire that was fed again while it burned, by no feeding of its own: the burn keeps its clock and no `fire` event is told', () => {
    const b = world();
    const once = apply(b, holding(b), { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;
    const fed = apply(b, once, { t: 'feed', fire: HEARTH, item: LOG, at: START }, once.player.busyUntil + 20_000).state;
    const burn = fed.player.fires[HEARTH]!;
    expect(burn.lit).toBe(once.player.fires[HEARTH]!.lit);
    expect(burn.until).toBeGreaterThan(once.player.fires[HEARTH]!.until);
    // past the first log's end, so only the second one still burns
    const r = apply(b, fed, light(HEARTH), once.player.fires[HEARTH]!.until);
    expect(r.state.player.torchLit).toBe(TORCH);
    expect(r.state.player.fires[HEARTH]).toEqual(burn);
    expect(r.state.player.bag[LOG]).toBe(fed.player.bag[LOG]);
    // a `fire` event is what the client's flare for a fed log answers
    expect(r.events.filter((e) => e.e === 'fire')).toEqual([]);
  });

  test("the player's own fire, the built campfire and a lying torch light it too", () => {
    const camp = Object.values(base.camps).find((c) => c.provides === 'fire')!;
    const b = world({ slots: [{ id: 'test/camp', kind: 'camp', x: 6, y: 1, w: 5, h: 4 }] as unknown as Bundle['map']['slots'] });
    const s = holding(b);
    const own = apply(b, s, { t: 'kindle', at: START, fire: [3, 2] }).state;
    expect(apply(b, own, light(OWN_FIRE)).state.player.torchLit).toBe(TORCH);

    const by = campTile(b, camp.slot)!;
    const beside: Tile = [by[0], by[1] + 1];
    expect(refusal(b, s, light(camp.id, beside))).toBe('There is no fire there.');
    const built = structuredClone(s);
    built.player.camp.push(camp.id);
    built.player.at = beside;
    expect(apply(b, built, light(camp.id, beside)).state.player.torchLit).toBe(TORCH);

    const open = world();
    const { state, at, id, tick } = thrown(open);
    const second = structuredClone(state);
    second.player.bag[TORCH] = 1;
    second.player.at = [at[0] - 1, at[1]];
    const held = apply(open, second, { t: 'wear', item: TORCH, slot: 'hand' }).state;
    expect(apply(open, held, light(id, held.player.at)).state.player.torchLit).toBe(TORCH);
    expect(refusal(open, held, light(id, held.player.at), tick + BURN)).toBe('The fire is out.');
  });

  test('a laid pile lights the torch only once it becomes a burning fire', () => {
    const b = world();
    const lay: Action = { t: 'lay', item: LOG, tile: [3, 2], at: START };
    const first = apply(b, holding(b), lay).state;
    const pile = apply(b, first, lay).state;
    expect(refusal(b, pile, light(OWN_FIRE))).toBe('There is no fire there.');
    const burning = apply(b, pile, { t: 'light', at: START }).state;
    const lit = apply(b, burning, light(OWN_FIRE)).state;
    expect(lit.player.torchLit).toBe(TORCH);
    expect(lit.player.own).toEqual(burning.player.own);
  });

  test('a torch in the bag is not lit, and one put away goes out', () => {
    const b = world();
    const s = lit(b);
    const away = apply(b, s, { t: 'unwear', slot: 'hand' });
    expect(away.state.player.torchLit).toBeUndefined();
    expect(away.events).toContainEqual({ e: 'torch_out', item: TORCH });
    expect(refusal(b, away.state, light(HEARTH))).toBe('Take the torch in your hand first.');
  });

  test('an unlit torch is not thrown, and with nothing named the lit torch goes before the stone', () => {
    const b = world();
    const unlit = holding(b);
    expect(refusal(b, unlit, throwTo([11, 2]))).toBe('Only a torch burning in your hand is thrown.');
    const any: Action = { t: 'throw', at: START, aim: [11, 2], power: FULL_POWER };
    expect(apply(b, unlit, any).events).toContainEqual(expect.objectContaining({ e: 'stone_thrown', kind: STONE }));
    expect(apply(b, lit(b), any).events).toContainEqual(expect.objectContaining({ e: 'stone_thrown', kind: TORCH }));
  });

  test('both arms stay full of one thing: a large stone is not lifted beside the torch', () => {
    const b = world();
    const s = lit(b);
    s.player.stones = { taken: {}, placed: { '2,2': { 'core/large-stone': 1 } }, returns: [] };
    s.player.attrs.might = 10;
    expect(refusal(b, s, { t: 'lift', kind: 'core/large-stone', at: START })).toBe('One hand holds the torch, and this takes both.');
  });
});

describe('the thrown torch', () => {
  test('it lands where a stone of the same charge lands, at every power and aim', () => {
    const b = world();
    const s = lit(b);
    const landings = new Set<string>();
    for (const power of [b.params.stones.throw_min_power, 500, 750, FULL_POWER]) {
      for (const aim of [[11, 2], [5, 5], [2, 0], [0, 5]] as Tile[]) {
        const stone = apply(b, s, { t: 'throw', at: START, aim, kind: STONE, power }).events.find((e) => e.e === 'stone_thrown')!;
        const torch = apply(b, s, throwTo(aim, power));
        expect(torch.events.find((e) => e.e === 'stone_thrown')).toEqual({ ...stone, kind: TORCH });
        expect(torch.state.player.torches![0]!.at).toEqual((stone as { at: Tile }).at);
        landings.add(String((stone as { at: Tile }).at));
      }
    }
    expect(landings.size).toBeGreaterThan(4);
  });

  test('it leaves the hand and the bag, and burns exactly its ticks; then nothing is left', () => {
    const b = world();
    const { state, tick, at, id } = thrown(b);
    expect(b.params.torch!.burn_ms).toBe(BURN);
    expect(state.player.worn.hand).toBeUndefined();
    expect(state.player.bag[TORCH] ?? 0).toBe(0);
    expect(state.player.torchLit).toBeUndefined();
    const [dx, dy] = gridOrigin(b.map);
    expect(state.player.torches).toEqual([{ id: torchFireId([at[0] - dx, at[1] - dy], tick), item: TORCH, at, lit: tick, until: tick + BURN }]);
    expect(fireEmbersAt(b, state, id, state.player.torches![0]!)).toBe(tick + BURN);
    const last = apply(b, state, { t: 'move', at: START }, tick + BURN - 1).state;
    expect(lyingTorches(last, last.tick)).toHaveLength(1);
    expect(flameAt(b, last, at, last.tick)).toBe(id);
    expect(lyingTorches(state, tick + BURN)).toHaveLength(0);
    expect(flameAt(b, state, at, tick + BURN)).toBeUndefined();
    const gone = apply(b, last, { t: 'move', at: START }, tick + BURN).state;
    expect(gone.player.torches).toBeUndefined();
    expect(gone.player.ground ?? {}).toEqual({});
    expect(gone.player.bag[TORCH] ?? 0).toBe(0);
  });

  test('four lie burning at once: one more puts the oldest out, and a burnt-out one is not counted', () => {
    const b = world();
    const s = lit(b);
    const lying = (n: number, until: number) => ({ id: `test-${n}`, item: TORCH, at: [n, 0] as [number, number], lit: s.tick - n, until });
    const far = s.tick + BURN;
    s.player.torches = [lying(1, far), lying(2, far), lying(3, far), lying(4, far)];
    const full = apply(b, s, throwTo([11, 2])).state.player.torches!;
    expect(full.map((t) => t.id).slice(0, 3)).toEqual(['test-2', 'test-3', 'test-4']);
    expect(full).toHaveLength(4);
    s.player.torches = [lying(1, far), lying(2, s.tick), lying(3, far), lying(4, far)];
    expect(apply(b, s, throwTo([11, 2])).state.player.torches!.map((t) => t.id).slice(0, 3)).toEqual(['test-1', 'test-3', 'test-4']);
  });

  test('the throw is not told as taking the torch off, and a fall in a fight puts out the one in the hand', () => {
    const b = world();
    expect(apply(b, lit(b), throwTo([11, 2])).events.map((e) => e.e)).not.toContain('unwear');
    const s = lit(b);
    const fallen = fightHurt(b, s, hpCap(b, s), 'foe', s.tick);
    expect(fallen.events).toContainEqual({ e: 'torch_out', item: TORCH });
    expect(fallen.state.player.torchLit).toBeUndefined();
  });

  test('on water it goes out at once and is gone', () => {
    const b = world({ ground: ['............', '............', '....~~~~....', '............', '............', '............'] });
    const r = apply(b, lit(b), throwTo([11, 2]));
    expect(r.events).toContainEqual(expect.objectContaining({ e: 'stone_thrown', kind: TORCH, at: null }));
    expect(r.events).toContainEqual({ e: 'torch_out', item: TORCH });
    expect(r.state.player.torches).toBeUndefined();
    expect(r.state.player.torchLit).toBeUndefined();
    expect(r.state.player.bag[TORCH] ?? 0).toBe(0);
  });

  test('G30 and G48: where the kindle rule keeps a fire off the town and off a safe slot, the torch stays in the hand, lit', () => {
    const paved = Object.entries(base.map.legend).find(([, tile]) => tile.tag === 'town')![0];
    const town = { ground: Array.from({ length: 6 }, () => `......${paved.repeat(4)}..`) };
    const safe = { slots: [{ id: 'test/threshold', kind: 'area', safe: true, x: 6, y: 0, w: 4, h: 5 }] as unknown as Bundle['map']['slots'] };
    for (const [layout, why] of [[town, 'The town has its own fires.'], [safe, 'A fire has no place here.']] as const) {
      const b = world(layout);
      const s = lit(b);
      const flight = throwFlight(b, s, TORCH, [11, 2]);
      expect('rest' in flight && isSafeGround(b, flight.rest!, false)).toBe(true);
      expect(refusal(b, s, throwTo([11, 2]))).toBe(why);
      // the same words as a fire kindled there
      const beside = structuredClone(s);
      beside.player.at = [5, 2];
      expect(refusal(b, beside, { t: 'kindle', at: [5, 2], fire: [6, 2] })).toBe(why);
      // short of it, the throw is free
      expect(apply(b, s, throwTo([11, 2], b.params.stones.throw_min_power)).state.player.torches).toHaveLength(1);
    }
  });

  test('G32: its flame hurts on its own tile, at the rate of every fire, and nowhere beside it', () => {
    const b = world();
    const { state, at, id, tick } = thrown(b);
    const cap = hpCap(b, state);
    const on = apply(b, state, { t: 'move', at }, tick + 10_000).state;
    const second = apply(b, on, { t: 'move', at }, on.tick + 1000);
    expect(second.state.player.hp).toBe(cap - (cap * 1000) / FULL_BAR_MS);
    expect(second.events).toContainEqual({ e: 'hurt', by: 'fire', id, hp: second.state.player.hp });
    for (const beside of [[at[0] - 1, at[1]], [at[0] + 1, at[1] + 1]] as Tile[]) {
      const by = apply(b, state, { t: 'move', at: beside }, tick + 10_000).state;
      expect(apply(b, by, { t: 'move', at: beside }, by.tick + 5000).state.player.hp).toBe(cap);
    }
  });

  test('G32: a stay that outlasts the torch is charged only up to its last tick', () => {
    const b = world();
    const { state, at, tick } = thrown(b);
    const cap = hpCap(b, state);
    const on = apply(b, state, { t: 'move', at }, tick + BURN - 1000).state;
    const after = apply(b, on, { t: 'move', at }, tick + BURN + 1000).state;
    expect(after.player.hp).toBe(cap - (cap * 1000) / FULL_BAR_MS);
    expect(after.player.torches).toBeUndefined();
  });

  test('G30 and G34: it makes no ground safe and turns no hunting thing away', () => {
    const trap = { id: 'test/trap', sprite: 'core/base-kit:props/standing_stone', x: 8, y: 2, w: 1, h: 1, solid: false, hazard: { kind: 'trap', window: ['night'] } } as unknown as Bundle['map']['props'][number];
    const b = world({ props: [hearth(1, 2), trap] });
    const { state, at } = thrown(b);
    expect(at).toEqual([7, 2]);
    expect(isSafe(b, state, at)).toBe(false);
    expect(isSafe(b, state, [8, 2])).toBe(false);
    // the trap beside the burning torch bites as it does with no torch there
    const night = nightFalls(b, 0) + 1000;
    const near = structuredClone(state);
    near.player.torches = [{ ...near.player.torches![0]!, lit: night - 1000, until: night - 1000 + BURN }];
    near.player.at = [8, 3];
    const without = structuredClone(near);
    delete without.player.torches;
    const bitten = apply(b, near, { t: 'move', at: [8, 2] }, night);
    const plain = apply(b, without, { t: 'move', at: [8, 2] }, night);
    expect(bitten.events).toContainEqual(expect.objectContaining({ e: 'hurt' }));
    expect(bitten.events).toEqual(plain.events);
    expect(bitten.state.player.hp).toBe(plain.state.player.hp);
  });

  test('weather never touches it (DECISIONS.md, 2026-10-19): on a day of rain it burns as on a clear one', () => {
    const b = world();
    const { state } = thrown(b);
    const under = (sky: string): State => {
      for (let n = 1; ; n++) if (weatherOf([n, 0, 0, 0], '', valleyDay(b, state.tick)) === sky) return { ...structuredClone(state), seed: [n, 0, 0, 0] };
    };
    const after = (s: State, ms: number) => apply(b, s, { t: 'move', at: START }, state.tick + ms).state.player.torches;
    for (const ms of [50_000, BURN - 1, BURN]) expect(after(under('rain'), ms)).toEqual(after(under('clear'), ms));
    expect(after(under('rain'), BURN - 1)).toEqual(state.player.torches);
  });

  test('a logged lighting at a fire the map has since retired replays; a live one finds no fire', () => {
    const b = world();
    const s = apply(b, holding(b), { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;
    const gone = { ...b, map: { ...b.map, props: [], retired_fires: [{ id: HEARTH, x: 1, y: 2, last_content: b.tag }] } };
    const tick = Math.max(s.tick, s.player.busyUntil);
    expect(step(gone, s, light(HEARTH), tick)).toEqual({ ok: false, error: 'There is no fire there.' });
    const again = step(gone, s, light(HEARTH), tick, { replay: true });
    expect(again.ok && again.state.player.torchLit).toBe(TORCH);
  });

  test('picked up while it burns, from its tile or beside it, it is lit in the hand, and a new throw burns its full time', () => {
    const b = world();
    const { state, at, tick, id } = thrown(b);
    const pick = (from: Tile): Action => ({ t: 'pickup', item: id, at: from });
    const beside: Tile = [at[0] - 1, at[1]];
    expect(refusal(b, { ...state, player: { ...state.player, at: START } }, pick(START))).toBe('There is nothing like that here.');
    const near = apply(b, state, { t: 'move', at: beside }, tick + 10_000).state;
    const r = apply(b, near, pick(beside), tick + 50_000);
    expect(r.state.player.torches).toBeUndefined();
    expect(r.state.player.worn.hand).toBe(TORCH);
    expect(r.state.player.torchLit).toBe(TORCH);
    expect(r.state.player.bag[TORCH]).toBe(1);
    const again = apply(b, r.state, throwTo([0, at[1]], FULL_POWER, beside)).state;
    expect(again.player.torches![0]!.until).toBe(again.tick + BURN);
    expect(refusal(b, near, pick(beside), tick + BURN)).toBe('There is nothing like that here.');
    const full = structuredClone(near);
    full.player.bag[TORCH] = 1;
    full.player.worn.hand = TORCH;
    full.player.torchLit = TORCH;
    expect(refusal(b, full, pick(beside))).toBe('A torch burns in your hand already.');
  });

  test('with cells free but no place for it, the refusal names the torch, as a gather names its thing', () => {
    const b = world();
    const { state, at, id } = thrown(b);
    const pick: Action = { t: 'pickup', item: id, at };
    // logs take 2 by 4 as the torch does: they leave cells free, and no 2 by 4 place among them
    const full = structuredClone(state);
    full.player.at = at;
    delete full.player.worn.hand;
    full.player.bag['core/axe'] = 2; // the hand and the belt hold a tool each, so the torch needs cells
    for (let n = 0; n < 40 && placeRoom(b, full, TORCH) > 0; n++) full.player.bag[LOG] = (full.player.bag[LOG] ?? 0) + 1;
    expect(placeRoom(b, full, TORCH)).toBe(0);
    expect(refusal(b, full, pick)).toBe('No room for the torch.');
    expect(bagUsed(b, full)).toBeLessThan(bagCapacity(b, full));
  });

  test('it goes to the hand: a full grid does not refuse it to an empty hand, and a tool it would push out must have its place', () => {
    const open = world();
    const { state, at, id } = thrown(open);
    // a grid with cells for one torch or one log (2 by 4), and none for a pick (2 by 6)
    const b = { ...open, params: { ...open.params, bag_grid: { ...open.params.bag_grid, columns: 2, rows: 4 } } };
    const pick: Action = { t: 'pickup', item: id, at };
    const near = structuredClone(state);
    near.player.at = at;
    near.player.worn = {};
    // the axe hangs on the belt and the log fills the grid
    near.player.bag = { [LOG]: 1, 'core/axe': 1 };
    expect(placeRoom(b, near, LOG)).toBe(0);
    const taken = apply(b, near, pick).state;
    expect(taken.player.worn.hand).toBe(TORCH);
    expect(unplacedWith(b, taken, {})).toBe(0);
    // the axe hangs on the belt, so the pick in the hand would have to go into the grid
    const armed = structuredClone(near);
    armed.player.bag = { [PICK]: 1, 'core/axe': 1 };
    armed.player.worn = { hand: PICK };
    expect(unplacedWith(b, armed, {})).toBe(0);
    expect(placeRoom(b, armed, TORCH)).toBe(1);
    expect(refusal(b, armed, pick)).toBe('No room for the torch.');
    // a torch in the hand, unlit, and a grid with one place: the second one goes there, and the one in the hand burns
    const two = structuredClone(near);
    two.player.bag = { [TORCH]: 1, 'core/axe': 1 };
    two.player.worn = { hand: TORCH };
    const both = apply(b, two, pick).state;
    expect([both.player.bag[TORCH], both.player.worn.hand, both.player.torchLit]).toEqual([2, TORCH, TORCH]);
    expect(unplacedWith(b, both, {})).toBe(0);
    // a pick with a place in the grid, but none for a torch beside it: the torch takes the hand and the pick its place
    const wide = { ...b, params: { ...b.params, bag_grid: { ...b.params.bag_grid, rows: 6 } } };
    const swapped = structuredClone(armed);
    const after = apply(wide, swapped, pick).state;
    expect([after.player.worn.hand, unplacedWith(wide, after, {})]).toEqual([TORCH, 0]);
  });

  test('an unlit torch in the pile underfoot is taken as asked, not the burning one beside it', () => {
    const b = world();
    const { state, at, tick } = thrown(b);
    const beside: Tile = [at[0] - 1, at[1]];
    const near = apply(b, state, { t: 'move', at: beside }, tick + 10_000).state;
    near.player.ground = { [beside.join()]: { [TORCH]: 1 } };
    const after = apply(b, near, { t: 'pickup', item: TORCH, at: beside }).state;
    expect(after.player.torches).toEqual(near.player.torches);
    expect(after.player.torchLit).toBeUndefined();
    expect(after.player.bag[TORCH]).toBe(1);
  });

  test('one that something stops at once is not dropped burning on her own tile: the throw is refused', () => {
    const b = world();
    const s = lit(b);
    s.player.at = [0, 2];
    expect(refusal(b, s, throwTo([-3, 2], FULL_POWER, [0, 2]))).toBe('There is no room to throw it there.');
  });

  test('a new map moves the lying torch with everything else, and a torch the content dropped is gone', () => {
    const b = world();
    const { state, at } = thrown(b);
    const old = structuredClone(state);
    old.content = 'previous-bundle';
    const kept = adaptState(b, old)!;
    expect(kept.player.torches).toEqual(state.player.torches);
    const frame = Math.max(b.map.frame ?? 1, old.frame ?? 1) + 1;
    const moved = adaptState({ ...b, map: { ...b.map, frame, moved: { dx: 1, dy: 2 }, remap: undefined } }, old)!;
    expect(moved.player.torches).toEqual([{ ...state.player.torches![0]!, at: [at[0] + 1, at[1] + 2] }]);
    const { [TORCH]: _, ...items } = b.items;
    const without = adaptState({ ...b, items, recipes: Object.fromEntries(Object.entries(b.recipes).filter(([id]) => id !== TORCH)) }, old)!;
    expect(without.player.torches).toBeUndefined();
    expect(at).toEqual([7, 2]);
  });

  test('a replayed throw keeps its fire id when the whole map moves', () => {
    const b = world();
    const ready = lit(b);
    const action = throwTo([10, 2]);
    const { state } = apply(b, ready, action);
    const moved = shiftedMap(b, { dx: 1, dy: 2 });
    const saved = adaptState(moved, state)!;
    const log = carryLog(moved, ready.frame, [{ a: action, tick: state.tick }])!;
    const replayed = replay(moved, adaptState(moved, ready)!, log);
    expect(replayed.error).toBeUndefined();
    expect(replayed.state.player.torches).toEqual(saved.player.torches);
  });

  test('the same log gives the same state, whole or across a save', () => {
    const b = world();
    const start = holding(b);
    const t0 = start.tick;
    const log: { a: Action; tick: number }[] = [
      { a: { t: 'feed', fire: HEARTH, item: LOG, at: START }, tick: t0 + 10 },
      { a: light(HEARTH), tick: t0 + 1000 },
      { a: throwTo([11, 2], 777), tick: t0 + 2000 },
      { a: { t: 'move', at: [6, 2] }, tick: t0 + 9000 },
      { a: { t: 'move', at: [6, 2] }, tick: t0 + 9777 },
      { a: { t: 'move', at: [2, 2] }, tick: t0 + 200_000 },
    ];
    const whole = replay(b, start, log);
    expect(whole.error).toBeUndefined();
    const head = replay(b, start, log.slice(0, 3));
    const tail = replay(b, JSON.parse(serialize(head.state)) as State, log.slice(3));
    expect(serialize(tail.state)).toBe(serialize(whole.state));
  });
});

test('a log stored by kernel 0.55.0 replays to the same state and the same events', () => {
  // made by the kernel of before the torch (fixtures/make-fire-and-stone-log.ts.txt), on the map and params kept in the file
  const old = JSON.parse(readFileSync(new URL('./fixtures/fire-and-stone-log-kernel-0.55.0.json', import.meta.url), 'utf8')) as {
    map: Bundle['map']; params: Bundle['params']; start: string; log: { a: Action; tick: number }[]; state: string; events: GameEvent[];
  };
  const b: Bundle = {
    ...base, map: old.map, params: old.params, instances: {}, npcs: {}, quests: {}, restores: {},
    pockets: Object.fromEntries(Object.entries(base.pockets).map(([id, pocket]) => [id, { ...pocket, wake: { x: 2, y: 3 } }])),
  };
  // a start also teaches today's start-known recipes: the old log's world has the ones it had
  const known = new Set((JSON.parse(old.state) as State).player.recipes);
  b.recipes = Object.fromEntries(Object.entries(base.recipes).filter(([id]) => known.has(id)));
  // and the other way: a recipe that has left the game since (the baskets, #2146) is taught by no start
  const today = (state: string): State => {
    const then = JSON.parse(state) as State;
    // its figure stood through the lift of a small stone: the last kernel with that wait (TAKEN_AT_ONCE_KERNEL)
    return { ...then, kernel: '0.78.0', content: b.tag, player: { ...then.player, recipes: then.player.recipes.filter((id) => id in base.recipes || id.includes('+')) } };
  };
  const r = replay(b, today(old.start), old.log);
  expect(r.error).toBeUndefined();
  expect(r.events).toEqual(old.events);
  // the one thing added since: the spent fire leaves its burnt place (kernel 0.75)
  const spent = (JSON.parse(old.state) as State).player.own!;
  const { burnt, ...player } = r.state.player;
  expect(burnt).toEqual([{ at: spent.at, since: spent.until }]);
  expect(serialize({ ...r.state, player })).toBe(serialize(today(old.state)));
  expect(old.events).toContainEqual(expect.objectContaining({ e: 'stone_thrown' }));
  expect(old.events).toContainEqual(expect.objectContaining({ e: 'hurt', by: 'fire' }));
});

describe('a flame from any fire', () => {
  const BRANCH = 'core/burning-branch';
  const townEast = () => {
    const paved = Object.entries(base.map.legend).find(([, tile]) => tile.tag === 'town')![0];
    return world({ ground: ['............', '............', `...${paved}........`, '............'] });
  };
  const take = (fire = HEARTH, at = START): Action => ({ t: 'feed', fire, item: BRANCH, at });
  const fed = (b: Bundle) => apply(b, holding(b), { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;

  test('a step into town puts out a crafted torch without taking it or adding time', () => {
    const b = townEast();
    const s = lit(b);
    const r = apply(b, s, { t: 'move', at: [3, 2] }, s.tick + 1_000);
    expect(r.state.player.at).toEqual([3, 2]);
    expect(r.state.player.busyUntil).toBe(s.player.busyUntil);
    expect(r.state.player.worn.hand).toBe(TORCH);
    expect(r.state.player.bag[TORCH]).toBe(1);
    expect(r.state.player.torchLit).toBeUndefined();
    expect(r.events).toContainEqual({ e: 'torch_out', item: TORCH });
  });

  test('an old log keeps its flame on the same step into town', () => {
    const b = townEast();
    const s = lit(b);
    s.kernel = '0.75.0';
    const r = replay(b, s, [{ a: { t: 'move', at: [3, 2] }, tick: s.tick + 1_000 }]);
    expect(r.error).toBeUndefined();
    expect(r.state.player.torchLit).toBe(TORCH);
    expect(r.events.some((event) => event.e === 'torch_out')).toBe(false);
  });

  test.each([TORCH, BRANCH])('waking in town puts out %s', (item) => {
    const b = townEast();
    b.map.slots = [{ id: 'test/town', kind: 'area', tag: 'town', x: 3, y: 2, w: 1, h: 1 }] as Bundle['map']['slots'];
    const s = item === TORCH ? lit(b) : apply(b, fed(b), take()).state;
    s.player.town = 'test/town';
    const r = fightHurt(b, s, hpCap(b, s), 'test/foe', s.tick + 1);
    expect(r.state.player.at).toEqual([3, 2]);
    expect(r.state.player.worn.hand).toBe(item === TORCH ? TORCH : undefined);
    expect(r.state.player.bag[TORCH]).toBe(1);
    expect(r.state.player.bag[BRANCH]).toBeUndefined();
    expect(r.state.player.torchLit).toBeUndefined();
    expect(r.events).toContainEqual({ e: 'torch_out', item });
  });

  test('entering town, taking a branch off, or swapping it disposes of it', () => {
    const b = townEast();
    const s = apply(b, fed(b), take()).state;
    for (const action of [
      { t: 'move', at: [3, 2] },
      { t: 'unwear', slot: 'hand' },
      { t: 'wear', slot: 'hand', item: TORCH },
    ] satisfies Action[]) {
      const r = apply(b, s, action, s.tick + 1_000);
      expect(r.state.player.torchLit).toBeUndefined();
      expect(r.state.player.worn.hand).toBe(action.t === 'wear' ? TORCH : undefined);
      expect(r.state.player.bag[BRANCH]).toBeUndefined();
      expect(r.events).toContainEqual({ e: 'torch_out', item: BRANCH });
    }
  });

  test('your own fire and the built campfire give a branch without losing fuel', () => {
    const camp = Object.values(base.camps).find((c) => c.provides === 'fire')!;
    const b = world({ slots: [{ id: 'test/camp', kind: 'camp', x: 6, y: 1, w: 5, h: 4 }] as Bundle['map']['slots'] });
    const s = holding(b);
    const own = apply(b, s, { t: 'kindle', at: START, fire: [3, 2] }).state;
    const fromOwn = apply(b, own, take(OWN_FIRE)).state;
    expect(fromOwn.player.worn.hand).toBe(BRANCH);
    expect(fromOwn.player.own).toEqual(own.player.own);

    delete s.player.worn.hand;
    delete s.player.bag[TORCH];
    s.player.camp.push(camp.id);
    const by = campTile(b, camp.slot)!;
    s.player.at = [by[0], by[1] + 1];
    const fromCamp = apply(b, s, take(camp.id, s.player.at)).state;
    expect(fromCamp.player.worn.hand).toBe(BRANCH);
    expect(fromCamp.player.fires).toEqual(s.player.fires);
    expect(fromCamp.player.camp).toEqual(s.player.camp);
  });

  test('neither the trader nor a quest can take a burning branch', () => {
    const shop = Object.values(base.shops).find((v) => v.buys)!;
    const npc = Object.values(base.npcs).find((n) => n.shop === shop.id)!;
    const b = world({ slots: [{ id: 'test/trader', kind: 'npc', x: 2, y: 3, w: 1, h: 1 }] as Bundle['map']['slots'] });
    b.npcs = { [npc.id]: { ...npc, place: { ...npc.place, slot: 'test/trader' } } };
    const s = fed(b);
    delete s.player.bag[TORCH];
    delete s.player.worn.hand;
    const held = apply(b, s, take()).state;
    expect(refusal(b, held, { t: 'sell', npc: npc.id, at: START, item: BRANCH, qty: 1 })).toBe('The trader does not want that.');
    const q = Object.values(base.quests)[0]!;
    held.player.quests[q.id] = 'active';
    for (const item of [TORCH, BRANCH]) {
      b.quests = { [q.id]: { ...q, giver: npc.id, steps: [{ kind: 'bring', item, qty: 1 }] } };
      expect(refusal(b, held, { t: 'turnin', quest: q.id, at: START })).toBe('That task is not finished yet.');
    }
  });

  test('throwing and recovering a branch keeps the original deadline', () => {
    const b = world();
    const s = apply(b, fed(b), take()).state;
    const thrown = apply(b, s, { ...throwTo([11, 2]), kind: BRANCH } as Action, s.tick + 1000).state;
    const fire = thrown.player.torches![0]!;
    expect(fire.until).toBe(s.tick + 50_000);
    expect(thrown.player.worn.hand).toBeUndefined();
    thrown.player.at = [fire.at[0] - 1, fire.at[1]];
    const picked = apply(b, thrown, { t: 'pickup', item: fire.id, at: thrown.player.at }, thrown.tick + 1_000).state;
    expect(picked.player.branchUntil).toBe(fire.until);
    expect(picked.player.worn.hand).toBe(BRANCH);
    expect(picked.player.bag[BRANCH]).toBeUndefined();
  });

  test('no second flame and no branch from a fire in town', () => {
    const b = world();
    expect(refusal(b, lit(b), take())).toBe('A torch burns in your hand already.');
    const town = townEast();
    town.map.props = [hearth(3, 2)];
    const s = fed(town);
    expect(refusal(town, s, take())).toBe('There is no fire there to take a branch from.');
  });

  test('a branch costs the fire nothing, never enters the bag, and burns for 50 seconds', () => {
    const b = world();
    const s = apply(b, holding(b), { t: 'feed', fire: HEARTH, item: LOG, at: START }).state;
    const r = apply(b, s, take());
    expect(r.state.player.fires).toEqual(s.player.fires);
    expect(r.state.player.bag).toEqual(s.player.bag);
    expect(r.state.player.worn.hand).toBe(BRANCH);
    expect(refusal(b, r.state, { t: 'drop', item: BRANCH, qty: 1, at: START })).toBe('Take it off before you put it down.');
    const before = apply(b, r.state, { t: 'move', at: START }, r.state.tick + 49_999).state;
    expect(before.player.torchLit).toBe(BRANCH);
    const after = apply(b, before, { t: 'move', at: START }, r.state.tick + 50_000);
    expect(after.state.player.worn.hand).toBeUndefined();
    expect(after.events).toContainEqual({ e: 'torch_out', item: BRANCH });
  });
});

describe('the town stair hoop', () => {
  const branch = 'core/burning-branch';
  const hoop = 'core/torch-hoop-south';
  const entry: Action = { t: 'move', at: [2, 1] };
  const layout = () => {
    const paved = Object.entries(base.map.legend).find(([, tile]) => tile.tag === 'town')![0];
    return world({
      ground: ['............', `..${paved}.........`, '............', '............', '............', '............'],
      props: [hearth(1, 2), { id: 'core/valley-steps-17-6', sprite: 'core/base-kit:props/crossing_mark', x: 2, y: 3, w: 1, h: 1, solid: false, crossing: true }],
    });
  };
  /** the torch in her hand and room in her bag to put it away */
  const roomy = (b: Bundle): State => {
    const s = holding(b);
    delete s.player.bag[LOG];
    return s;
  };
  const take = (at: Tile = START): Action => ({ t: 'feed', fire: hoop, item: branch, at });

  test.each([2, 3, 4])('a step or its foot at row %i gives a 50 second branch or lights a crafted torch', (y) => {
    const b = layout();
    const s = roomy(b);
    const at: Tile = [2, y];
    const r = apply(b, s, take(at));
    expect(r.state.player.branchUntil).toBe(r.state.tick + 50_000);
    expect(r.events).toContainEqual({ e: 'torch_taken', hoop });
    expect(r.state.player.worn.hand).toBe(branch);
    expect(r.state.player.bag).toEqual(s.player.bag);
    expect(r.state.player.fires).toEqual(s.player.fires);
    expect(apply(b, s, light(hoop, at)).state.player.torchLit).toBe(TORCH);
  });

  test.each([TORCH, branch])('entering with %s has the same walk and timing with the hanging show', (item) => {
    const b = layout();
    const s = item === TORCH ? lit(b) : apply(b, roomy(b), take()).state;
    s.player.at = [2, 4];
    const without = { ...b, map: { ...b.map, props: [hearth(1, 2)] } };
    const path: Tile[] = [[2, 3], [2, 2], [2, 1], [2, 0]];
    const walk = (bundle: Bundle) => {
      let state = s;
      const events: GameEvent[] = [];
      for (const [i, at] of path.entries()) {
        const tick = s.tick + (i + 1) * 1_000;
        const step = apply(bundle, state, { t: 'move', at }, tick);
        state = step.state;
        expect(state.player.at).toEqual(at);
        expect(state.player.movedAt).toBe(tick);
        events.push(...step.events);
      }
      return { state, events };
    };
    const withHoop = walk(b);
    const withoutHoop = walk(without);
    expect(withHoop.state).toEqual(withoutHoop.state);
    expect(withHoop.state.player.worn.hand).toBe(item === TORCH ? TORCH : undefined);
    expect(withHoop.state.player.torchLit).toBeUndefined();
    expect(withHoop.events.filter((event) => event.e === 'torch_hung')).toEqual([{ e: 'torch_hung', hoop, item }]);
    expect(withHoop.events.filter((event) => event.e !== 'torch_hung')).toEqual(withoutHoop.events);
  });

  test('a full bag refuses the branch if it has nowhere to put the old tool', () => {
    const open = layout();
    const b = { ...open, params: { ...open.params, bag_grid: { ...open.params.bag_grid, columns: 2, rows: 4 } } };
    const s = holding(open);
    s.player.bag = { [TORCH]: 1, [LOG]: 1, 'core/axe': 1 };
    expect(bagUsed(b, s)).toBe(bagCapacity(b, s));
    expect(refusal(b, s, take())).toBe('Your bag is full.');
  });

  test('the old town entry replay emits only the old douse events', () => {
    const b = layout();
    const s = lit(b);
    s.kernel = '0.78.0';
    const log = [{ a: entry, tick: s.tick + 1_000 }];
    const old = replay({ ...b, map: { ...b.map, props: [hearth(1, 2)] } }, s, log);
    const current = replay(b, s, log);
    expect(current.error).toBeUndefined();
    expect(current.events).toContainEqual({ e: 'torch_out', item: TORCH });
    expect(current).toEqual(old);
  });

  test('the hoop accepts no wood and gives no cooking station', () => {
    const b = layout();
    const s = holding(b);
    const recipe = Object.values(b.recipes).find((r) => r.station === 'fire' && !r.gate)!;
    s.player.recipes = [recipe.id];
    expect(refusal(b, s, { t: 'feed', fire: hoop, item: LOG, at: START })).toBe('There is no fire there.');
    expect(refusal(b, s, { t: 'craft', recipe: recipe.id, at: START })).toBe('You need a campfire to cook.');
  });
});
