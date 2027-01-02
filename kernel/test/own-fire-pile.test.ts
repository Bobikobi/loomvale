/**
 * The player's own fire laid by hand (DECISIONS.md, 2026-12-30): `lay`, `unlay` and `light` over one pile of logs. The world
 * is the shipped bundle with a clean meadow stamped over a corner, as in fire-own.test.ts.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Action, type Bundle, type GameEvent, type State,
  NO_FIRE, OWN_FIRE,
  adaptState, campTile, fireBurns, groundKey, isSafe, migrateState, newState, noPileAt, replay, serialize, step, whyNoFireOn,
} from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

type Tile = [number, number];
type Prop = Bundle['map']['props'][number];

const WOOD = 'core/log';
const NOON = 100_000;
const PATCH = { x: 2, y: 2, w: 16, h: 9 };
/** The pile stands on F, the player beside it on P. */
const F: Tile = [8, 6];
const P: Tile = [7, 6];
const TOWN: Tile = [3, 9];
const WATER: Tile = [3, 6];

let base: Bundle;
beforeAll(() => { base = loadBundle(); });

const overlaps = (r: { x: number; y: number; w: number; h: number }): boolean =>
  r.x < PATCH.x + PATCH.w && r.x + r.w > PATCH.x && r.y < PATCH.y + PATCH.h && r.y + r.h > PATCH.y;

function world(props: Prop[] = [], tweak?: (b: Bundle) => void): Bundle {
  const b = structuredClone(base);
  const rows = b.map.ground.map((row) => row.split(''));
  for (let y = PATCH.y; y < PATCH.y + PATCH.h; y++) for (let x = PATCH.x; x < PATCH.x + PATCH.w; x++) rows[y]![x] = '.';
  rows[TOWN[1]]![TOWN[0]] = '=';
  rows[WATER[1]]![WATER[0]] = '~';
  b.map.ground = rows.map((row) => row.join(''));
  if (b.map.levels) b.map.levels = b.map.levels.map((row, y) => (y < PATCH.y || y >= PATCH.y + PATCH.h ? row : row.slice(0, PATCH.x) + '0'.repeat(PATCH.w) + row.slice(PATCH.x + PATCH.w)));
  b.map.slots = b.map.slots.filter((s) => !overlaps(s));
  b.map.props = [...b.map.props.filter((p) => !overlaps(p) && !p.hazard), ...props];
  for (const [id, inst] of Object.entries(b.instances)) if (overlaps({ x: inst.x, y: inst.y, w: 1, h: 1 })) delete b.instances[id];
  tweak?.(b);
  return b;
}

/** Four logs are all the starting bag has room for. */
function begin(b: Bundle, logs = 4, at: Tile = P): State {
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  const s = structuredClone(r.state);
  s.player.at = [...at];
  s.player.movedAt = NOON;
  s.player.attrs.might = 100;
  s.player.bag = logs > 0 ? { [WOOD]: logs } : {};
  s.player.journal = [...new Set([...s.player.journal, WOOD])].sort();
  s.tick = NOON;
  return s;
}

function ok(b: Bundle, s: State, a: Action, tick = NOON): { state: State; events: GameEvent[] } {
  const r = step(b, s, a, tick);
  if (!r.ok) throw new Error(`${a.t} refused: ${r.error}`);
  return r;
}

const lay = (tile: Tile = F, at: Tile = P, item = WOOD): Action => ({ t: 'lay', item, tile, at });
const LIGHT: Action = { t: 'light', at: P };
const UNLAY: Action = { t: 'unlay', at: P };
const laid = (b: Bundle, n: number, s = begin(b)): State => (n === 0 ? s : laid(b, n - 1, ok(b, s, lay()).state));

/** A refusal gives the line and leaves the state it was asked of, logs and all. */
function refused(b: Bundle, s: State, a: Action, error: string, tick = NOON): void {
  const before = serialize(s);
  expect(step(b, s, a, tick)).toEqual({ ok: false, error });
  expect(serialize(s)).toBe(before);
}

