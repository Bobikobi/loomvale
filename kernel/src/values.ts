/**
 * The value table (rules R6, R7). Every source of an item is an activity
 * record: an effort weight w, active time t, a rarity bonus b,
 * inputs and outputs with cost shares. An item's value V is the cheapest way
 * to make it, in value-ms (weighted milliseconds of active play):
 *
 *     yield * V(out) <= share * (w*t + b + sum(qty * V(in)))
 *
 * V is computed from the data and never declared, rounded down so the
 * inequality holds in integers, and then checked again independently.
 * Waiting (respawn) is never paid: it does not appear in the cost.
 */
import { resourceGrowthMs } from './resource-growth';
import type { Bundle, Params } from './bundle';
import { dressMs } from './hunt';
import { idiv, mulDiv, mulDivUp } from './num';
import { refillMs } from './refill';

/** The effort tiers in order, lightest first; their weights live in the params file. */
export const EFFORT_TIERS = ['easy', 'medium', 'craft', 'hard'] as const;
export type EffortTier = (typeof EFFORT_TIERS)[number];

/** The step each verb starts on: gathering easy, digging and hunting medium, crafting craft. */
const VERB_EFFORT: Record<Activity['verb'], number> = { gather: 0, dig: 1, craft: 2, hunt: 1 };

/**
 * Rule R6 with kernel review 8.1: an activity's effort tier is derived from
 * the data, never declared. The verb gives the first step, and every item
 * tier above 1 among what the activity gives moves it one step up, to hard
 * at most. A tier-1 activity keeps the weight its verb always had.
 */
export function effortTier(verb: Activity['verb'], tier: number): EffortTier {
  const step = Math.min(EFFORT_TIERS.length - 1, VERB_EFFORT[verb] + Math.max(0, tier - 1));
  return EFFORT_TIERS[step]!;
}

export interface Activity {
  id: string;
  verb: 'gather' | 'dig' | 'craft' | 'hunt';
  /** derived effort tier; w is its weight */
  effort: EffortTier;
  /** effort weight, permille */
  w: number;
  /** active time, ms */
  t: number;
  /** rarity bonus, value-ms */
  b: number;
  inputs: { item: string; qty: number }[];
  /** expected units per execution = num / den (a dig find is chance/100) */
  outputs: { item: string; num: number; den: number; share: number }[];
  /** nodes and respawn of a source with a finite capacity; only such a source carries a rarity bonus */
  capacity?: { count: number; respawn_ms: number };
}

export interface ValueIssue {
  source: string;
  message: string;
}

export interface ValueTable {
  values: Record<string, number>;
  /** the activity that sets each item's value */
  cheapest: Record<string, string>;
  /** the items whose cheapest source is a recipe, sorted: made goods (CR-18) */
  made: string[];
  issues: ValueIssue[];
}

type ContentForValues = Pick<Bundle, 'items' | 'resources' | 'treasures' | 'recipes' | 'params'> & Partial<Pick<Bundle, 'reactions' | 'map'>>;

/** Rarity bonus: only on capacity-limited sources, never above beta of the base cost. */
function rarityBonus(params: Params, rarity: keyof Params['rarity_bonus_ms'], w: number, t: number, limited: boolean): number {
  if (!limited) return 0;
  const cap = mulDiv(params.rarity_budget_permille, w * t, 1_000_000);
  return Math.min(params.rarity_bonus_ms[rarity], cap);
}

