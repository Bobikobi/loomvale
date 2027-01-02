/**
 * The map's animals stepped (HUNTING 1, BESTIARY 1, CREATURE_BEHAVIOUR 6): one animal at each spot of `map.creatures`,
 * thinking with the wild brain once every `wild.think_ms`, staggered by its id over the pulses of `wild.tick_ms`, while
 * it is one of the `wild.awake_max` nearest to the player within `wild.wake_tiles`. The rest are only their anchor:
 * nothing runs while nobody looks (REACTIONS 2), and an animal that thinks again after more than
 * `wild.catchup_max_steps` think steps settles in one step (`settle`) instead of replaying them.
 *
 * Where it runs (DECISIONS 2026-11-27, "The valley's animals are stepped by the kernel"): a pure step over a world value
 * the caller holds, the shape of the fight's tick (`fightTick`). Today the game holds it; the server takes it over with
 * the same function. The world is not part of the save: a world built afresh puts every animal at its anchor, which is
 * what a long absence gives anyway (`settle`). Integers only (rule R2); every draw is the public behaviour draw, keyed by
 * the valley day and the animal's own counter (rule R4), so the same animal walks another way the next day.
 */
import type { Bundle } from '../bundle';
import { type Gait, noiseRadius } from '../load';
import { idiv, mulDiv } from '../num';
import { type Seed, draw } from '../rng';
import { type PublicState, hourOf, valleyDay } from '../state';
import { walkableFor } from '../step';
import { tagAt } from '../world';
import { settle, think, thinkThunder } from './brain';
import { anchorId } from './den';
import { seatOf } from './seat';
import { d2 } from './senses';
import { type Creature, type Flight, type GroupClass, type Tier, type Tile, type WildEvent, type WildKind, type WildView, THINK_MS, WILD } from './types';

/** One animal of the map: its spot, its kind and the brain's record of it. */
export interface WildAnimal {
  /** the index of its spot in `map.creatures.spots`: the id a take names (`stonePrey`) */
  spot: number;
  kind: string;
  c: Creature;
  /** game ms of its last think step; -1 before its first, and after a time it was not stepped is forgotten */
  last: number;
  /** stepped now: inside the wake ring, among the nearest `awake_max`, and not taken */
  stepped: boolean;
  /** where it stood when its last think began, and the tiles it entered in that think in order: what a view walks along */
  from: [number, number];
  path: [number, number][];
}

/** The map's animals and the stepping clock. Every field a JSON value. */
export interface WildWorld {
  /** the last pulse stepped (`wild.tick_ms` each); -1 before the first */
  pulse: number;
  animals: WildAnimal[];
  /** the ALERT tells made at the last think steps, heard by the others until `until` */
  noises: { at: [number, number]; r: number; until: number; by: number; work?: boolean }[];
  /** One roll for the whole valley, heard in the round after this pulse. */
  thunder?: NonNullable<WildView['thunder']> & { after: number };
  /**
   * Tiles (y * width + x) the walking animals never enter, though the kernel's map is open there: what the caller's land holds finer than the map (the painted valley's walls and stone
   * faces, game/src/painted-wild.ts). Absent for a map that holds nothing more. The player's map is not read from it.
   */
  shut?: number[];
  /**
   * Water tiles of the map (y * width + x) a swimmer never enters: where the caller's land draws too little water for a body (the painted valley's banks run through the river's tiles,
   * game/src/painted-wild.ts). It has no exception, the anchor included: a swimmer that lives on one stays put. Absent for a map whose water tiles are all water.
   */
  dry?: number[];
  /**
   * Tiles (y * width + x) the caller's land draws a tree over (the painted valley's oaks and pines, game/src/painted-wild.ts). The map's grove is whole fields with a tree here and there, and a
   * tree stands in the open meadow too, so where it is given an animal shelters from the rain on these tiles alone, whatever the map calls them. Absent for a map whose every grove tile is a tree.
   */
  crowns?: number[];
  /** When supplied, only these crowns can hold a bird. */
  birdCrowns?: number[];
  /** Tiles (y * width + x) with a roof the caller's land draws, for a bird to sit on. Absent for a land that names none: no bird goes up to one. */
  roofs?: number[];
  /** whether the rain is one to shelter from (`SHELTER_RAIN`), and the game ms since when it is so; absent until it first is */
  rain?: { on: boolean; since: number };
}

