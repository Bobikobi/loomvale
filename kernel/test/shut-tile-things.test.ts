import { beforeAll, expect, test } from 'vitest';
import {
  type Action, type Bundle, type State, type Tile,
  newState, replay, serialize, step, walkableFor,
} from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';

const AXE = 'core/axe';
const STONE = 'core/large-stone';
const HERE: Tile = [1, 1];
const NORTH: Tile = [1, 0];
const EAST: Tile = [2, 1];
let base: Bundle;

beforeAll(() => {
  base = loadBundle();
});

function world(ground: string[]): Bundle {
  const map = {
    ...base.map, width: 3, height: 3, ground, props: [], slots: [],
    spawn: { x: 1, y: 1 }, stones: { spots: [] }, levels: undefined,
  };
  return { ...base, map, npcs: {}, instances: {}, restores: {} };
}

function act(b: Bundle, s: State, a: Action, tick = s.tick + 10_000): State {
  const result = step(b, s, a, tick, { validateTravel: true });
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function started(b: Bundle): State {
  const s = act(base, newState(base, 5), { t: 'start', race: 'core/human', name: '' }, 0);
  s.player.at = [b.map.spawn.x, b.map.spawn.y];
  return s;
}

const pick = (at: Tile = HERE, qty?: number): Action => ({ t: 'pickup', item: AXE, at, qty });

test('a map shuts a worn pile in place and it is picked up whole or in parts', () => {
  const open = world(['...', '...', '...']);
  const shut = world(['.T.', '...', '...']);
  const s = started(open);
  s.player.bag[AXE] = 2;
  s.player.wear[AXE] = 30;
  const down = act(open, s, { t: 'drop', item: AXE, qty: 2, at: NORTH });
  const beside = act(open, down, { t: 'move', at: HERE });
  expect(walkableFor(shut, true)(...NORTH, beside.player)).toBe(false);
  expect(beside.player.ground).toEqual({ '1,0': { [AXE]: 2 } });

  const whole = act(shut, beside, pick());
  expect(whole.player.at).toEqual(HERE);
  expect(whole.player.bag[AXE]).toBe(2);
  expect(whole.player.wear[AXE]).toBe(30);
  expect(whole.player.ground).toEqual({});
  expect(whole.player.groundWear).toEqual({});

  const part = act(shut, beside, pick(HERE, 1));
  expect(part.player.bag[AXE]).toBe(1);
  expect(part.player.wear[AXE]).toBeUndefined();
  expect(part.player.ground).toEqual({ '1,0': { [AXE]: 1 } });
  expect(part.player.groundWear).toEqual({ '1,0': { [AXE]: 30 } });
  expect(act(shut, part, pick()).player.wear[AXE]).toBe(30);
});

test('a set stone on a shut diagonal tile is lifted and its open loan ends', () => {
  const b = world(['..T', '...', '...']);
  const s = started(b);
  const loan = { key: '2,0', kind: STONE, at: 100_000 };
  const other = { ...loan, key: '1,2' };
  s.player.stones = {
    taken: {}, placed: { '2,0': { [STONE]: 1 }, '1,2': { [STONE]: 1 } }, returns: [loan, other],
  };
  const up = act(b, s, { t: 'lift', kind: STONE, at: HERE });
  expect(up.player.at).toEqual(HERE);
  expect(up.player.stones).toEqual({
    taken: {}, placed: { '1,2': { [STONE]: 1 } }, returns: [other], carry: STONE,
  });
});

test('a partial pickup transfers the finds and hunt batches from the pile it touches', () => {
  const b = world(['.T.', '...', '...']);
  const s = started(b);
  const item = 'core/hare-meat';
  const first = { qty: 1, until: 90_000 };
  const second = { qty: 1, until: 100_000 };
  s.player.outing = { gained: {}, solved: [], visited: [] };
  s.player.ground = { '1,0': { [item]: 2 } };
  s.player.groundFinds = { '1,0': { items: { [item]: 2 } } };
  s.player.huntStock = { bag: {}, ground: { '1,0': { [item]: [first, second] } } };
  const up = act(b, s, { t: 'pickup', item, at: HERE, qty: 1 }).player;
  expect(up.outing?.gained[item]).toBe(1);
  expect(up.groundFinds).toEqual({ '1,0': { items: { [item]: 1 } } });
  expect(up.huntStock).toEqual({ bag: { [item]: [first] }, ground: { '1,0': { [item]: [second] } } });
});

test('among two shut tiles with the same item, north is taken before east', () => {
  const b = world(['.T.', '..T', '...']);
  const s = started(b);
  s.player.ground = { '2,1': { [AXE]: 1 }, '1,0': { [AXE]: 1 } };
  expect(act(b, s, pick()).player.ground).toEqual({ '2,1': { [AXE]: 1 } });
});

test.each([
  { ground: '.', kind: 'open ground' },
  { ground: '~', kind: 'water' },
])('a pile beside her on $kind is refused as before', ({ ground }) => {
  const b = world(['...', `..${ground}`, '...']);
  const s = started(b);
  s.player.ground = { '2,1': { [AXE]: 1 } };
  expect(step(b, s, pick(), 10_000, { validateTravel: true })).toEqual({
    ok: false, error: 'There is nothing like that here.',
  });
  if (ground === '.') expect(act(b, s, pick(EAST)).player.bag[AXE]).toBe(1);
});

test('a loose pile and a map stone underfoot each take priority over the same kind next door', () => {
  const open = world(['.T.', '...', '...']);
  const b = { ...open, map: { ...open.map, stones: { spots: [{ x: 1, y: 1, kind: STONE }, { x: 1, y: 0, kind: 'core/stone' }] } } };
  const s = started(b);
  s.player.ground = { '1,1': { [AXE]: 1 }, '1,0': { [AXE]: 1 } };
  s.player.stones = { taken: {}, placed: { '1,0': { [STONE]: 1 } }, returns: [] };
  expect(step(b, s, { t: 'lift', kind: 'core/stone', at: HERE }, 10_000, { validateTravel: true })).toMatchObject({ ok: false });
  const picked = act(b, s, pick());
  expect(picked.player.ground).toEqual({ '1,0': { [AXE]: 1 } });
  const lifted = act(b, picked, { t: 'lift', kind: STONE, at: HERE });
  expect(lifted.player.stones).toMatchObject({ taken: { 0: true }, placed: { '1,0': { [STONE]: 1 } }, carry: STONE });
});

test('the real map gives back a pile on 14,21', () => {
  const at: Tile = [13, 21];
  const s = started(base);
  s.player.at = at;
  s.player.ground = { '14,21': { [AXE]: 1 } };
  expect(walkableFor(base, true)(...at, s.player)).toBe(true);
  expect(walkableFor(base, true)(14, 21, s.player)).toBe(false);
  expect(act(base, s, pick(at)).player.bag[AXE]).toBe(1);
});

test('replays a previously accepted pickup and lift to the same saved state', () => {
  const open = world(['...', '...', '...']);
  const shut = world(['.T.', '...', '...']);
  const s = started(open);
  s.player.ground = { '1,1': { [AXE]: 1 }, '1,0': { [AXE]: 1 } };
  s.player.stones = { taken: {}, placed: { '1,1': { [STONE]: 1 }, '1,0': { [STONE]: 1 } }, returns: [] };
  const log = [
    { a: pick(), tick: 10_000 },
    { a: { t: 'lift', kind: STONE, at: HERE } as const, tick: 20_000 },
  ];
  const original = replay(open, s, log, { validateTravel: true });
  expect(original.error).toBeUndefined();
  expect(original.state.player.ground).toEqual({ '1,0': { [AXE]: 1 } });
  expect(original.state.player.stones).toMatchObject({ placed: { '1,0': { [STONE]: 1 } }, carry: STONE });
  const result = replay(shut, s, log, { validateTravel: true });
  expect(result.error).toBeUndefined();
  expect(serialize(result.state)).toBe(serialize(original.state));
  expect(result.events).toEqual(original.events);
});
