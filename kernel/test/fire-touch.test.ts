import { beforeAll, describe, expect, test } from 'vitest';
import {
  KERNEL_VERSION,
  OWN_FIRE,
  adaptState,
  fireBurns,
  fireEmbersAt,
  hpCap,
  isSafe,
  makeWalkable,
  newState,
  nightFalls,
  replay,
  serialize,
  step,
  type Action,
  type Bundle,
  type State,
  type Tile,
} from '@game/kernel';
import { loadPixelBundle } from '../../tools/test/helpers/world.js';

const RING: Tile = [2, 3];
const FLAME: Tile = [3, 3];
const HEARTH: Tile = [4, 3];
const HEARTH_ID = 'test/hearth';
const LOG = 'core/log';
/** Seconds standing in a flame that take a full bar: the owner's word, 21.12 ("less than 20"), set at 15 by the manager; it is `fire.touch_full_ms` in content/core/params.json. */
const FULL_BAR_S = 15;
/** The health that `ms` of contact takes: a bar's share of the time over the full bar's time. */
const share = (b: Bundle, s: State, ms: number): number => (hpCap(b, s) * ms) / (FULL_BAR_S * 1000);
let base: Bundle;

beforeAll(() => {
  base = loadPixelBundle();
});

function world(props: Bundle['map']['props'] = []): Bundle {
  return {
    ...base,
    map: {
      ...base.map,
      width: 8,
      height: 8,
      ground: Array.from({ length: 8 }, () => '........'),
      levels: undefined,
      slots: [],
      props,
      spawn: { x: RING[0], y: RING[1] },
    },
    instances: {},
    npcs: {},
    quests: {},
    restores: {},
    pockets: Object.fromEntries(Object.entries(base.pockets).map(([id, pocket]) => [id, { ...pocket, wake: { x: RING[0], y: RING[1] } }])),
  };
}

function apply(b: Bundle, s: State, action: Action, tick: number, inactiveMs?: number) {
  const result = step(b, s, action, tick, { validateTravel: true, inactiveMs });
  if (!result.ok) throw new Error(result.error);
  return result;
}

function move(b: Bundle, s: State, at: Tile, tick: number, inactiveMs?: number) {
  return apply(b, s, { t: 'move', at }, tick, inactiveMs);
}

function kindled(b: Bundle, tick = 0): State {
  const started = apply(b, newState(b, 7), { t: 'start', race: 'core/human', name: 'Tess' }, 0).state;
  started.player.bag[LOG] = 3;
  return apply(b, started, { t: 'kindle', at: RING, fire: FLAME }, tick).state;
}

function onFlame(b: Bundle, s: State): State {
  return move(b, s, FLAME, s.player.busyUntil).state;
}