/** What the step reads of the player beside its state: how it moves now. */
export interface WildSense {
  /** the way the player faces, a unit step */
  face: Tile;
  gait: Gait | 'still';
  asleep: boolean;
  /** how hard it rains here now, in thousandths of the scale of the air the caller draws; absent or 0, it does not */
  rain?: number;
}

/** The public key of the behaviour draw: not the world's secret seed (rule R4), the same for every client. */
const WILD_KEY: Seed = [0x77696c64, 0x76616c6c, 0x65790000, 0x00000001];

const TIERS: readonly Tier[] = ['flee', 'defend', 'hunt'];
const kinds = new WeakMap<Bundle, Map<string, WildKind | undefined>>();

/** What the brain reads of a map kind (`map.creatures.kinds`): its senses, beats, flight and group; none for a kind with no `behaviour`. */
export function wildKindOf(bundle: Bundle, id: string): WildKind | undefined {
  let cache = kinds.get(bundle);
  if (!cache) kinds.set(bundle, (cache = new Map()));
  if (cache.has(id)) return cache.get(id);
  const k = bundle.map.creatures?.kinds[id];
  const b = k?.behaviour;
  const kind: WildKind | undefined = k && b ? {
    id,
    tier: TIERS[Math.min(k.hunt?.danger ?? 0, 2)]!,
    sight: b.sight,
    ear: (b.ear === 2 || b.ear === -2 ? b.ear : 0),
    weights: { idle: b.weights.idle, graze: b.weights.graze, wander: b.weights.wander },
    roam: b.roam,
    flight: b.flight as Flight,
    group: b.group.class as GroupClass,
    bands: [b.group.bands[0]!, b.group.bands[1]!, b.group.bands[2]!, b.group.bands[3]!],
    alarm: b.alarm,
    looksBack: b.looks_back === true,
    ...(k.hours ? { hours: [k.hours[0]!, k.hours[1]!] as const } : {}),
    ...(b.drinks && b.drink ? { drink: b.drink } : {}),
    small: (k.hunt?.size ?? 'small') === 'small',
    ...(b.weather === 'cover' ? { shelters: 'under' as const } : b.weather === 'roosts' && b.flight === 'fly' ? { shelters: 'up' as const } : {}),
  } : undefined;
  cache.set(id, kind);
  return kind;
}

/** The farthest a stepped animal of the kind stands from its anchor: its roam, then a flight to past its sight. A take is held to it. */
export function wildReach(kind: WildKind): number {
  return kind.roam + kind.sight + WILD.fleeExtra;
}

/** The world as it is before anything was stepped: an animal at each spot whose kind has a `behaviour`, standing at its anchor. */
export function wildWorld(bundle: Bundle, shut?: readonly number[], dry?: readonly number[], crowns?: readonly number[], roofs?: readonly number[], birdCrowns?: readonly number[]): WildWorld {
  const animals: WildAnimal[] = [];
  for (const [spot, s] of (bundle.map.creatures?.spots ?? []).entries()) {
    if (!wildKindOf(bundle, s.kind)) continue;
    const at: [number, number] = [s.x, s.y];
    animals.push({
      spot, kind: s.kind, last: -1, stepped: false, from: [s.x, s.y], path: [],
      c: { id: spot + 1, anchor: anchorId(s.kind, s.x, s.y), at, face: [0, 1], state: 'IDLE', since: 0, count: 0, left: 2, credit: 0, grade: 1, draws: 0 },
    });
  }
  return { pulse: -1, animals, noises: [], ...(shut?.length ? { shut: [...shut] } : {}), ...(dry?.length ? { dry: [...dry] } : {}), ...(crowns ? { crowns: [...crowns] } : {}), ...(roofs?.length ? { roofs: [...roofs] } : {}), ...(birdCrowns ? { birdCrowns: [...birdCrowns] } : {}) };
}

