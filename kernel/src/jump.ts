/**
 * The jump and the fall (DECISIONS.md, 2026-11-22). A jump goes up one level (`jump.up_levels`) anywhere a step
 * between levels is otherwise refused (G68), down from any height, and across a gap of water one tile wide. It
 * costs a little breath and is hers from the first second after waking. A fall hurts by the levels it
 * drops: one costs nothing, two a share of the health cap, three a larger share, and `jump.death_levels` or more
 * is death (G33). Pure and integer-only, like the rest of the kernel.
 *
 * Outside a fight the player had no breath at all (the fight keeps its own, `fight.ts`), so the jump keeps the
 * smallest one: `player.breath`, absent until the first jump, refilled lazily from the tick against the same cap a
 * fight uses, so an old save and an old log read as before.
 */
import type { Bundle } from './bundle';
import { idiv, mulDiv } from './num';
import { attrAt, hpCap, type PublicState } from './state';
import { DIAGONAL_PAIR_MILLI, STEP_MILLI, type Tile, stepRuleFor } from './step';
import { levelAt, tagAt } from './world';

/** The four directions of a jump from standing. A jump from a walk or a run goes the way she moves (`flightRule`). */
export const JUMP_DIRS: readonly Tile[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** The ground tag of a gap a jump crosses: water, a stream or a ditch one tile wide. Never a wall, a tree, rubble or a gate. */
export const GAP_TAG = 'water';

/** A tile of ground a jump may cross: water by its ground tag, whatever stands on it. */
export function isGap(bundle: Bundle, x: number, y: number): boolean {
  const m = bundle.map;
  if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
  return tagAt(m, x, y) === GAP_TAG;
}

export type Hop = { ok: true; drop: number; across: boolean } | { ok: false; why: string };

/**
 * The one rule of where a jump may land, read by `step`, by G71's walk (tools/src/mapplan.ts) and by the client's
 * jump key, so reach, the first-night measure and play cannot disagree. It judges the line and the heights only;
 * whether the landing can be stood on is `makeWalkable`'s, breath and time are the kernel's.
 *
 * `to` is one tile away in a straight line, or two with a gap between. The climb is at most `up` levels, the drop
 * is not limited; `drop` is the levels fallen (0 or less: level or climbing).
 */
export function jumpRule(bundle: Bundle): (from: Tile, to: Tile) => Hop {
  const m = bundle.map;
  const up = bundle.params.jump.up_levels;
  return (from, to) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const len = Math.abs(dx) + Math.abs(dy);
    if (len < 1 || len > 2 || (dx !== 0 && dy !== 0)) return { ok: false, why: 'You can only jump straight ahead, one tile or across a gap.' };
    if (to[0] < 0 || to[1] < 0 || to[0] >= m.width || to[1] >= m.height) return { ok: false, why: 'There is nothing to land on.' };
    const across = len === 2;
    if (across && !isGap(bundle, from[0] + Math.sign(dx), from[1] + Math.sign(dy))) return { ok: false, why: 'There is nothing to jump over.' };
    const drop = levelAt(m, from[0], from[1]) - levelAt(m, to[0], to[1]);
    if (-drop > up) return { ok: false, why: 'That is too high to jump up.' };
    return { ok: true, drop, across };
  };
}

/** The furthest a jump from a run lands on either axis, in tiles: what her fastest pace covers in the air (`jump.air_ms`). */
const FLIGHT_TILES = 2;

/**
 * Where a jump from a walk or a run may land. Her body leaves from where it is and lands where the arc ends, so the landing can be her own tile, a tile
 * on a diagonal or one two tiles on. It is a jump of `jumpRule` or steps she could have walked over open ground with at most one such jump among them,
 * each toward the landing: so no tile is reached that a jump of one tile and a walk do not reach (G71 stays as measured), and a wall, a tree or two
 * tiles of water stop a flight as they stop her feet. The whole climb is at most one jump's; `drop` is from the tile she left to the one she lands on.
 * `open` is the ground under a foot between the two; whether the landing can be stood on is the caller's, as in `jumpRule`.
 */
