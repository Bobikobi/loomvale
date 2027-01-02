import type { Params, ResourceDef } from './bundle';
import { mulDiv } from './num';
import type { NodeState } from './state';

type Growing = Pick<ResourceDef, 'growth_days' | 'respawn_ms'>;
type Yield = Pick<ResourceDef, 'growth_days' | 'young_adult' | 'yield'>;

export const TOO_YOUNG = 'This tree is too young to fell.';

export function resourceGrowthMs(params: Pick<Params, 'day_length_ms'>, resource: Growing): number {
  return resource.growth_days === undefined ? resource.respawn_ms : resource.growth_days * params.day_length_ms;
}

/** Elapsed growth ticks and the full span, in integers. Old cooldowns have no age between stump and full. */
export function regrowthTime(node: NodeState | undefined, tick: number): readonly [elapsed: number, span: number] {
  if (!node || tick >= node.readyAt) return [1, 1];
  const from = node.regrowFrom;
  if (from === undefined || tick <= from) return [0, 1];
  return [tick - from, node.readyAt - from];
}

/** The share grown in thousandths, when the row records a multi-day cut. */
export function regrowthShare(node: NodeState | undefined, tick: number): number {
  const [elapsed, span] = regrowthTime(node, tick);
  return mulDiv(elapsed, 1000, span);
}

/** How much the whole cut can give, or zero if the tree cannot yet be felled. */
export function nodeYield(resource: Yield, node: NodeState | undefined, tick: number): number {
  if (node?.harvestYield !== undefined && resource.growth_days !== undefined) return node.harvestYield;
  if (!node || tick >= node.readyAt) return resource.yield;
  const adult = resource.growth_days === undefined ? undefined : resource.young_adult;
  if (!adult || node.regrowFrom === undefined) return 0;
  const share = regrowthShare(node, tick);
  if (share < adult.from_permille) return 0;
  const band = mulDiv(share - adult.from_permille, adult.yields.length, 1000 - adult.from_permille);
  return adult.yields[band]!;
}