export function wildTreeSeats(bundle: Bundle, world: WildWorld, crowns: number[], birdCrowns?: number[]): void {
  world.crowns = crowns;
  world.birdCrowns = birdCrowns;
  for (const a of world.animals) {
    const c = a.c;
    if (!c.cover || c.roof) continue;
    const seats = wildKindOf(bundle, a.kind)?.shelters === 'up' ? birdCrowns ?? crowns : crowns;
    if (seats.includes(c.cover[1] * bundle.map.width + c.cover[0])) continue;
    delete c.cover;
    delete c.way;
    c.under = false;
  }
}

/** Whether an animal is on the map to be seen: stepped, not gone to ground, not at its night's rest (day kinds leave the map at night). */
export function wildShown(a: WildAnimal): boolean {
  return a.stepped && !a.c.under && a.c.state !== 'SLEEP';
}

/** Taken by the player and not yet back (`preyReturns`): off the map until then. */
function taken(bundle: Bundle, state: PublicState, a: WildAnimal, ms: number): boolean {
  const s = bundle.map.creatures!.spots[a.spot]!;
  return (state.player.preyReturns?.[anchorId(s.kind, s.x, s.y)] ?? 0) > ms;
}

/**
 * The footprints of the valley's broken ways: a slot a passable restore names (the old bridge) and the player has not restored, with, for a slot as wide as it is tall or wider (the bridge spans the river west to east), the bank tile at each end of it where the drawn abutments stand. A slot taller than wide (the arch's way) is its own tiles only: nothing is known of stone beside it.
 * A ruin of stone stands there, which a walking animal does not climb (the roe stood on the bridge's west stones, tile 7 of rows 6 and 7, 16.12). Once the restore is done the slot is a way and
 * is read as the map reads it. Only the animals' map; the player's is not touched.
 */
function brokenFootprints(bundle: Bundle, state: PublicState): { x: number; y: number; w: number; h: number }[] {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const r of Object.values(bundle.restores)) {
    if (!r.passable || state.player.restored.includes(r.id)) continue;
    const slot = bundle.map.slots.find((s) => s.id === r.place.slot);
    if (slot) out.push(slot.w >= slot.h ? { x: slot.x - 1, y: slot.y, w: slot.w + 2, h: slot.h } : { x: slot.x, y: slot.y, w: slot.w, h: slot.h });
  }
  return out;
}

/** The tiles an animal of a flight may stand on: the water for a swimmer (less the tiles the land draws dry), any tile for a bird in flight (`standing` asks where it may come down), else the ground it walks. */
function openFor(bundle: Bundle, state: PublicState, kind: WildKind, c: Creature, anchor: Tile, shut: ReadonlySet<number> | undefined, dry: ReadonlySet<number> | undefined, broken: readonly { x: number; y: number; w: number; h: number }[], standing = c.state !== 'FLEE' && c.state !== 'ROOST'): (x: number, y: number) => boolean {
  const map = bundle.map;
  const walk = walkableFor(bundle);
  const k = map.creatures!.kinds[kind.id]!;
  const avoidsTown = k.behaviour?.town === 'avoids';
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height;
  if (kind.flight === 'swim') return (x, y) => inside(x, y) && tagAt(map, x, y) === 'water' && !dry?.has(y * map.width + x);
  if (kind.flight === 'fly' && !standing) return inside;
  const perch = kind.flight === 'fly' && k.perch === 'tree';
  return (x, y) => {
    if (x === anchor[0] && y === anchor[1]) return true;
    if (!inside(x, y)) return false;
    const tag = tagAt(map, x, y);
    if (avoidsTown && tag === 'town') return false;
    if (perch && tag === 'grove') return true;
    if (shut?.has(y * map.width + x) || broken.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)) return false;
    return walk(x, y, state.player);
  };
}