export function activitiesOf(content: ContentForValues): Activity[] {
  const { params, items } = content;
  const rarityOf = (id: string) => items[id]?.rarity ?? 'common';
  const tierOf = (ids: string[]) => Math.max(1, ...ids.map((id) => items[id]?.tier ?? 1));
  const out: Activity[] = [];
  for (const id of Object.keys(content.resources).sort()) {
    const r = content.resources[id]!;
    const effort = effortTier('gather', tierOf([r.output]));
    const w = params.effort_permille[effort];
    const refill = resourceGrowthMs(params, r);
    const capacity = refill > 0 ? { count: r.count, respawn_ms: refill } : undefined;
    out.push({
      id,
      verb: 'gather',
      effort,
      w,
      t: r.active_ms,
      b: rarityBonus(params, rarityOf(r.output), w, r.active_ms, capacity !== undefined),
      inputs: [],
      // a side find is rolled once a unit and takes its share of the node's cost; it earns no rarity bonus
      outputs: [
        { item: r.output, num: r.yield, den: 1, share: 100 - (r.find?.share_pct ?? 0) },
        ...(r.find ? [{ item: r.find.item, num: r.yield * r.find.chance_bp, den: 10_000, share: r.find.share_pct }] : []),
      ],
      ...(capacity ? { capacity } : {}),
    });
  }
  for (const id of Object.keys(content.treasures).sort()) {
    const d = content.treasures[id]!;
    // a pocket's own spot gives once, to one character: a gift of the start, no source of value
    if (d.pocket !== undefined) continue;
    const effort = effortTier('dig', tierOf(d.finds.map((f) => f.item)));
    const w = params.effort_permille[effort];
    const capacity = d.respawn_ms > 0 ? { count: d.count, respawn_ms: d.respawn_ms } : undefined;
    const rarest = d.finds
      .map((f) => rarityOf(f.item))
      .sort((a, b) => rarityRank(b) - rarityRank(a))[0] ?? 'common';
    out.push({
      id,
      verb: 'dig',
      effort,
      w,
      t: d.active_ms,
      b: rarityBonus(params, rarest, w, d.active_ms, capacity !== undefined),
      inputs: [],
      outputs: d.finds.map((f) => ({ item: f.item, num: f.chance_pct, den: 100, share: f.share_pct })),
      ...(capacity ? { capacity } : {}),
    });
  }
  for (const id of Object.keys(content.recipes).sort()) {
    const c = content.recipes[id]!;
    const effort = effortTier('craft', tierOf(c.outputs.map((o) => o.item)));
    out.push({
      id,
      verb: 'craft',
      effort,
      w: params.effort_permille[effort],
      t: c.active_ms,
      b: 0,
      inputs: c.inputs.map((s) => ({ item: s.item, qty: s.qty })),
      outputs: c.outputs.map((o) => ({ item: o.item, num: o.qty, den: 1, share: o.share_pct })),
    });
  }
  // a node a reaction makes appear is a source of its own, priced as any node (docs/design/REACTIONS.md).
  // It comes last, so an older source that costs the same still sets the value.
  for (const id of Object.keys(content.reactions ?? {}).sort()) {
    const re = content.reactions![id]!;
    if (!('appear' in re.then)) continue;
    const n = re.then.appear;
    const effort = effortTier('gather', tierOf([n.output]));
    const w = params.effort_permille[effort];
    // one appears beside each node it hangs on, so it has as many places as those nodes have
    const on = 'resource' in re.on ? re.on.resource : undefined;
    const parents = Object.keys(content.resources)
      .filter((rid) => on === '*' || rid === on)
      .reduce((sum, rid) => sum + content.resources[rid]!.count + (content.resources[rid]!.place.scatter?.length ?? 0), 0);
    const capacity = n.respawn_ms > 0 && parents > 0 ? { count: parents, respawn_ms: n.respawn_ms } : undefined;
    out.push({
      id,
      verb: 'gather',
      effort,
      w,
      t: n.active_ms,
      b: rarityBonus(params, rarityOf(n.output), w, n.active_ms, capacity !== undefined),
      inputs: [],
      outputs: [{ item: n.output, num: n.yield, den: 1, share: 100 }],
      ...(capacity ? { capacity } : {}),
    });
  }
  // a hunted kind is a source of its own, the fifth (docs/design/HUNTING.md section 9): the hunt's time and the dressing,
  // its drops as outputs, its spots as capacity refilled by the game day. It comes last, like the appearing node.
  const kinds = content.map?.creatures?.kinds ?? {};
  const spots = content.map?.creatures?.spots ?? [];
  for (const id of Object.keys(kinds).sort()) {
    const h = kinds[id]!.hunt;
    if (!h) continue;
    const effort = effortTier('hunt', tierOf(h.drops.map((d) => d.item)));
    const w = params.effort_permille[effort];
    const t = h.take_s * 1000 + dressMs(params, h.size);
    const count = spots.filter((s) => s.kind === id).length;
    const capacity = count > 0 ? { count, respawn_ms: refillMs(params, h.spawn) } : undefined;
    const rarest = h.drops
      .map((d) => rarityOf(d.item))
      .sort((a, b) => rarityRank(b) - rarityRank(a))[0] ?? 'common';
    out.push({
      id,
      verb: 'hunt',
      effort,
      w,
      t,
      b: rarityBonus(params, rarest, w, t, capacity !== undefined),
      inputs: [],
      outputs: h.drops.map((d) => ({ item: d.item, num: d.qty, den: 1, share: d.share_pct })),
      ...(capacity ? { capacity } : {}),
    });
  }
  return out;
}

export interface RarityBudget {
  /** what the rarity bonuses add to the world's active time, in parts per million, rounded up */
  used_ppm: number;
  /** beta, the ceiling (`rarity_budget_permille`), in parts per million */
  limit_ppm: number;
  /** every activity that carries a bonus and its part, largest first */
  parts: { id: string; ppm: number }[];
}

/**
 * Kernel review 8.2, on the merged world: the sum over bonus-carrying
 * activities of (nodes / respawn) * b stays at or under beta. Only a source
 * with a finite capacity carries a bonus (`rarityBonus`), so a bonus with no
 * capacity cannot occur. More nodes from a later extension raise the sum,
 * which is why it is measured on the merge.
 */
