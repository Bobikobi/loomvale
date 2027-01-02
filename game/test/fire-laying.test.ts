import { type Action, type Bundle, type State, type Tile, campTile, groundKey, makeWalkable, migrateState, newState, NO_FIRE, serialize, step } from '@game/kernel';
import { describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { facedPileOffer, fireLogAim, firePlacementError, firePlacementWord, firstFireLog, layLog, pileLogToTake } from '../src/fire-laying';
import { T } from '../src/config';
import { campfireLogCut } from '../src/effects';
import { logCentre } from '../src/fires';
import { type DrawLaid, FireLogs } from '../src/scenes/piles';

vi.mock('../src/kitart', () => ({
  kitImage: vi.fn(),
  layOnGround: vi.fn(),
}));

const LOG = 'core/log';
const CAMP = 'core/campfire';
const b = loadBundle();
const ring = campTile(b, 'fire')!;
const walk = makeWalkable(b);
const besideRing = ([[ring[0] - 1, ring[1]], [ring[0] + 1, ring[1]], [ring[0], ring[1] - 1], [ring[0], ring[1] + 1]] satisfies Tile[])
  .find(([x, y]) => walk(x, y, { restored: [], camp: [] }))!;
const field: Tile = [8, 6];
const beside: Tile = [7, 6];
const town: Tile = [3, 9];
const water: Tile = [3, 6];
const noon = 100_000;

function started(at: Tile, bundle = b, tick = 0) {
  const r = step(bundle, newState(bundle, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.at = at;
  r.state.player.movedAt = r.state.tick = tick;
  r.state.player.bag = { [LOG]: 2 };
  return r.state;
}

function meadow(why?: keyof typeof NO_FIRE): Bundle {
  const w = structuredClone(b);
  const inside = (r: { x: number; y: number; w: number; h: number }) => r.x < 18 && r.x + r.w > 2 && r.y < 11 && r.y + r.h > 2;
  w.map.ground = w.map.ground.map((row, y) => {
    if (y < 2 || y >= 11) return row;
    return row.slice(0, 2) + (y === town[1] ? '.=' : y === water[1] ? '.~' : '..') + '.'.repeat(14) + row.slice(18);
  });
  if (w.map.levels) w.map.levels = w.map.levels.map((row, y) => y < 2 || y >= 11 ? row : row.slice(0, 2) + '0'.repeat(16) + row.slice(18));
  w.map.slots = w.map.slots.filter((slot) => !inside(slot));
  w.map.props = w.map.props.filter((prop) => !inside(prop) && !prop.hazard);
  w.instances = Object.fromEntries(Object.entries(w.instances).filter(([, i]) => !inside({ ...i, w: 1, h: 1 })));
  if (why === 'slot') w.map.slots.push({ id: 'test/spot', kind: 'resource', x: field[0], y: field[1], w: 1, h: 1, tag: 'meadow' });
  if (why === 'wolf' || why === 'chase') {
    const x = why === 'wolf' ? 10 : 14;
    w.map.props.push({
      id: 'test/wolf', sprite: 'core/base-kit:props/standing_stone', x, y: 6, w: 1, h: 1, solid: false,
      hazard: { kind: 'predator', window: ['night'], round: [[x, 6], [x + 1, 6], [x + 1, 7], [x, 7]], eyes: 2 },
    });
  }
  return w;
}

describe('placing a fire', () => {
  test('a wild pile can take a spare log but cannot take a log the open campfire needs', () => {
    const w = meadow();
    const state = started(beside, w, noon);
    state.player.quests['core/first-fire'] = 'active';
    state.player.pile = { at: field, logs: [LOG] };
    const account = { state, pos: beside, check: () => undefined };
    expect(facedPileOffer(w, account, field)).toBeUndefined();
    expect(firePlacementError(w, account, LOG, field)).toBeDefined();
    account.state = { ...state, player: { ...state.player, bag: { ...state.player.bag, [LOG]: 3 } } };
    expect(facedPileOffer(w, account, field)?.action.t).toBe('lay');
    expect(firePlacementError(w, account, LOG, field)).toBeUndefined();
  });

  test.each([
    ['town', 'In town', town, [4, 9]], ['solid', 'No ground', water, [4, 6]], ['feet', 'Step off', beside, beside],
    ['taken', 'Taken', field, beside], ['slot', 'Not here', field, beside],
    ['wolf', 'Wolf ground', field, beside], ['chase', 'Not now', field, beside],
  ] satisfies [keyof typeof NO_FIRE, string, Tile, Tile][])('prompts with the short %s refusal and keeps the log on A', (key, word, tile, at) => {
    const w = meadow(key);
    const tick = key === 'chase' ? 500_000 : noon;
    const state = started(at, w, tick);
    if (key === 'taken') state.player.ground = { [groundKey(tile)]: { 'core/berry': 1 } };
    if (key === 'chase') state.player.chase = { hazard: 'test/wolf', since: tick - 1000, bites: 0 };
    const session = { state, pos: at, check: (action: Action) => {
      const result = step(w, state, action, tick);
      return result.ok ? undefined : result.error;
    } };
    const before = serialize(state);
    const error = firePlacementError(w, session, LOG, tile);
    expect(error).toBe(NO_FIRE[key]);
    expect(firePlacementWord(error!)).toBe(word);
    expect(step(w, state, layLog(session, LOG, tile), tick)).toEqual({ ok: false, error: NO_FIRE[key] });
    expect(serialize(state)).toBe(before);
  });

  test('a log that follows her feet inside one tile asks the kernel once, and a changed state asks again', () => {
    const w = meadow();
    const check = vi.fn((): string | undefined => undefined);
    const state = started(beside, w, noon);
    // more than the open campfire asks for, so a log is free to lie here
    state.player.bag[LOG] = 5;
    const session = { state, pos: beside, check };
    for (let x = -8; x < 8; x++) expect(firePlacementError(w, session, LOG, field, { x, y: 0, turn: 1 })).toBeUndefined();
    expect(check).toHaveBeenCalledOnce();
    expect(check).toHaveBeenCalledWith(layLog(session, LOG, field));
    session.state = { ...session.state, player: { ...session.state.player, bag: {} } };
    check.mockReturnValue('You do not have any.');
    expect(firePlacementError(w, session, LOG, field, { x: 0, y: 0, turn: 1 })).toBe('You do not have any.');
    expect(check).toHaveBeenCalledTimes(2);
  });

  test('hands that come free and a fire that burns out ask again with the state as it was', () => {
    const w = meadow();
    const state = started(beside, w, noon);
    state.player.bag[LOG] = 5;
    state.player.busyUntil = noon + 100;
    state.player.own = { at: [10, 6], until: noon + 200 } as NonNullable<State['player']['own']>;
    const check = vi.fn((): string | undefined => undefined);
    const session = { state, pos: beside, check, tick: noon };
    const ask = (tick: number) => {
      session.tick = tick;
      firePlacementError(w, session, LOG, field, { x: 0, y: 0, turn: 1 });
      return check.mock.calls.length;
    };
    expect([noon, noon + 50, noon + 100, noon + 150, noon + 200, noon + 250].map(ask)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  test('a log aimed beside the pile’s tile is asked closer, and one clear of the first is asked to touch it', () => {
    const w = meadow();
    const state = started(beside, w, noon);
    state.player.bag[LOG] = 5;
    state.player.pile = { at: field, logs: [LOG], lie: [{ x: -7, y: 0, turn: 1 }] };
    const session = { state, pos: beside, check: () => undefined };
    const word = (x: number, y: number) => firePlacementWord(firePlacementError(w, session, LOG, field, { x, y, turn: 1 })!);
    expect(word(9, 0)).toBe('Closer to the log');
    expect(word(7, -7)).toBe('Touch the log');
  });

  test('while the first fire is asked for, its two logs are offered in the ring and nowhere else', () => {
    const state = started(besideRing);
    state.player.quests['core/first-fire'] = 'active';
    expect(firstFireLog(b, state, ring)).toBe(LOG);
    expect(firstFireLog(b, state, field)).toBeUndefined();
    state.player.bag[LOG] = 4;
    expect(firstFireLog(b, state, field)).toBe(LOG);
  });

  test("the black logs of one's own fire are fed, and a new fire is offered there once they are ash", () => {
    const state = started(besideRing);
    state.player.bag[LOG] = 4;
    const until = state.tick + 1_000;
    state.player.own = { at: [field[0], field[1]], lit: state.tick, until, log: 1_000 };
    expect(firstFireLog(b, state, field, until - 1)).toBeUndefined();
    expect(firstFireLog(b, state, field, until + 1)).toBeUndefined();
    expect(firstFireLog(b, state, field, until + b.params.day_length_ms)).toBe(LOG);
  });

  test('a log can be taken back even after the last bag log was laid', () => {
    const at = besideRing;
    const state = started(at);
    state.player.bag = {};
    state.player.pile = { at: ring, logs: [LOG, LOG] };
    expect(pileLogToTake(state, at)).toBe(LOG);
    expect(pileLogToTake(state, [ring[0] + 2, ring[1]])).toBeUndefined();
    const r = step(b, state, { t: 'unlay', at }, 0);
    expect(r.ok && r.state.player.bag[LOG]).toBe(1);
    expect(r.ok && r.state.player.pile?.logs).toEqual([LOG]);
  });

  test('the ring takes two lay acts, then light completes the first task', () => {
    const at = besideRing;
    let state = started(at);
    state.player.busyUntil = 0;
    const s = { pos: at };
    for (let i = 1; i <= 2; i++) {
      const r = step(b, state, layLog(s, LOG, ring), 0);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
      expect(state.player.pile?.logs).toHaveLength(i);
      expect(state.player.camp).not.toContain(CAMP);
    }
    const r = step(b, state, { t: 'light', at }, 0);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.pile).toBeUndefined();
    expect(r.state.player.own).toBeNull();
    expect(r.events).toContainEqual({ e: 'build', camp: CAMP });
    expect(r.state.player.quests['core/first-fire']).toBe('done');
    expect(r.state.player.gold - state.player.gold).toBe(30_000);
    expect(r.state.player.restored).toContain('core/old-bridge');
  });

  test('the account view can show the ring’s ground refusal from public state', () => {
    const state = started(ring);
    expect(firePlacementError(b, { state, pos: ring, check: () => undefined }, LOG, ring)).toBe(NO_FIRE.feet);
  });

  test('a restored half pile draws its log once, then adds a crossed log when finished', () => {
    const w = meadow();
    const action = layLog({ pos: beside }, LOG, field);
    const laid = step(w, started(beside, w, noon), action, noon);
    if (!laid.ok) throw new Error(laid.error);
    const fromSave = migrateState(JSON.parse(serialize(laid.state)) as State);
    expect(fromSave.player.pile).toEqual({ at: field, logs: [LOG] });
    const draw = vi.fn<DrawLaid>(() => undefined);
    const logs = new FireLogs(draw, 1);
    logs.refresh(fromSave.player.pile);
    logs.refresh(structuredClone(fromSave.player.pile));
    const spot = logCentre(field, { x: 0, y: 0, turn: 7 }, T);
    expect(draw.mock.calls).toEqual([[1, ...spot, 1, false, 7]]);
    const finished = step(w, fromSave, action, noon);
    if (!finished.ok) throw new Error(finished.error);
    logs.refresh(finished.state.player.pile);
    expect(draw).toHaveBeenLastCalledWith(1, ...spot, 1.001, false, 1);
  });

  test('body and pointer poses are free within the tile, and turning keeps the centre', () => {
    const state = started(beside, meadow(), noon);
    const body = [7.5 * T, 6.25 * T] as const;
    expect(fireLogAim(state, beside, field, body, [1, 0], 0)).toEqual({ tile: field, lie: { x: -3, y: -4, turn: 7 }, mouse: false });
    const point = logCentre(field, { x: 2, y: 3, turn: 0 }, T);
    expect(fireLogAim(state, beside, field, body, [1, 0], 1, point)).toEqual({ tile: field, lie: { x: 2, y: 3, turn: 1 }, mouse: true });
  });

  test('each turn changes the drawn log and the next turn returns to the original pose', () => {
    const state = started(beside, meadow(), noon);
    const body = [7.5 * T, 6.25 * T] as const;
    const cuts = [0, 1, 2].map((turns) => campfireLogCut(fireLogAim(state, beside, field, body, [1, 0], turns).lie.turn));
    expect(cuts[1]).not.toEqual(cuts[0]);
    expect(cuts[2]).toEqual(cuts[0]);
  });

  test('open ground prints only the next log and the ring prints its cross', () => {
    const draw = vi.fn<DrawLaid>(() => undefined);
    const logs = new FireLogs(draw, 1);
    logs.showPrint(0, field, false);
    logs.showPrint(1, field, false, [12, 8]);
    expect(draw.mock.calls.map(([n]) => n)).toEqual([1, 2]);
    expect(draw).toHaveBeenLastCalledWith(2, 12, 8, 0.99, true, undefined);
  });
});