/**
 * How hard it must rain, in thousandths, before the animals mind it: where a light rain ends (game/src/air.ts). They feed on through a drizzle, and once it was this hard they stay
 * at their trees until the last drop, so a rain that swells and slackens moves them once.
 */
export const SHELTER_RAIN = 400;

/** Within how long of the rain being that hard, and of its last drop, every animal has set off: each in its own time inside it. */
export const RAIN_SPREAD_MS = 30_000;

/** Whether an animal minds the rain now: it goes to its tree its own time after the rain is hard enough, and once there leaves it its own time after the rain ends. */
function mindsRain({ rain }: WildWorld, c: Creature, now: number): boolean {
  if (!rain) return false;
  if (rain.on && c.cover && !c.roof) return true;
  const own = mulDiv(draw(WILD_KEY, `rain:${c.id}`, rain.on ? 0 : 1), RAIN_SPREAD_MS, 4_294_967_296);
  return rain.on ? now - rain.since >= own : !!c.cover && !c.roof && now - rain.since < own;
}

/** The tree tiles free for an animal: every tree the land draws, the map's grove for a land that names none, less those another that shelters the same way has. */
function treesFor(bundle: Bundle, world: WildWorld, kind: WildKind, a: WildAnimal): (x: number, y: number) => boolean {
  const { map } = bundle;
  const crowns = kind.shelters === 'up' ? world.birdCrowns ?? world.crowns : world.crowns;
  // worked out only when it looks for a tree, which one that has its own does not
  let had: Tile[] | undefined;
  return (x, y) => {
    if (crowns ? !crowns.includes(y * map.width + x) : tagAt(map, x, y) !== 'grove') return false;
    had ??= world.animals.filter((o) => o !== a && o.stepped && o.c.cover && wildKindOf(bundle, o.kind)?.shelters === kind.shelters).map((o) => o.c.cover!);
    return !had.some((t) => t[0] === x && t[1] === y);
  };
}

/** The roof tiles free for a bird: each has room for one. */
function roofsFor(bundle: Bundle, world: WildWorld, a: WildAnimal): (x: number, y: number) => boolean {
  return (x, y) => !!world.roofs?.includes(y * bundle.map.width + x) && !world.animals.some((o) => o !== a && o.stepped && o.c.roof && o.c.cover?.[0] === x && o.c.cover[1] === y);
}

/** The public behaviour draw for the map and the valley day: the same animal's two days do not walk alike (DECISIONS 2026-10-30). */
function randOf(day: number): WildView['rand'] {
  return (id, counter, n) => mulDiv(draw(WILD_KEY, `wild:${day}:${id}`, counter), n, 4_294_967_296);
}

/**
 * Steps the world up to game ms `ms`, pulse by pulse, and changes it in place: which animals are stepped is chosen at each
 * pulse (the nearest `awake_max` anchors within `wake_tiles` of the player, ties by spot), and each stepped animal thinks
 * on the pulses its id falls on. A gap of more than `catchup_max_steps` think steps is not replayed: the world steps one
 * round of pulses and every animal settles. Returns the brain's events of the steps taken, in order.
 */