const roundWolf = (x: number, y: number): Prop => ({
  id: 'test/wolf', sprite: 'core/base-kit:props/standing_stone', x, y, w: 1, h: 1, solid: false,
  hazard: { kind: 'predator', window: ['night'], round: [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], eyes: 2 },
});

describe('laying', () => {
  test('a log leaves the bag and lies on the tile; it is no fire and keeps nothing safe', () => {
    const b = world();
    const r = ok(b, begin(b), lay());
    expect(r.state.player.pile).toEqual({ at: F, logs: [WOOD] });
    expect(r.state.player.bag[WOOD]).toBe(3);
    expect(r.events).toEqual([{ e: 'drop', item: WOOD, qty: 1, at: F }]);
    expect(isSafe(b, r.state, P)).toBe(false);
    expect(r.state.player.own).toBeNull();
  });

  test('a log for the pile or for a tile beside it joins the one pile', () => {
    const b = world();
    expect(laid(b, 2).player.pile).toEqual({ at: F, logs: [WOOD, WOOD] });
    expect(ok(b, laid(b, 1), lay([8, 5])).state.player.pile).toEqual({ at: F, logs: [WOOD, WOOD] });
  });

  test('a log for a tile farther off is refused, and so is a third', () => {
    const b = world();
    refused(b, laid(b, 1), lay([6, 6]), 'Your logs lie elsewhere.');
    refused(b, laid(b, 2), lay(), 'The logs are ready to light.');
  });

  test('players at opposite sides can lay different piles and take the top log back', () => {
    const b = world();
    const build = (at: Tile, x: number) => {
      const first = { x, y: 1, turn: 7 };
      const second = { x, y: 0, turn: 1 };
      const a = ok(b, begin(b, 4, at), { t: 'lay', item: WOOD, tile: F, at, lie: first }).state;
      const full = ok(b, a, { t: 'lay', item: WOOD, tile: F, at, lie: second }).state;
      expect(full.player.pile?.lie).toEqual([first, second]);
      expect(ok(b, full, { t: 'unlay', at }).state.player.pile).toEqual(a.player.pile);
      const lit = ok(b, full, { t: 'light', at }).state;
      expect(lit.player.own?.lie).toEqual([first, second]);
      const cold = ok(b, lit, { t: 'sort' }, lit.player.own!.until).state;
      expect(cold.player.burnt?.[0]?.lie).toEqual([first, second]);
      return full.player.pile;
    };
    expect(build(P, -3)).not.toEqual(build([9, 6], 3));
  });

  test('an old save without poses uses the old cross and a free log can join it', () => {
    const b = world();
    const old = laid(b, 1);
    old.kernel = '0.75.0';
    const saved = adaptState(b, JSON.parse(serialize(old)) as State)!;
    expect(saved.player.pile?.lie).toBeUndefined();
    const next = ok(b, saved, { t: 'lay', item: WOOD, tile: F, at: P, lie: { x: 1, y: 0, turn: 0 } }).state;
    expect(next.player.pile?.lie).toEqual([{ x: 0, y: 0, turn: 7 }, { x: 1, y: 0, turn: 0 }]);
  });

  test('refuses out-of-tile, fractional, invalid turns and separated logs', () => {
    const b = world();
    const put = (x: number, y: number, turn: number): Action => ({ t: 'lay', item: WOOD, tile: F, at: P, lie: { x, y, turn } });
    for (const a of [put(8, 0, 0), put(0, 0.5, 0), put(0, 0, 8)]) {
      refused(b, begin(b), a, 'The log must lie on this tile.');
    }
    const first = ok(b, begin(b), put(-7, 0, 2)).state;
    refused(b, first, put(7, 0, 2), 'Touch the other log.');
  });

  test.each([
    [[3, 2, 2], [3, -2, 5]],
    [[-2, 2, 3], [0, 5, 7]],
  ] as const)('refuses the visible gap between %j and %j', ([x, y, turn], [nextX, nextY, nextTurn]) => {
    const b = world();
    const put = (x: number, y: number, turn: number): Action => ({ t: 'lay', item: WOOD, tile: F, at: P, lie: { x, y, turn } });
    const first = ok(b, begin(b), put(x, y, turn)).state;
    refused(b, first, put(nextX, nextY, nextTurn), 'Touch the other log.');
  });

  test('a default second log touches an explicitly laid log near the tile edge', () => {
    const b = world();
    const lie = { x: 7, y: 7, turn: 3 };
    const first = ok(b, begin(b), { t: 'lay', item: WOOD, tile: F, at: P, lie }).state;
    expect(ok(b, first, lay()).state.player.pile?.lie).toEqual([lie, { ...lie, turn: 7 }]);
  });

  test('a log joins only from beside the pile itself', () => {
    const b = world();
    const s = laid(b, 1);
    s.player.at = [6, 6];
    refused(b, s, lay([7, 6], [6, 6]), 'That is too far away.');
  });

  test('the server asks for the way to the pile, not to the tile beside it that was named', () => {
    const b = world([{ sprite: 'core/base-kit:props/standing_stone', x: 9, y: 5, w: 1, h: 1, solid: true }]);
    const r = step(b, laid(b, 1), lay([9, 5]), NOON + 10_000, { validateTravel: true });
    expect(r.ok ? r.state.player.pile : r.error).toEqual({ at: F, logs: [WOOD, WOOD] });
  });

  test('only what a fire is started with, and only from the bag', () => {
    const b = world();
    const s = begin(b);
    s.player.bag['core/branch'] = 3;
    refused(b, s, lay(F, P, 'core/branch'), 'A fire is not started with that.');
    refused(b, s, lay(F, P, 'constructor'), 'There is nothing like that here.');
    refused(b, begin(b, 0), lay(), 'You do not have any.');
  });
});