export function rarityBudget(content: ContentForValues): RarityBudget {
  const parts = activitiesOf(content)
    .filter((a) => a.b > 0 && a.capacity)
    .map((a) => ({ id: a.id, ppm: mulDivUp(a.capacity!.count * a.b, 1_000_000, a.capacity!.respawn_ms) }))
    .sort((x, y) => y.ppm - x.ppm || (x.id < y.id ? -1 : 1));
  return {
    used_ppm: parts.reduce((n, p) => n + p.ppm, 0),
    limit_ppm: content.params.rarity_budget_permille * 1000,
    parts,
  };
}

const RANKS = { common: 0, uncommon: 1, rare: 2, legendary: 3 } as const;
export function rarityRank(r: keyof typeof RANKS): number {
  return RANKS[r];
}

/** cost of one execution, times 1000 so w*t stays an integer */
function cost1000(a: Activity, values: Record<string, number>): number | undefined {
  let sum = a.w * a.t + 1000 * a.b;
  for (const input of a.inputs) {
    const v = values[input.item];
    if (v === undefined) return undefined;
    sum += 1000 * input.qty * v;
  }
  return sum;
}

/** floor(share * cost1000 * den / (100 * 1000 * num)) */
function valueOf(out: Activity['outputs'][number], c1000: number): number {
  return idiv(mulDiv(out.share * out.den, c1000, 1), 100_000 * out.num);
}

export function computeValues(content: ContentForValues): ValueTable {
  const activities = activitiesOf(content);
  const values: Record<string, number> = {};
  const cheapest: Record<string, string> = {};
  const verbOf: Record<string, Activity['verb']> = {};
  const issues: ValueIssue[] = [];

  // Cheapest-source relaxation. Costs are positive, so values only fall and
  // settle within one round per item; still falling after that means a loop
  // that makes an item out of less of itself.
  const rounds = Object.keys(content.items).length + 2;
  let changed = true;
  for (let round = 0; round < rounds && changed; round++) {
    changed = false;
    for (const a of activities) {
      const c = cost1000(a, values);
      if (c === undefined) continue;
      for (const out of a.outputs) {
        const v = valueOf(out, c);
        const current = values[out.item];
        if (current === undefined || v < current) {
          values[out.item] = v;
          cheapest[out.item] = a.id;
          verbOf[out.item] = a.verb;
          changed = true;
        }
      }
    }
    // a finer grade of a good is the same good off a better animal (HUNTING section 5): it comes out of the same hunt,
    // so it is worth the plain one and counts as made when the plain one is. It lands inside the rounds, so a recipe
    // that asks for the grade (min_grade) is costed like any other; a grade with a cheaper source of its own keeps that.
    for (const it of Object.values(content.items)) {
      if (!it.grade) continue;
      const v = values[it.grade.of];
      const current = values[it.id];
      if (v === undefined || (current !== undefined && v >= current)) continue;
      values[it.id] = v;
      cheapest[it.id] = cheapest[it.grade.of]!;
      verbOf[it.id] = verbOf[it.grade.of]!;
      changed = true;
    }
  }
  if (changed) {
    issues.push({ source: 'values', message: 'a recipe loop makes an item out of less of itself' });
  }

  for (const a of activities) {
    const c = cost1000(a, values);
    if (c === undefined) {
      const missing = a.inputs.filter((i) => values[i.item] === undefined).map((i) => i.item);
      issues.push({ source: a.id, message: `inputs with no way to get them: ${missing.join(', ')}` });
      continue;
    }
    const shares = a.outputs.reduce((s, o) => s + o.share, 0);
    if (shares !== 100) issues.push({ source: a.id, message: `output shares sum to ${shares}, they must sum to 100` });
    for (const out of a.outputs) {
      const v = values[out.item] ?? 0;
      // R7, in integers: 100000 * num * V <= share * den * cost1000
      if (100_000 * out.num * v > out.share * out.den * c) {
        issues.push({ source: a.id, message: `${out.item} is worth more than the effort that makes it` });
      }
      if (v < 1) issues.push({ source: a.id, message: `${out.item} carries too little of the cost to have a value` });
    }
  }
  const made = Object.keys(verbOf).filter((id) => verbOf[id] === 'craft').sort();
  return { values, cheapest, made, issues };
}

/**
 * What a shop pays for one unit (rule R8): rounded down. A made good, one
 * whose value comes from a recipe, pays `k_craft_permille` of r * V and
 * anything else `k_permille` (DECISIONS.md, 2026-10-09: the crafting economy).
 */
export function payFor(params: Params, value: number, made = false): number {
  return mulDiv((made ? params.k_craft_permille : params.k_permille) * params.r_mg_per_value_ms, value, 1000);
}

/** The lowest a shop may charge for one unit of a valued item: rounded up. */
export function minChargeFor(params: Params, value: number): number {
  return params.r_mg_per_value_ms * value;
}
