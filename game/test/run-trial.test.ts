/** The run trial (`?run=1.5`): her run at 242 ms a tile, the wolf's bites stretched with it, and nothing else moved; no switch, or an account, is today's game. */
import { beforeEach, expect, test, vi } from 'vitest';

import { type Bundle, type State, bitesAfter, fastestStepMs, gaitStepMs, newState, step, wildAnimal, wildStep, wildWorld } from '@game/kernel';

import { JOG_RATE } from '../src/clips';
import { applyRunTrial, runTrialOf } from '../src/run-trial';
import { loadBundle } from '../../tools/test/helpers/world';

let b: Bundle;
let state: State;
beforeEach(() => {
  JOG_RATE.inRun = 0.5;
  b = structuredClone(loadBundle());
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  state = r.state;
});

/** The first elapsed ms at which the chase has made `n` bites. */
const biteAt = (n: number): number => {
  let ms = 0;
  while (bitesAfter(b, ms) < n) ms++;
  return ms;
};
const numbers = () => ({ walk: gaitStepMs(b, state, 'walk'), run: gaitStepMs(b, state, 'run'), least: fastestStepMs(b), first: biteAt(1), next: biteAt(2) - biteAt(1), jog: JOG_RATE.inRun });
const TODAY = { walk: 364, run: 182, least: 182, first: 5342, next: 4273, jog: 0.5 };

test('only `?run=1.5` is the switch', () => {
  expect(['?run=1.5', '?debug&run=1.5'].map(runTrialOf)).toEqual([true, true]);
  expect(['', '?run', '?run=2', '?run=15', '?walk=old'].map(runTrialOf)).toEqual([false, false, false, false, false]);
});

test('with no switch nothing moves; with it the run and the bites do, and the next game without it has its own back', () => {
  applyRunTrial(b, false, false);
  expect(numbers()).toEqual(TODAY);
  applyRunTrial(b, true, false);
  applyRunTrial(b, true, false);
  expect(numbers()).toEqual({ walk: 364, run: 242, least: 242, first: 7133, next: 5705, jog: 1000 / 1500 });
  applyRunTrial(b, false, false);
  expect(numbers()).toEqual(TODAY);
});

test('she has as many running steps before each bite, at a light load and a steady one', () => {
  const steps = () => {
    const steady = Math.floor((b.params.walk_step_ms * 1000) / b.params.gait.run_permille);
    const { run, first, next } = numbers();
    return [first / run, first / steady, next / run].map(Math.floor);
  };
  expect(steps()).toEqual([29, 26, 23]);
  applyRunTrial(b, true, false);
  expect(steps()).toEqual([29, 26, 23]);
});

test('with an account the switch does nothing and says so', () => {
  const said = vi.spyOn(console, 'info').mockImplementation(() => undefined);
  applyRunTrial(b, true, true);
  expect(numbers()).toEqual(TODAY);
  expect(said).toHaveBeenCalledOnce();
  // a guest's game under the trial, then a sign-in on the same page
  applyRunTrial(b, true, false);
  applyRunTrial(b, true, true);
  expect(numbers()).toEqual(TODAY);
});

test('a deer startled beside her flees the same way at the same pace', () => {
  const flight = (): string[] => {
    const world = wildWorld(b);
    const deer = world.animals.findIndex((a) => a.kind === 'core/roe');
    expect(deer).toBeGreaterThanOrEqual(0);
    const start = world.animals[deer]!.c.at;
    const at: [number, number] = [start[0] + 1, start[1]];
    const s = { ...state, player: { ...state.player, at } } as State;
    const way: string[] = [];
    for (let ms = 0; ms < 8000; ms += 100) {
      wildStep(b, world, s, { face: [-1, 0], gait: 'run', asleep: false }, ms);
      way.push(wildAnimal(world, world.animals[deer]!.spot)!.c.at.join());
    }
    return way;
  };
  const today = flight();
  expect(new Set(today).size).toBeGreaterThan(4);
  applyRunTrial(b, true, false);
  expect(flight()).toEqual(today);
});