describe('the ground refuses, and the log stays', () => {
  const rock: Prop = { sprite: 'core/base-kit:props/standing_stone', x: F[0], y: F[1], w: 1, h: 1, solid: true };
  const hearth: Prop = { id: 'test/hearth', sprite: 'core/base-kit:props/campfire_unlit', x: F[0], y: F[1], w: 1, h: 1, solid: false, fire: true };
  const slot = (w: Bundle): void => void w.map.slots.push({ id: 'test/spot', kind: 'resource', x: F[0], y: F[1], w: 1, h: 1, tag: 'meadow' });
  const east = (t: Tile): Tile => [t[0] + 1, t[1]];

  test.each([
    ['town', () => world(), TOWN, east(TOWN)],
    ['slot', () => world([], slot), F, P],
    ['solid', () => world([rock]), F, P],
    ['solid', () => world(), WATER, east(WATER)],
    ['taken', () => world([hearth]), F, P],
    ['wolf', () => world([roundWolf(10, 6)]), F, P],
    ['feet', () => world(), P, P],
  ] as const)('%s', (why, make, tile, at) => {
    const b = make();
    const s = begin(b, 4, [...at]);
    expect(noPileAt(b, s, [...tile], at)).toBe(why);
    refused(b, s, lay([...tile], [...at]), NO_FIRE[why]);
    refused(b, s, { t: 'kindle', fire: [...tile], at: [...at] }, NO_FIRE[why]);
  });

  test('a chase, for a log and for the light', () => {
    const b = world([roundWolf(14, 6)]);
    const run = (s: State): State => ({ ...s, tick: 500_000, player: { ...s.player, movedAt: 500_000, chase: { hazard: 'test/wolf', since: 499_000, bites: 0 } } });
    refused(b, run(laid(b, 1)), lay(), NO_FIRE.chase, 500_000);
    refused(b, run(laid(b, 2)), LIGHT, NO_FIRE.chase, 500_000);
  });

  test('what lies there, and the player\'s burning fire', () => {
    const b = world();
    const s = begin(b);
    s.player.ground = { [groundKey(F)]: { 'core/berry': 1 } };
    refused(b, s, lay(), NO_FIRE.taken);
    const lit = begin(b);
    lit.player.own = { at: F, lit: NOON, until: NOON + 10_000, log: 10_000 };
    refused(b, lit, lay(), NO_FIRE.taken);
  });

  test('a heavy stone set down there, for a log and for the light', () => {
    const b = world();
    const heavy = Object.keys(b.params.liftables).find((id) => b.params.liftables[id]!.class === 'arms')!;
    const under = (s: State): State => ({ ...s, player: { ...s.player, stones: { taken: {}, returns: [], placed: { [groundKey(F)]: { [heavy]: 1 } } } } });
    refused(b, under(begin(b)), lay(), NO_FIRE.taken);
    refused(b, under(laid(b, 2)), LIGHT, NO_FIRE.taken);
  });

  test('a tile out of reach, and one that is no tile', () => {
    const b = world();
    refused(b, begin(b), lay([10, 6]), 'That is too far away.');
    refused(b, begin(b), lay([8.5, 6]), 'Where would the fire go?');
  });

  test('the ground\'s own word, as a line', () => {
    const b = world([], slot);
    expect(whyNoFireOn(b, TOWN)).toBe(NO_FIRE.town);
    expect(whyNoFireOn(b, F)).toBe(NO_FIRE.slot);
    expect(whyNoFireOn(b, P)).toBeUndefined();
  });
});

