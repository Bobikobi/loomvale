/** A guest's opening played while the basket was in the game cannot be replayed today: the account starts fresh, as after any replay break. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, NO_BASKET_KERNEL, widenSeed, type Bundle } from '@game/kernel';
import { takeOpening } from '../src/handover.js';
import { crossesReplayBreak } from '../src/ledger.js';
import { loadBundle } from '../../tools/test/helpers/world.js';

const OLD = JSON.parse(readFileSync(new URL('../../kernel/test/fixtures/save-kernel-0.66.0-basket.json', import.meta.url), 'utf8')) as {
  seed: unknown;
  log: unknown[];
  state: string;
};

let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

describe('a log from before the basket left', () => {
  test('is refused at the step that takes the basket up, and the account starts fresh', () => {
    const taken = takeOpening(b, { seed: OLD.seed, log: OLD.log, state: OLD.state }, widenSeed(4040), 1_000_000);
    expect(taken.kept).toBe(false);
    if (taken.kept) return;
    const picked = (OLD.log as { a: { t: string } }[]).findIndex((entry) => entry.a.t === 'dig');
    expect(taken.problem).toContain(`step ${picked} does not play`);
    expect(taken.record.state.player.bag).toEqual({});
  });

  test('an account stored on the kernel before crosses a replay break', () => {
    expect(crossesReplayBreak('0.66.0', KERNEL_VERSION)).toBe(true);
    expect(crossesReplayBreak(NO_BASKET_KERNEL, KERNEL_VERSION)).toBe(false);
  });
});
