/**
 * The run trial (`?run=1.5`): her run at one and a half times the walk instead of two, for the owner to play beside today's. A trial only: with no switch
 * nothing here changes anything. The wolf's bites are stretched with it, so she has as many running steps before each as today, and the animals keep
 * their own run (`gait.run_div`). In a game with an account the server's clock bites, so the switch does nothing there.
 */
import type { Bundle } from '@game/kernel';

import { JOG_RATE } from './clips';

interface RunNumbers {
  /** her run, thousandths of the walk (`gait.run_permille`) */
  run: number;
  catch: number;
  bite: number;
}

const TRIAL: RunNumbers = { run: 1500, catch: 7133, bite: 5705 };

/** What each bundle's numbers were before a trial, so the next game on the page can have them back. */
const before = new WeakMap<Bundle, RunNumbers>();

/** Whether the page asks for the trial. Only the one pace is on trial: any other number is no switch. */
export const runTrialOf = (search: string): boolean => new URLSearchParams(search).get('run') === '1.5';

/** Gives the page's bundle the trial's three numbers, or its own back. Called as the pixel world takes a game, before its first frame; the world and the session read the one set of params. The 3D door never calls it. */
export function applyRunTrial(bundle: Bundle, asked: boolean, account: boolean): void {
  const was = before.get(bundle);
  const on = asked && !account;
  if (asked && account) console.info('?run=1.5 does nothing in a game with an account: the server keeps the time of the bites.');
  if (!on && !was) return;
  const { gait, hazard: { predator } } = bundle.params;
  const own = was ?? { run: gait.run_permille, catch: predator.catch_ms, bite: predator.bite_ms };
  before.set(bundle, own);
  const now = on ? TRIAL : own;
  gait.run_permille = now.run;
  predator.catch_ms = now.catch;
  predator.bite_ms = now.bite;
  JOG_RATE.inRun = 1000 / now.run;
}