describe('taking back', () => {
  test('one log at a time, the pile gone with the last, and nothing gained by it', () => {
    const b = world();
    const one = ok(b, laid(b, 2), UNLAY);
    expect(one.state.player.pile).toEqual({ at: F, logs: [WOOD] });
    expect(one.events).toEqual([{ e: 'gain', item: WOOD, qty: 1 }]);
    const none = ok(b, one.state, UNLAY).state;
    expect(none.player.pile).toBeUndefined();
    expect(none.player.bag).toEqual(begin(b).player.bag);
    refused(b, none, UNLAY, 'No logs are laid.');
  });

  test('a bag with no room refuses, and the logs stay laid', () => {
    const b = world();
    const s = laid(b, 1);
    const holding = (n: number): State => ({ ...s, player: { ...s.player, bag: { [WOOD]: n } } });
    const n = Array.from({ length: 200 }, (_, k) => k + 1).find((k) => !step(b, holding(k), UNLAY, NOON).ok)!;
    const r = step(b, holding(n), UNLAY, NOON);
    expect(!r.ok && r.error).toMatch(/full|No room|too heavy/i);
    expect(ok(b, holding(n - 1), UNLAY).state.player.bag[WOOD]).toBe(n);
    expect(holding(n).player.pile).toEqual({ at: F, logs: [WOOD] });
  });

  test('a log found on this walk is at stake again, one from home is not', () => {
    const b = world();
    const s = begin(b, 2);
    s.player.outing = { ...(s.player.outing ?? {}), gained: { [WOOD]: 1 } } as State['player']['outing'];
    const two = laid(b, 2, s);
    expect(two.player.pile!.finds).toBe(1);
    const one = ok(b, two, UNLAY).state;
    expect(one.player.outing!.gained[WOOD]).toBeUndefined();
    expect(ok(b, one, UNLAY).state.player.outing!.gained[WOOD]).toBe(1);
  });
});

describe('lighting', () => {
  test('two logs burn exactly as two kindled ones do, the pile gone', () => {
    const b = world();
    const r = ok(b, laid(b, 2), LIGHT);
    const kindled = ok(b, begin(b), { t: 'kindle', fire: F, at: P });
    expect(serialize(r.state)).toBe(serialize(kindled.state));
    expect(r.events).toEqual(kindled.events.filter((e) => e.e !== 'spend'));
    expect(fireBurns(r.state, OWN_FIRE, NOON)).toBe(true);
  });

  test('no pile, one log, the player on the logs, something dropped on them: refused, and they stay', () => {
    const b = world();
    refused(b, begin(b), LIGHT, 'No logs are laid.');
    refused(b, laid(b, 1), LIGHT, 'It needs another log.');
    const on = laid(b, 2);
    on.player.at = [...F];
    refused(b, on, { t: 'light', at: F }, NO_FIRE.feet);
    const over = laid(b, 2);
    over.player.ground = { [groundKey(F)]: { 'core/berry': 1 } };
    refused(b, over, LIGHT, NO_FIRE.taken);
  });

  test('a fire kindled in one press is not made on the pile', () => {
    const b = world();
    refused(b, laid(b, 1), { t: 'kindle', fire: F, at: P }, NO_FIRE.taken);
  });
});

