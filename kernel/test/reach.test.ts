/** The reach rule is one function (PRESENCE 3.3): what `step` accepts on both its paths is what the function says. */
import { beforeAll, describe, expect, test } from 'vitest';
import { GAITS, fastestStepMs, gaitStepMs, makeWalkable, moveReach, newState, step, stepReach, walkDistance, type Bundle, type State, type Tile } from '@game/kernel';

import { loadPixelBundle } from '../../tools/test/helpers/world.js';

let bundle: Bundle;
let state: State;

beforeAll(() => {
  bundle = loadPixelBundle();
  const result = step(bundle, newState(bundle, 17), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!result.ok) throw new Error(result.error);
  state = result.state;
});

/** Walkable tiles exactly `d` away on the square. */
function ring(d: number): Tile[] {
  const walkable = makeWalkable(bundle);
  const [x, y] = state.player.at;
  const out: Tile[] = [];
  for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === d && walkable(x + dx, y + dy, state.player)) out.push([x + dx, y + dy]);
  return out;
}

const refusedForDistance = (at: Tile, tick: number, validateTravel: boolean): boolean => {
  const result = step(bundle, state, { t: 'move', at }, tick, { validateTravel });
  return !result.ok && result.error === 'That is further than a walk goes in that time.';
};

describe('the reach of a report', () => {
  test('both paths accept up to the shared function and refuse past it', () => {
    const ms = gaitStepMs(bundle, state, 'walk');
    for (const elapsed of [0, ms - 1, ms, 3 * ms]) {
      const tick = state.player.movedAt + elapsed;
      const reach = moveReach(bundle.params, elapsed, ms);
      expect(reach).toBe(stepReach(elapsed, ms));
      for (const at of ring(reach)) {
        expect(refusedForDistance(at, tick, false)).toBe(false);
        expect(refusedForDistance(at, tick, true)).toBe(walkDistance(bundle, state, state.player.at, at, reach) === undefined);
      }
      for (const at of ring(reach + 1)) {
        expect(refusedForDistance(at, tick, false)).toBe(true);
        expect(refusedForDistance(at, tick, true)).toBe(true);
      }
    }
  });

  test('the two paths differ past the cap, and stay so: the logged one has none', () => {
    // a small cap, so tiles past it are near the wake
    const small: Bundle = { ...bundle, params: { ...bundle.params, move_reach_max: 3 } };
    const tick = state.player.movedAt + 1_000_000;
    const far = ring(4).filter((at) => walkDistance(small, state, state.player.at, at, 100) !== undefined);
    expect(far.length).toBeGreaterThan(0);
    for (const at of far) {
      expect(step(small, state, { t: 'move', at }, tick, {}).ok).toBe(true);
      expect(step(small, state, { t: 'move', at }, tick, { validateTravel: true })).toEqual({ ok: false, error: 'That is further than a walk goes in that time.' });
    }
  });

  test('before the last move the capped rule counts no time, the logged one counts it against', () => {
    expect(moveReach(bundle.params, -5000, 406)).toBe(2);
    expect(stepReach(-5000, 406)).toBeLessThan(2);
  });

  test('no load and no gait steps faster than the fastest', () => {
    for (const gait of GAITS) expect(gaitStepMs(bundle, state, gait)).toBeGreaterThanOrEqual(fastestStepMs(bundle));
    const { load, gait, walk_step_ms } = bundle.params;
    for (const ms of [load.light_step_ms, walk_step_ms, load.heavy_step_ms]) expect(Math.floor(ms / gait.run_div)).toBeGreaterThanOrEqual(fastestStepMs(bundle));
  });
});