export function wildStep(bundle: Bundle, world: WildWorld, state: PublicState, sense: WildSense, ms: number): WildEvent[] {
  const w = bundle.params.wild;
  const tickMs = w.tick_ms;
  const round = idiv(w.think_ms, tickMs);
  const target = idiv(ms, tickMs);
  if (target <= world.pulse) return [];
  const longest = w.catchup_max_steps * round;
  const fresh = world.pulse < 0 || target - world.pulse > longest;
  if (fresh) world.pulse = target - round;
  const falls = sense.rain ?? 0;
  const minded = falls >= SHELTER_RAIN || (falls > 0 && !fresh && !!world.rain?.on);
  if (minded !== !!world.rain?.on) {
    const now = (world.pulse + 1) * tickMs;
    // what the first step finds, and what changed while nobody looked, is long since so
    world.rain = { on: minded, since: fresh ? now - RAIN_SPREAD_MS : now };
  }
  const events: WildEvent[] = [];
  const shut = world.shut ? new Set(world.shut) : undefined;
  const dry = world.dry ? new Set(world.dry) : undefined;
  const broken = brokenFootprints(bundle, state);  // the player's restores change only by an action, never inside one step
  const player = state.player.at;
  const noise = noiseRadius(bundle, sense.gait);
  const wake = w.wake_tiles * w.wake_tiles;
  const forget = w.catchup_max_steps * THINK_MS;
  const roll = world.thunder;
  for (let p = world.pulse + 1; p <= target; p++) {
    const now = p * tickMs;
    chooseStepped(bundle, world, state, now, player, wake, w.awake_max);
    world.noises = world.noises.filter((n) => n.until >= now);  // to the end of its think step: an animal that thought at the same moment, before the sound, thinks again just then
    const phase = p % round;
    const hour = hourOf(bundle, now);
    const dayMs = bundle.params.day_length_ms;
    const day = idiv(now + idiv(dayMs, 2), dayMs);
    const rand = randOf(valleyDay(bundle, now));
    const thunder = roll && p > roll.after && p <= roll.after + round ? roll : undefined;
    for (const a of world.animals) {
      if ((!a.stepped && !thunder) || a.c.id % round !== phase) continue;
      if (!a.stepped && taken(bundle, state, a, now)) continue;
      const kind = wildKindOf(bundle, a.kind)!;
      const spot = seatOfAnimal(bundle, state, a);
      const anchorAt: Tile = [spot.x, spot.y];
      const view: WildView = {
        tick: now,
        hour,
        open: openFor(bundle, state, kind, a.c, anchorAt, shut, dry, broken),
        ...(kind.flight === 'fly' ? { lands: openFor(bundle, state, kind, a.c, anchorAt, shut, dry, broken, true) } : {}),
        blocks: (x, y) => {
          const tag = tagAt(bundle.map, x, y);
          return tag === undefined || (tag !== 'water' && !walkableFor(bundle)(x, y, state.player));
        },
        // tall grass and bushes are no tile tag yet: no cover, so sight is never cut short (HUNTING 3)
        cover: () => false,
        ...(kind.shelters && mindsRain(world, a.c, now) ? { rain: true, shelter: treesFor(bundle, world, kind, a) } : {}),
        // none sets off for a roof once it rains, before its own time to mind the rain too
        ...(world.roofs && !world.rain?.on && kind.flight === 'fly' && bundle.map.creatures!.kinds[kind.id]!.behaviour?.town !== 'avoids' ? { roof: roofsFor(bundle, world, a) } : {}),
        ...(kind.drink ? { water: { day, at: (x: number, y: number) => tagAt(bundle.map, x, y) === 'water' } } : {}),
        player: { at: player, face: sense.face, noise, asleep: sense.asleep },
        threats: [],
        noises: a.stepped ? world.noises.filter((n) => n.by !== a.c.id).map((n) => ({ at: n.at, r: n.r, ...(n.work ? { work: true } : {}) })) : [],
        thunder,
        anchorAt,
        kin: a.stepped ? world.animals.filter((o) => o !== a && o.kind === a.kind && o.stepped).map((o) => o.c) : [],
        pace: { walk: bundle.params.walk_step_ms, run: idiv(bundle.params.walk_step_ms, bundle.params.gait.run_div), sneak: bundle.params.walk_step_ms * bundle.params.gait.sneak_mul },
        rand,
      };
      if (!a.stepped) {
        thinkThunder(kind, a.c, view);
        continue;
      }
      a.from = [a.c.at[0], a.c.at[1]];
      const settles = a.last < 0 || now - a.last > forget;
      if (settles) {
        settle(kind, a.c, view);
        a.path = [];
        if (thunder) a.from = a.c.at;
      }
      if (!settles || thunder) {
        const out = think(kind, a.c, view);
        a.path = a.c.trail ?? [];
        events.push(...out.events);
        if (out.alarm) world.noises.push({ at: [a.c.at[0], a.c.at[1]], r: out.alarm, until: now + THINK_MS, by: a.c.id });
      }
      a.last = now;
    }
  }
  if (roll && target >= roll.after + round) delete world.thunder;
  world.pulse = target;
  return events;
}

