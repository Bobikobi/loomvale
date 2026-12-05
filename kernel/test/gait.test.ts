import { beforeAll, describe, expect, test } from 'vitest';
import { GAITS, gaitStepMs, hearingOf, newState, noiseRadius, step, walkStepMs, type Bundle, type State } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let bundle: Bundle;
let state: State;

beforeAll(() => {
  bundle = loadBundle();
  const result = step(bundle, newState(bundle, 17), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!result.ok) throw new Error(result.error);
  state = result.state;
});

describe('the gaits', () => {
  test('the four gaits use whole milliseconds at the pace allowed by the load', () => {
    const walk = walkStepMs(bundle, state);
    expect(gaitStepMs(bundle, state, 'walk')).toBe(walk);
    expect(gaitStepMs(bundle, state, 'run')).toBe(walk / 2);
    expect(gaitStepMs(bundle, state, 'sneak')).toBe(walk * 2);
    expect(gaitStepMs(bundle, state, 'slow_walk')).toBe(520);
    const loaded = structuredClone(state);
    loaded.player.bag['core/log'] = 100;
    expect(walkStepMs(bundle, loaded)).toBe(bundle.params.load.heavy_step_ms);
    expect(gaitStepMs(bundle, loaded, 'slow_walk')).toBe(Math.floor(bundle.params.load.heavy_step_ms / 0.7));
    for (const gait of GAITS) expect(Number.isInteger(gaitStepMs(bundle, state, gait))).toBe(true);
  });

  test('every load band divides into whole milliseconds for a run', () => {
    const { load, walk_step_ms, gait } = bundle.params;
    for (const pace of [load.light_step_ms, walk_step_ms, load.heavy_step_ms]) expect(pace % gait.run_div).toBe(0);
  });

  test('noise grows with the pace, and a predator hears a slow walk one tile closer', () => {
    expect((['still', 'sneak', 'slow_walk', 'walk', 'run'] as const).map((gait) => noiseRadius(bundle, gait)))
      .toEqual([2, 3, 4, 5, 8]);
    const predator = { eyes: 5 } as Parameters<typeof hearingOf>[1];
    expect(hearingOf(bundle, predator, 'slow_walk')).toBe(4);
  });

  test('an old move without a gait reads walk, and the reach follows the gait', () => {
    const walkMs = walkStepMs(bundle, state);
    // four tiles in a straight line that the map lets the player walk (the spawn's east side is not open on every map)
    const lines: [number, number][] = [[4, 0], [-4, 0], [0, 4], [0, -4]];
    const far = lines
      .map(([dx, dy]): [number, number] => [state.player.at[0] + dx, state.player.at[1] + dy])
      .find((at) => step(bundle, state, { t: 'move', at, gait: 'walk' }, state.player.movedAt + 2 * walkMs).ok);
    if (!far) throw new Error('no straight four-tile walk from the spawn');
    const plain = step(bundle, state, { t: 'move', at: far }, state.player.movedAt + 2 * walkMs);
    const walked = step(bundle, state, { t: 'move', at: far, gait: 'walk' }, state.player.movedAt + 2 * walkMs);
    expect(plain).toEqual(walked);
    // two walk steps of time allow 2 + 2 tiles at a walk; a sneak (half the pace) allows 2 + 1
    const sneaked = step(bundle, state, { t: 'move', at: far, gait: 'sneak' }, state.player.movedAt + 2 * walkMs);
    expect(walked.ok).toBe(true);
    expect(sneaked.ok).toBe(false);
    const slowMs = gaitStepMs(bundle, state, 'slow_walk');
    const slow = { t: 'move', at: far, gait: 'slow_walk' } as const;
    expect(step(bundle, state, slow, state.player.movedAt + 2 * slowMs - 1).ok).toBe(false);
    expect(step(bundle, state, slow, state.player.movedAt + 2 * slowMs).ok).toBe(true);
    const bad = step(bundle, state, { t: 'move', at: state.player.at, gait: 'gallop' as never }, state.player.movedAt + walkMs);
    expect(bad.ok).toBe(false);
  });
});