export function flightRule(bundle: Bundle, open: (x: number, y: number) => boolean): (from: Tile, to: Tile) => Hop {
  const m = bundle.map;
  const rule = jumpRule(bundle);
  const walks = stepRuleFor(bundle);
  return (from, to) => {
    const one = rule(from, to);
    if (one.ok) return one;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) > FLIGHT_TILES) return { ok: false, why: 'That is further than a jump goes.' };
    if (to[0] < 0 || to[1] < 0 || to[0] >= m.width || to[1] >= m.height) return one;
    const drop = levelAt(m, from[0], from[1]) - levelAt(m, to[0], to[1]);
    if (-drop > bundle.params.jump.up_levels) return { ok: false, why: 'That is too high to jump up.' };
    const lands = (x: number, y: number): boolean => (x === to[0] && y === to[1]) || open(x, y);
    // whether the landing is reached from here, the one jump still in hand or spent; `across` says it went over water
    const goes = (x: number, y: number, spent: boolean, across: boolean): { across: boolean } | undefined => {
      if (x === to[0] && y === to[1]) return { across };
      for (const [sx, sy] of [[Math.sign(to[0] - x), 0], [0, Math.sign(to[1] - y)]] as const) {
        if (sx === 0 && sy === 0) continue;
        const far = Math.abs(sx !== 0 ? to[0] - x : to[1] - y);
        for (const len of far > 1 && !spent ? [1, 2] : [1]) {
          const nx = x + sx * len;
          const ny = y + sy * len;
          if (!lands(nx, ny)) continue;
          const step = len === 1 && walks(x, y, nx, ny);
          const hop = step || spent ? undefined : rule([x, y], [nx, ny]);
          if (!step && !hop?.ok) continue;
          const end = goes(nx, ny, spent || !step, across || (hop?.ok === true && hop.across));
          if (end) return end;
        }
      }
      return undefined;
    };
    const way = goes(from[0], from[1], false, false);
    if (way) return { ok: true, drop, across: way.across };
    return dx === 0 || dy === 0 ? one : { ok: false, why: 'There is no way to jump there.' };
  };
}

/** The gait a landing is heard at: two tiles over open ground is her run kept through the air. One tile, or a hop across water, is as loud as a walk. */
export function jumpGait(from: Tile, to: Tile, across: boolean): 'walk' | 'run' {
  return !across && Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) >= FLIGHT_TILES ? 'run' : 'walk';
}

/**
 * What a jump's way costs, in thousandths of a step: the octile length from tile to tile, whatever lies under it (a stream and a ledge have no walk to
 * charge). Nothing further than a jump goes is charged: the kernel refuses it.
 */
export function jumpCharge(from: Tile, to: Tile): number | undefined {
  const dx = Math.abs(to[0] - from[0]);
  const dy = Math.abs(to[1] - from[1]);
  if (Math.max(dx, dy) > FLIGHT_TILES) return undefined;
  const pairs = Math.min(dx, dy);
  return pairs * DIAGONAL_PAIR_MILLI + (Math.max(dx, dy) - pairs) * STEP_MILLI;
}

/** The rule's tiles from `from`: every landing a jump from standing could reach from there by line and height, walkable or not. */
export function jumpTargets(bundle: Bundle, from: Tile): { to: Tile; drop: number; across: boolean }[] {
  const rule = jumpRule(bundle);
  const out: { to: Tile; drop: number; across: boolean }[] = [];
  for (const [dx, dy] of JUMP_DIRS) {
    for (const len of [1, 2]) {
      const to: Tile = [from[0] + dx * len, from[1] + dy * len];
      const hop = rule(from, to);
      if (hop.ok) out.push({ to, drop: hop.drop, across: hop.across });
    }
  }
  return out;
}

/** The most breath a player holds: the fight's cap (`combat.breath_base` and `breath_per_stamina` for each point of stamina). */
export function breathCap(bundle: Bundle, state: PublicState): number {
  const c = bundle.params.combat;
  return c.breath_base + c.breath_per_stamina * attrAt(bundle, state, 'stamina');
}

/** The breath left at `tick`: what the last jump left plus what a second won back since, up to the cap. A player who has not jumped holds the cap. */
export function breathLeft(bundle: Bundle, state: PublicState, tick: number): number {
  const cap = breathCap(bundle, state);
  const b = state.player.breath;
  if (b === undefined) return cap;
  const won = idiv(Math.max(0, tick - b.at) * bundle.params.jump.breath_refill_per_s, 1000);
  return Math.min(cap, b.left + won);
}

/** The health a fall of `levels` takes, in milli-points: nothing for one level or none, then the share of the cap each height names, and all the health at `death_levels` or more. */
export function fallHarm(bundle: Bundle, state: PublicState, levels: number): number {
  const j = bundle.params.jump;
  if (levels >= j.death_levels) return state.player.hp;
  if (levels <= 1) return 0;
  return mulDiv(hpCap(bundle, state), levels === 2 ? j.fall_two_bp : j.fall_three_bp, 10_000);
}
