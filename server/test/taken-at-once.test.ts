/**
 * Logs on both sides of kernel 0.79.0 (decisions/2027-01-02-a-lying-thing-is-taken-at-once.md): an account of 0.78 waited over each small stone.
 * Its log plays with that wait and lands on the state it stored; a log of today goes on at once. The first write under today's kernel is a crossing row.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, TAKEN_AT_ONCE_KERNEL, TOWN_TORCH_KERNEL, type Action, type Bundle, type State, type Tile, adaptState, isTownTile, makeWalkable, newState, serialize, step, widenSeed } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
import { takeOpening } from '../src/handover';
import { crossesReplayBreak, proveAccount, replayAccount, replayKernel } from '../src/ledger';

const SEED = widenSeed(77);
let b: Bundle;
let at: Tile;
beforeAll(() => {
  const base = loadBundle();
  const pocket = Object.keys(base.pockets)[0]!;
  // the small stone lies where she wakes
  const wake = base.races['core/human'] ? base.pockets[pocket]!.wake : undefined;
  if (!wake) throw new Error('no wake');
  b = { ...base, pockets: Object.fromEntries(Object.entries(base.pockets).map(([id, p]) => [id, { ...p, wake }])), map: { ...base.map, stones: { spots: [{ x: wake.x, y: wake.y, kind: 'core/stone' }] } } } as Bundle;
  at = [wake.x, wake.y];
});

/** A stone is taken and put down again `gap` later: after the lift's own time a log an older kernel and today's both take, at once only today's. */
function account(kernel: string, gap: number) {
  const log: { action: Action; tick: number }[] = [
    { action: { t: 'start', race: 'core/human', name: 'Tess' }, tick: 0 },
    { action: { t: 'lift', kind: 'core/stone', at }, tick: 2000 },
    { action: { t: 'drop', item: 'core/stone', qty: 1, at }, tick: 2000 + gap },
  ];
  let state: State = { ...newState(b, SEED), kernel };
  for (const { action, tick } of log) {
    const r = step(b, state, action, tick, { validateTravel: true });
    if (!r.ok) return `${action.t}: ${r.error}`;
    state = r.state;
  }
  return { state, log: log.map((row, i) => ({ seq: i + 1, ...row })) };
}
const played = (kernel: string, gap: number) => {
  const a = account(kernel, gap);
  if (typeof a === 'string') throw new Error(a);
  return a;
};

describe('the kernel a log plays under', () => {
  test('a version between the town\'s rule and this one plays as itself; older and newer ones as before', () => {
    for (const v of [TOWN_TORCH_KERNEL, '0.77.0', '0.78.0']) expect(replayKernel(v)).toBe(v);
    expect(replayKernel('0.75.3')).toBe('0.75.0');
    for (const v of ['0.74.0', TAKEN_AT_ONCE_KERNEL, KERNEL_VERSION, undefined, 'x']) expect(replayKernel(v)).toBe(KERNEL_VERSION);
  });
});

describe('an account that took a small stone', () => {
  test('of kernel 0.78: its log lands on the state it stored, with the wait it had', () => {
    const old = played('0.78.0', b.params.stones.lift_ms);
    expect(old.state.player.busyUntil).toBe(2000 + b.params.stones.lift_ms);
    expect(played(KERNEL_VERSION, b.params.stones.lift_ms).state.player.busyUntil).toBeLessThanOrEqual(2000);
    const again = replayAccount(b, SEED, old.log, old.state.kernel);
    if (!again.ok) throw new Error(again.problem);
    expect(serialize(again.replay.state)).toBe(serialize(old.state));
    expect(proveAccount(b, { seed: SEED, log: old.log, state: old.state, ledger: [] }).problems).toEqual([]);
    expect(crossesReplayBreak(old.state.kernel, KERNEL_VERSION)).toBe(true);
  });

  test('of today: its next act comes in the same moment, which 0.78 refuses', () => {
    const now = played(KERNEL_VERSION, 1);
    expect(proveAccount(b, { seed: SEED, log: now.log, state: now.state, ledger: [] }).problems).toEqual([]);
    expect(account('0.78.0', 1)).toBe('drop: You are still busy.');
  });
});