describe('the camp\'s ring', () => {
  const RING = 'core/campfire';
  function beside(): { b: Bundle; s: State; tile: Tile; at: Tile } {
    const b = base;
    const tile = campTile(b, b.camps[RING]!.slot)!;
    const s = begin(b);
    const free = newState(b, 7).player;
    const path = bfsNear(b, s.player, free.at, { x: tile[0], y: tile[1], w: 1, h: 1 })!;
    const at = path[path.length - 1]!.join() === tile.join() ? path[path.length - 2]! : path[path.length - 1]!;
    s.player.at = [...at];
    return { b, s, tile, at };
  }

  test('laid and lit there, the logs are the campfire `build` makes', () => {
    const { b, s, tile, at } = beside();
    const two = ok(b, ok(b, s, lay(tile, at)).state, lay(tile, at)).state;
    refused(b, two, { t: 'build', camp: RING, at }, NO_FIRE.taken);
    const lit = ok(b, two, { t: 'light', at });
    const built = ok(b, s, { t: 'build', camp: RING, at });
    expect(lit.state.player.camp).toContain(RING);
    expect(lit.state.player.own).toBeNull();
    expect(serialize(lit.state)).toBe(serialize(built.state));
    expect(lit.events).toEqual(built.events.filter((e) => e.e !== 'spend'));
    refused(b, { ...lit.state, player: { ...lit.state.player, busyUntil: 0 } }, lay(tile, at), NO_FIRE.taken);
  });
});

describe('saves and logs', () => {
  test('a save from before the pile loads with none and lays one; a pile survives a load', () => {
    const b = world();
    const old = begin(b);
    old.kernel = '0.72.0';
    const now = adaptState(b, migrateState(JSON.parse(serialize(old)) as State))!;
    expect('pile' in now.player).toBe(false);
    const pile = laid(b, 2);
    pile.content = 'an older one';
    expect(adaptState(b, JSON.parse(serialize(pile)) as State)!.player.pile).toEqual({ at: F, logs: [WOOD, WOOD] });
  });

  test('ground that takes no fire any more gives the logs back at the player\'s feet', () => {
    const s = laid(world(), 2);
    s.content = 'an older one';
    const b = world([{ sprite: 'core/base-kit:props/standing_stone', x: F[0], y: F[1], w: 1, h: 1, solid: true }]);
    const now = adaptState(b, s)!;
    expect(now.player.pile).toBeUndefined();
    expect(now.player.ground?.[groundKey(now.player.at)]).toEqual({ [WOOD]: 2 });
  });

  test('a log written by kernel 0.72.0 plays to the same fire, bag and events', () => {
    const old = JSON.parse(readFileSync(new URL('./fixtures/own-fire-log-kernel-0.72.0.json', import.meta.url), 'utf8')) as { log: { a: Action; tick: number }[]; own: unknown; bag: unknown; events: unknown };
    const b = world();
    const r = replay(b, begin(b, 5), old.log);
    expect(r.error).toBeUndefined();
    expect({ own: r.state.player.own, bag: r.state.player.bag, events: r.events }).toEqual({ own: old.own, bag: old.bag, events: old.events });
  });

  test('a replay of laid logs agrees with the steps', () => {
    const b = world();
    const log = [lay(), lay(), UNLAY, lay(), LIGHT].map((a, i) => ({ a, tick: NOON + i * 1000 }));
    const s = log.reduce((st, e) => ok(b, st, e.a, e.tick).state, begin(b));
    expect(serialize(replay(b, begin(b), log).state)).toBe(serialize(s));
  });
});
