/**
 * A taken animal's time away is `refill_min` whole minutes of play when its kind names it, else `refill_d` game days
 * (HUNTING 8, public #963). One function reads it for the stone take, the fallen foe and the value table.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, MINUTE_MS, newState, preyKey, refillMs, step, activitiesOf } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const DAY = 1_200_000;
let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });

describe('refillMs', () => {
  test('minutes win over days, and a kind with no minutes keeps its days', () => {
    expect(refillMs({ day_length_ms: DAY }, { refill_d: 1, refill_min: 4 })).toBe(4 * MINUTE_MS);
    expect(refillMs({ day_length_ms: DAY }, { refill_d: 3 })).toBe(3 * DAY);
    expect(refillMs({ day_length_ms: DAY }, undefined)).toBe(DAY);
  });
});

describe('the core valley', () => {
  const minutes = (id: string) => bundle.map.creatures!.kinds[id]!.hunt!.spawn.refill_min;

  test('small game is back in 3 to 5 minutes, medium game in 6 to 8, a predator in 10 to 12', () => {
    expect(minutes('core/hare')).toBeGreaterThanOrEqual(3);
    expect(minutes('core/hare')).toBeLessThanOrEqual(5);
    expect(minutes('core/roe')).toBeGreaterThanOrEqual(6);
    expect(minutes('core/roe')).toBeLessThanOrEqual(8);
    expect(minutes('core/wolf')).toBeGreaterThanOrEqual(10);
    expect(minutes('core/wolf')).toBeLessThanOrEqual(12);
  });

  test('a hare taken by a stone is away for its minutes, not for a game day', () => {
    const r = step(bundle, newState(bundle, 963), { t: 'start', race: 'core/human', name: 'Refill' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s: State = r.state;
    s.player.bag = { 'core/stone': 3 };
    const i = bundle.map.creatures!.spots.findIndex((sp) => sp.kind === 'core/hare');
    const sp = bundle.map.creatures!.spots[i]!;
    s.player.at = [sp.x + 1, sp.y];
    const t = step(bundle, s, { t: 'throw', at: s.player.at, aim: [sp.x, sp.y], kind: 'core/stone', power: bundle.params.stones.throw_min_power, prey: i }, 0);
    if (!t.ok) throw new Error(t.error);
    expect(t.state.player.preyReturns![preyKey(sp)]).toBe(minutes('core/hare')! * MINUTE_MS);
  });

  test('the value table counts the same return as the kernel', () => {
    // a kind with no spot has no capacity to count (the wolf: no spot while a danger-2 kind is the hazard's)
    const hunt = activitiesOf(bundle).filter((a) => a.verb === 'hunt' && a.capacity);
    for (const a of hunt) {
      const spawn = bundle.map.creatures!.kinds[a.id]!.hunt!.spawn;
      expect(a.capacity?.respawn_ms, a.id).toBe(refillMs(bundle.params, spawn));
    }
    expect(hunt.length).toBeGreaterThan(0);
  });
});
