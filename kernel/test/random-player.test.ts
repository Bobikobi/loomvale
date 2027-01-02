/**
 * The random player's short run: a few seeds of `pnpm play:random` (tools/src/random-player), on every run of the tests. After every
 * step no count is below zero, no item comes from nowhere, the bag keeps its limits, a refusal changes nothing, and no quest is left
 * without an end; a thing keeps what it carries when put down, a log burns whole or is refused, experience is the active time, and a
 * load of the save changes nothing; at the end the log replays to the same state byte for byte. The animals have a walk of their own:
 * each sound in hearing rouses them, a flight keeps moving and ends. The rules are in `tools/src/random-player/rules.ts`.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import type { Bundle } from '@game/kernel';

import { type PlayOptions, play } from '../../tools/src/random-player/player';
import { playWild } from '../../tools/src/random-player/wild';
import { loadBundle } from '../../tools/test/helpers/world.js';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

/** An old client says how well the work was done. It is claimed here: no source outside the tests may send a grade. */
const claim: PlayOptions['claim'] = (a, int) => (a.t === 'gather' || a.t === 'dig' ? { ...a, grade: int(5) } : a);

describe('a player who plays at random', () => {
  test.each([1, 2, 3, 6])('seed %i breaks no rule in 1500 steps', (seed) => {
    const run = play(bundle, seed, 1500, { claim });
    expect(run.faults).toEqual([]);
    // the run went somewhere: most asks are taken, and the first tasks end
    expect(run.accepted).toBeGreaterThan(1000);
    expect(Object.values(run.state.player.quests)).toContain('done');
  });

  // a longer walk: in 3000 steps this seed also feeds a full fire and comes to a reward with a full bag
  test('seed 7 breaks no rule in 3000 steps', () => {
    expect(play(bundle, 7, 3000, { claim }).faults).toEqual([]);
  });
});

describe('the animals round a player who plays at random', () => {
  test.each([1, 2])('seed %i breaks no rule in 20 scares', (seed) => {
    const run = playWild(bundle, seed, 20);
    expect(run.faults).toEqual([]);
    // the walk met what it checks: flights begun and stones heard
    expect(run.flights).toBeGreaterThan(300);
    expect(run.sounds).toBeGreaterThan(15);
  });
});