/**
 * The spot an animal lives at now, its seat (`seat.ts`). One that was taken and has a new seat is put there: it stands at the new
 * anchor, fresh and forgotten (`last` -1, no path), so it is drawn there at once and never walks across the valley from the old one.
 */
function seatOfAnimal(bundle: Bundle, state: PublicState, a: WildAnimal): { kind: string; x: number; y: number } {
  const s = seatOf(bundle, state, a.spot) ?? bundle.map.creatures!.spots[a.spot]!;
  const anchor = anchorId(s.kind, s.x, s.y);
  if (a.c.anchor !== anchor) {
    a.c = { id: a.c.id, anchor, at: [s.x, s.y], face: [0, 1], state: 'IDLE', since: 0, count: 0, left: 2, credit: 0, grade: a.c.grade, draws: a.c.draws };
    a.from = [s.x, s.y];
    a.path = [];
    a.last = -1;
  }
  return s;
}

/** A bird nobody steps gives its seat on a roof back, for another may take it: it stands at its anchor when it is stepped again. */
function leaveRoof(bundle: Bundle, state: PublicState, a: WildAnimal): void {
  const s = seatOfAnimal(bundle, state, a);
  a.c.at = [s.x, s.y];
  a.from = [s.x, s.y];
  a.c.state = 'IDLE';
  delete a.c.roof;
  delete a.c.cover;
  delete a.c.way;
}

/** Marks the stepped animals at a pulse; one that drops out is forgotten (`last` -1), so it settles when it is stepped again. */
function chooseStepped(bundle: Bundle, world: WildWorld, state: PublicState, now: number, player: Tile, wake: number, max: number): void {
  const near: { a: WildAnimal; d: number }[] = [];
  for (const a of world.animals) {
    const s = seatOfAnimal(bundle, state, a);
    const d = d2(player, [s.x, s.y]);
    if (d <= wake && !taken(bundle, state, a, now)) near.push({ a, d });
  }
  near.sort((x, y) => x.d - y.d || x.a.spot - y.a.spot);
  const on = new Set(near.slice(0, max).map((n) => n.a));
  for (const a of world.animals) {
    const stepped = on.has(a);
    if (!stepped && a.stepped) {
      a.last = -1;
      a.path = [];
      if (a.c.roof) leaveRoof(bundle, state, a);
    }
    a.stepped = stepped;
  }
}

/**
 * A stone coming down on the ground (#923), a felled trunk or a rock that breaks (#2009): the crack of it is as loud as the noise that skips an animal straight to flight
 * (`WILD.loud`, the same sound a hit makes), heard by every animal within that radius and its ear at their next think. It lasts
 * one think step. `now` is the game ms it comes down.
 */
export function wildNoise(world: WildWorld, at: Tile, now: number): void {
  world.noises.push({ at: [at[0], at[1]], r: WILD.loud, until: now + THINK_MS, by: 0 });
}

/**
 * One blow of an axe on a tree or a pick on a rock (public #2009): heard within `wild.work_noise` and the animal's ear, below the
 * noise that starts a flight. The first at a tree or a rock lifts a head; the blows that follow there are known work (`WILD.workKnown`). What comes down at the
 * end, the trunk or the broken rock, is a `wildNoise`, as a stone is. Called once a blow, never by the frame.
 */
export function wildBlow(bundle: Bundle, world: WildWorld, at: Tile, now: number): void {
  world.noises.push({ at: [at[0], at[1]], r: bundle.params.wild.work_noise, until: now + THINK_MS, by: 0, work: true });
}

/** A thunder heard anywhere in the valley. Called once at sound arrival, for the next staggered round. */
export function wildThunder(world: WildWorld, near: boolean, now: number): void {
  world.thunder = { near, tick: now, after: world.pulse };
}

/** The animal standing for a spot, or none. */
export function wildAnimal(world: WildWorld, spot: number): WildAnimal | undefined {
  return world.animals.find((a) => a.spot === spot);
}