describe('flame contact', () => {
  test('each second on the exact tile costs a share of health, with one full bar lasting 15 seconds', () => {
    const b = world();
    let s = onFlame(b, kindled(b));
    const { tick } = s;
    const cap = hpCap(b, s);
    expect(s.player.hp).toBe(cap);
    for (let second = 1; second < FULL_BAR_S; second++) {
      const result = move(b, s, FLAME, tick + second * 1000);
      s = result.state;
      expect(s.player.hp).toBe(cap - (cap * second) / FULL_BAR_S);
      // the hurt line is told once, on the first loss of the stay; the bar alone falls after that
      if (second === 1) expect(result.events).toContainEqual({ e: 'hurt', by: 'fire', id: OWN_FIRE, hp: s.player.hp });
      else expect(result.events).not.toContainEqual(expect.objectContaining({ e: 'hurt' }));
    }
    const last = move(b, s, FLAME, tick + FULL_BAR_S * 1000);
    expect(last.events).toContainEqual({ e: 'hurt', by: 'fire', id: OWN_FIRE, hp: 0 });
    expect(last.events).toContainEqual(expect.objectContaining({ e: 'fall', from: FLAME }));
  });

  test('the adjoining ring stays safe even over a hunting hazard at night', () => {
    const b = world([{
      id: 'test/trap', sprite: 'core/base-kit:props/standing_stone', x: RING[0], y: RING[1], w: 1, h: 1, solid: false,
      hazard: { kind: 'trap', window: ['night'] },
    }]);
    const same = kindled(b, nightFalls(b, 0) - 1000);
    const away = move(b, same, FLAME, same.tick + 1000).state;
    const back = move(b, away, RING, away.tick); // No time in the flame, but this crosses into the active trap.
    expect(isSafe(b, back.state, RING)).toBe(true);
    expect(back.state.player.hp).toBe(same.player.hp);
    expect(back.events).not.toContainEqual(expect.objectContaining({ e: 'hurt' }));
    expect(move(b, back.state, RING, back.state.tick + 10_000).state.player.hp).toBe(same.player.hp);
  });

  test('a quick step through settles only the time before leaving', () => {
    const b = world();
    const s = onFlame(b, kindled(b));
    const out = move(b, s, RING, s.tick + 400).state;
    expect(out.player.hp).toBe(s.player.hp - share(b, s, 400));
    expect(out.player.fireTouchRemainder).toBeUndefined();
    const later = move(b, out, RING, out.tick + 15_000).state;
    expect(later.player.hp).toBe(out.player.hp);
    expect(move(b, later, FLAME, later.tick + 400).state.player.hp).toBe(out.player.hp);
  });

  test('a long silence on the flame tile settles at most five seconds of contact', () => {
    const b = world();
    const s = onFlame(b, kindled(b));
    const back = move(b, s, FLAME, s.tick + 60_000).state;
    expect(back.player.hp).toBe(s.player.hp - share(b, s, 5000));
  });

  test('the hurt line comes once on a stay; the bar keeps falling without more events', () => {
    const b = world();
    let s = onFlame(b, kindled(b));
    const hurts: number[] = [];
    for (let second = 1; second <= 5; second++) {
      const r = move(b, s, FLAME, s.tick + 1000);
      hurts.push(r.events.filter((e) => e.e === 'hurt').length);
      s = r.state;
    }
    expect(hurts).toEqual([1, 0, 0, 0, 0]);
    expect(s.player.hp).toBe(hpCap(b, s) - (hpCap(b, s) * 5) / FULL_BAR_S);
    const out = move(b, s, RING, s.tick + 100).state;
    expect(out.player.fireTouchTold).toBeUndefined();
  });

  test('an already out fire takes no health', () => {
    const b = world();
    const s = kindled(b);
    const out = move(b, s, FLAME, s.player.own!.until).state;
    const later = move(b, out, FLAME, out.tick + 5000);
    expect(later.state.player.hp).toBe(s.player.hp);
    expect(later.events).not.toContainEqual(expect.objectContaining({ e: 'hurt' }));
  });

  test('embers keep the safe ground and take no health, including across the flame boundary', () => {
    const b = world();
    const s = kindled(b);
    const embers = fireEmbersAt(b, s, OWN_FIRE, s.player.own!);
    const lastFlame = move(b, s, FLAME, embers - 1000).state;
    const cooled = move(b, lastFlame, FLAME, embers + 1000).state;
    expect(cooled.player.hp).toBe(s.player.hp - hpCap(b, s) / FULL_BAR_S);
    expect(fireBurns(cooled, OWN_FIRE, cooled.tick)).toBe(true);
    expect(isSafe(b, cooled, RING)).toBe(true);
    expect(move(b, cooled, FLAME, cooled.tick + 1000).state.player.hp).toBe(cooled.player.hp);
  });

  test('skipped time incurs no flame damage, even in a report with active time', () => {
    const b = world();
    const s = onFlame(b, kindled(b));
    const skipped = move(b, s, FLAME, s.tick + 10_000, 10_000).state;
    expect(skipped.player.hp).toBe(s.player.hp);
    const mixed = move(b, skipped, FLAME, skipped.tick + 11_000, 10_000).state;
    expect(mixed.player.hp).toBe(s.player.hp - hpCap(b, s) / FULL_BAR_S);
  });

  test('two nearby fires hurt only for the flame tile actually occupied', () => {
    const b = world([{
      id: HEARTH_ID, sprite: 'core/base-kit:props/campfire_unlit', x: HEARTH[0], y: HEARTH[1], w: 1, h: 1, solid: true, fire: true,
    }]);
    const s = kindled(b);
    const lit = apply(b, s, { t: 'feed', fire: HEARTH_ID, item: LOG, at: FLAME }, s.player.busyUntil).state;
    const cap = hpCap(b, lit);
    expect(makeWalkable(b)(...HEARTH, lit.player)).toBe(false);
    expect(makeWalkable(b, true)(...HEARTH, lit.player)).toBe(true);
    const crossed = move(b, lit, HEARTH, lit.tick + 1000);
    expect(crossed.events.filter((e) => e.e === 'hurt')).toEqual([{ e: 'hurt', by: 'fire', id: OWN_FIRE, hp: cap - cap / FULL_BAR_S }]);
    const atHearth = move(b, crossed.state, HEARTH, crossed.state.tick + 1000);
    expect(atHearth.events.filter((e) => e.e === 'hurt')).toEqual([{ e: 'hurt', by: 'fire', id: HEARTH_ID, hp: cap - (cap * 2000) / (FULL_BAR_S * 1000) }]);
  });

  test('the last point can be lost on the flame tile before taking a step out', () => {
    const b = world();
    const s = onFlame(b, kindled(b));
    s.player.hp = 1000;
    const result = move(b, s, RING, s.tick + 200);
    expect(result.events).toContainEqual({ e: 'hurt', by: 'fire', id: OWN_FIRE, hp: 0 });
    expect(result.events).toContainEqual(expect.objectContaining({ e: 'fall', from: FLAME }));
    expect(result.state.player.falls).toBe(1);
    expect(result.state.player.hp).toBe(hpCap(b, result.state));
  });

  test('the last point can be lost as a jump out is asked for: a fall, and no jump', () => {
    const b = world();
    const s = onFlame(b, kindled(b, b.params.jump.first_minute_ms));
    s.player.hp = 1000;
    const { events } = apply(b, s, { t: 'jump', at: RING }, s.tick + 500);
    expect(events.map((e) => e.e)).toContain('fall');
    expect(events.map((e) => e.e)).not.toContain('jump');
  });

  test('jumping out settles departure once', () => {
    const b = world();
    const s = onFlame(b, kindled(b, b.params.jump.first_minute_ms));
    const result = apply(b, s, { t: 'jump', at: RING }, s.tick + 500);
    expect(result.state.player.at).toEqual(RING);
    expect(result.state.player.hp).toBe(s.player.hp - share(b, s, 500));
  });

  test('an older save on a lit tile begins exposure with its first report', () => {
    const b = world();
    const old = onFlame(b, kindled(b));
    old.kernel = '0.53.0';
    old.content = 'previous-bundle';
    delete old.player.fireTouchRemainder;
    const adapted = adaptState(b, old)!;
    expect(adapted.kernel).toBe(KERNEL_VERSION);
    expect(adapted.player.own).toEqual(old.player.own);
    const first = move(b, adapted, FLAME, adapted.tick + 10_000).state;
    expect(first.player.hp).toBe(old.player.hp);
    expect(move(b, first, FLAME, first.tick + 1000).state.player.hp).toBe(old.player.hp - hpCap(b, first) / FULL_BAR_S);
  });

  test('recorded moves and inactive time replay the same health, state and events across a save', () => {
    const b = world();
    b.params = { ...b.params, hp_cap: b.params.hp_cap + 1 }; // Make the first partial interval carry a fraction.
    const s = kindled(b);
    const start = s.player.busyUntil;
    const log = [
      { a: { t: 'move', at: FLAME }, tick: start },
      { a: { t: 'move', at: FLAME }, tick: start + 333 },
      { a: { t: 'move', at: FLAME }, tick: start + 1333, inactiveMs: 1000 },
      { a: { t: 'move', at: RING }, tick: start + 1400 },
    ] satisfies { a: Action; tick: number; inactiveMs?: number }[];
    const outcomes = [];
    let played = s;
    for (const entry of log) {
      const result = apply(b, played, entry.a, entry.tick, 'inactiveMs' in entry ? entry.inactiveMs : undefined);
      played = result.state;
      outcomes.push(...result.events);
    }
    const options = { validateTravel: true };
    const once = replay(b, s, log, options);
    expect(once.error).toBeUndefined();
    expect(once.events).toEqual(outcomes);
    expect(serialize(once.state)).toBe(serialize(played));
    expect(played.player.hp).toBe(s.player.hp - Math.floor(share(b, s, 400))); // the odd cap leaves a remainder that stays in fireTouchRemainder
    const head = replay(b, s, log.slice(0, 2), options);
    expect(head.state.player.fireTouchRemainder).toBeGreaterThan(0);
    const tail = replay(b, JSON.parse(serialize(head.state)) as State, log.slice(2), options);
    expect([...head.events, ...tail.events]).toEqual(outcomes);
    expect(serialize(tail.state)).toBe(serialize(played));
  });
});