describe('a guest whose opening spans the two kernels signs up', () => {
  const SECRET = widenSeed(4242);
  /** The same land with the stone and the waking on a town tile: nothing gained there is the gain of an outing, which the update ends by a rule of its own. */
  let t: Bundle;
  let here: Tile;
  beforeAll(() => {
    const walkable = makeWalkable(b);
    const { player } = newState(b, SEED);
    const tiles = Array.from({ length: b.map.width * b.map.height }, (_, i): Tile => [i % b.map.width, Math.floor(i / b.map.width)]);
    here = tiles.find((q) => isTownTile(b, q) && walkable(q[0], q[1], player))!;
    const wake = { x: here[0], y: here[1] };
    t = { ...b, pockets: Object.fromEntries(Object.entries(b.pockets).map(([id, p]) => [id, { ...p, wake }])), map: { ...b.map, stones: { spots: [{ ...wake, kind: 'core/stone' }] } } } as Bundle;
  });
  /** A stone taken under 0.78, the game updated `later` after the press, and played on to `end`; the copy is the phone's, as it sends it. */
  const guest = (later: number, end?: number, edit: (s: State) => State = (s) => s) => {
    let state: State = { ...newState(t, SEED), kernel: '0.78.0' };
    const log: { a: Action; tick: number }[] = [];
    const play = (a: Action, tick: number): void => {
      const r = step(t, state, a, tick);
      if (!r.ok) throw new Error(`${a.t}: ${r.error}`);
      state = r.state;
      log.push({ a, tick });
    };
    play({ t: 'start', race: 'core/human', name: 'Tess' }, 0);
    play({ t: 'lift', kind: 'core/stone', at: here }, 2000);
    state = adaptState(t, state, 2000 + later)!;
    expect(state.kernel).toBe(KERNEL_VERSION);
    if (end !== undefined) play({ t: 'move', at: here }, end);
    return takeOpening(t, { seed: SEED, log, state: serialize(edit(state)) }, SECRET, 5_000_000);
  };
  const waited = (until: number) => (s: State): State => ({ ...s, player: { ...s.player, busyUntil: until } });

  test('the wait of the older kernel is over: the opening is kept, and the state kept is the replay\'s own', () => {
    const kept = guest(700, 4000);
    expect(kept).toMatchObject({ kept: true, via: 'adapt' });
    expect(kept.record.state.player.bag['core/stone']).toBe(1);
    expect(kept.record.state.player.busyUntil).toBeLessThanOrEqual(2000);
  });

  test('a wait still running that the replay does not have is refused, as is any other difference beside a spent one', () => {
    const refused = { kept: false, problem: 'the replay does not land on the phone\'s state' };
    expect(guest(700, 4000, waited(4001))).toMatchObject(refused);
    expect(guest(700, 4000, waited(-1))).toMatchObject(refused);
    expect(guest(700, 4000, (s) => ({ ...s, player: { ...s.player, bag: { ...s.player.bag, 'core/stone': 2 } } }))).toMatchObject(refused);
  });

  test('and a wait the replay still has is not told away by the copy', () => {
    const walkable = makeWalkable(t);
    const beside = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([x, y]): Tile => [here[0] + x, here[1] + y]).find((q) => walkable(q[0], q[1], newState(t, SEED).player))!;
    const log: { a: Action; tick: number }[] = [{ a: { t: 'start', race: 'core/human', name: 'Tess' }, tick: 0 }, { a: { t: 'jump', at: beside }, tick: 2000 }];
    let state: State = newState(t, SEED);
    for (const { a, tick } of log) {
      const r = step(t, state, a, tick);
      if (!r.ok) throw new Error(`${a.t}: ${r.error}`);
      state = r.state;
    }
    expect(state.player.busyUntil).toBeGreaterThan(2000);
    const sent = (s: State) => takeOpening(t, { seed: SEED, log, state: serialize(s) }, SECRET, 5_000_000);
    expect(sent(state)).toMatchObject({ kept: true });
    expect(sent(waited(0)(state))).toMatchObject({ kept: false });
  });
});
