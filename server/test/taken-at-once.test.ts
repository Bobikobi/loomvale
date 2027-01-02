/**
 * Logs on both sides of kernel 0.79.0 (decisions/2027-01-02-a-lying-thing-is-taken-at-once.md): an account of 0.78 waited over each small stone.
 * Its log plays with that wait and lands on the state it stored; a log of today goes on at once. The first write under today's kernel is a crossing row.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, TAKEN_AT_ONCE_KERNEL, TOWN_TORCH_KERNEL, type Action, type Bundle, type State, type Tile, newState, serialize, step, widenSeed } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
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
