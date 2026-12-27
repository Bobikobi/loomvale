/**
 * `figure-carry`, the walk of a figure under an object held in both hands. Its pace is the one the kernel gives a heavy load (`params.load.heavy_step_ms`, `walkStepMs` in kernel/src/load.ts), and the
 * `load` line asks the meta what made it heavy: the object, the whole weight and the figure's might. A light walk has nothing to name there, so it cannot call itself a carry.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Check } from './clip-gate.js';
import { REPO_ROOT } from './load';

/** The body a clip names for this walk. */
export const CARRY = 'figure-carry';

/** What the figure carried in the take. */
export interface CarryLoad {
  /** The object in both hands, a liftable of the class `arms` (`core/large-stone`). */
  carries: string;
  /** The whole load the pace reads, the object and the bag (`loadWeight` in kernel/src/load.ts). */
  weight: number;
  might: number;
  /** The figure's race, `core/human` when absent: a light frame counts less of the weight (`pace_load_permille`). */
  race?: string;
}

interface Params {
  load: { base: { value: number }; max_permille: { value: number }; heavy_step_ms: { value: number } };
  per_point: { might: { value: number } };
  liftables: Record<string, { class: string; weight: { value: number } }>;
}
interface Race { id: string; race: { body?: { effects?: { effect: string; value: number }[] } } }

const PARAMS = 'content/core/params.json';
const readJson = (file: string): unknown => JSON.parse(readFileSync(join(REPO_ROOT, file), 'utf8'));
const params = (): Params => (readJson(PARAMS) as { params: Params }).params;

/** Milliseconds a tile under a heavy load, the content's own number. */
export const carryStepMs = (): number => params().load.heavy_step_ms.value;

/** The share of a load a race's pace counts, permille; nothing for a race the core has not. */
function paceLoadPermille(race: string): number | undefined {
  const [creator, name] = race.split('/');
  if (creator !== 'core' || !name || !/^[a-z0-9-]+$/.test(name)) return undefined;
  try {
    const found = readJson(`content/core/races/${name}.json`) as Race;
    return found.race.body?.effects?.find((e) => e.effect === 'pace_load_permille')?.value ?? 1000;
  } catch {
    return undefined;
  }
}

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** The `load` line: the meta names an object held in both hands, the weight and the might, and together they are over the limit, where the kernel walks at the heavy pace, and under the most the kernel lets that might lift. A frame bag's bonus on the limit is not counted. */
export function checkCarryLoad(load: unknown): Check {
  const { load: rule, per_point, liftables } = params();
  const bar = 'load { carries, weight, might }: an object for both hands, a weight of at least its own, over the limit of that might (load.base + per_point.might x might) and at most load.max_permille of it';
  const line = (pass: boolean, value: unknown): Check => ({ id: 'load', pass, value, bar, source: `${PARAMS}, read as loadBand and loadMax in kernel/src/load.ts` });
  if (typeof load !== 'object' || load === null || Array.isArray(load)) return line(false, 'missing: the meta does not say what was carried');
  const { carries, weight, might, race = 'core/human' } = load as Partial<Record<keyof CarryLoad, unknown>>;
  if (!whole(weight) || !whole(might)) return line(false, { problem: 'weight and might are whole numbers', carries, weight, might });
  const object = typeof carries === 'string' && Object.hasOwn(liftables, carries) ? liftables[carries] : undefined;
  if (object?.class !== 'arms') return line(false, { problem: 'carries names no object held in both hands', carries });
  if (weight < object.weight.value) return line(false, { problem: `${String(carries)} alone weighs ${object.weight.value}`, weight });
  const share = typeof race === 'string' ? paceLoadPermille(race) : undefined;
  if (share === undefined) return line(false, { problem: 'no such race', race });
  const limit = rule.base.value + per_point.might.value * might;
  const most = Math.floor((limit * rule.max_permille.value) / 1000);
  if (weight > most) return line(false, { problem: `might ${might} lifts at most ${most}`, weight, limit });
  const counted = Math.floor((weight * share) / 1000);
  return line(counted > limit, { carries, weight, might, race, counted, limit, over: counted > limit });
}
