/**
 * The ground under a fire the player makes (G30; DECISIONS.md, 2026-10-19 and 2026-12-30): the one rule `kindle`, `lay` and
 * `light` read, with each refusal under a short name, so a screen can say why before a log leaves the bag.
 */
import type { Bundle } from './bundle';
import { fireArea, isTownTile, watchedAt } from './danger';
import { fireStandsOn } from './fires';
import { OWN_FIRE, fireBurns, groundKey, type LogLie, type LogPile, type PublicState } from './state';
import { type Tile, walkableFor } from './step';
import { lyingAt } from './stones';
import { campTile, inRect } from './world';

/** The camp part whose logs and time build the player's own fire: the same two logs as the camp's fire (NEXT 21). */
export const KINDLE_FROM = 'core/campfire';

/** Why a tile takes no fire, and the full line the kernel refuses with. */
export const NO_FIRE = {
  feet: 'Step off that spot first.',
  chase: 'Not with the wolf at your heels.',
  solid: 'Nothing here will hold a fire.',
  town: 'The town has its own fires.',
  slot: 'A fire has no place here.',
  taken: 'Something is already there.',
  wolf: 'A wolf watches this ground. Not here.',
} as const;
export type NoFire = keyof typeof NO_FIRE;

/** The ground's own word: the town has its fires, and a slot is another thing's place. */
export function noFireOn(bundle: Bundle, tile: readonly [number, number]): 'town' | 'slot' | undefined {
  if (isTownTile(bundle, [tile[0], tile[1]])) return 'town';
  return bundle.map.slots.some((slot) => inRect(tile[0], tile[1], slot)) ? 'slot' : undefined;
}

/** `noFireOn` as the line a refusal shows. */
export function whyNoFireOn(bundle: Bundle, tile: readonly [number, number]): string | undefined {
  const why = noFireOn(bundle, tile);
  return why && NO_FIRE[why];
}

/** Why the player, standing on `at`, makes no fire of their own on `fire`; undefined when the ground takes one. */
export function noFireAt(bundle: Bundle, state: PublicState, fire: Tile, at: readonly [number, number]): NoFire | undefined {
  if (at[0] === fire[0] && at[1] === fire[1]) return 'feet';
  if (state.player.chase !== null) return 'chase';
  if (!walkableFor(bundle)(fire[0], fire[1], state.player)) return 'solid';
  const ground = noFireOn(bundle, fire);
  if (ground) return ground;
  if (Object.values(bundle.instances).some((inst) => inst.x === fire[0] && inst.y === fire[1])) return 'taken';
  if (fireStandsOn(bundle, fire)) return 'taken';
  return fireArea(bundle, fire).some((tile) => watchedAt(bundle, tile)) ? 'wolf' : undefined;
}

/** Whether a tile is the ring where the camp's fire is built: logs laid there become that fire, by the rules of `build`. */
export function isFireRing(bundle: Bundle, tile: readonly [number, number]): boolean {
  const camp = bundle.camps[KINDLE_FROM];
  const ring = camp && campTile(bundle, camp.slot);
  return ring !== undefined && ring[0] === tile[0] && ring[1] === tile[1];
}

/** Why no log is laid, or no laid pile lit, on `tile`: `noFireAt`, or in the ring what `build` refuses, and whatever lies or stands there already. */
export function noPileAt(bundle: Bundle, state: PublicState, tile: Tile, at: readonly [number, number]): NoFire | undefined {
  const p = state.player;
  if (isFireRing(bundle, tile)) {
    if (at[0] === tile[0] && at[1] === tile[1]) return 'feet';
    const slot = bundle.camps[KINDLE_FROM]!.slot;
    if (p.camp.some((id) => bundle.camps[id]?.slot === slot)) return 'taken';
    // as in `build`: what lies there could not be reached under the built part
    return walkableFor(bundle)(tile[0], tile[1], p) && (p.ground?.[groundKey(tile)] || lyingAt(bundle, state, tile).count > 0) ? 'taken' : undefined;
  }
  const why = noFireAt(bundle, state, tile, at);
  if (why) return why;
  // a heavy stone set down is kept apart from the things on the ground
  if (p.ground?.[groundKey(tile)] || lyingAt(bundle, state, tile).count > 0) return 'taken';
  return p.own && p.own.at[0] === tile[0] && p.own.at[1] === tile[1] && fireBurns(state, OWN_FIRE, state.tick) ? 'taken' : undefined;
}

/** How many more logs of this item the pile takes before it can be lit; 0 for a thing no fire is started with. */
export function logsWanted(bundle: Bundle, pile: LogPile | undefined, item: string): number {
  const needs = bundle.camps[KINDLE_FROM]?.inputs.find((input) => input.item === item)?.qty ?? 0;
  return Math.max(0, needs - (pile?.logs.filter((log) => log === item).length ?? 0));
}

/** Whether every log a fire starts with is laid. */
export function pileReady(bundle: Bundle, pile: LogPile): boolean {
  return bundle.camps[KINDLE_FROM]?.inputs.every((input) => logsWanted(bundle, pile, input.item) === 0) ?? false;
}

export const DEFAULT_LOG_LIES: readonly Readonly<LogLie>[] = [
  { x: 0, y: 0, turn: 7 },
  { x: 0, y: 0, turn: 1 },
];

export const LOG_LIE_OUTSIDE = 'The log must lie on this tile.';
export const LOG_LIE_APART = 'Touch the other log.';

export function isLogLie(value: unknown): value is LogLie {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return false;
  const { x, y, turn } = value as LogLie;
  return Number.isInteger(x) && x >= -8 && x < 8
    && Number.isInteger(y) && y >= -8 && y < 8
    && Number.isInteger(turn) && turn >= 0 && turn < 8;
}

type Point = readonly [number, number];
const LOG_HALF: readonly Point[] = [
  [64, 0], [59, 24], [45, 45], [24, 59], [0, 64], [-24, 59], [-45, 45], [-59, 24],
];

function ends({ x, y, turn }: LogLie): [Point, Point] {
  const [dx, dy] = LOG_HALF[turn]!;
  return [[16 * x - dx, 16 * y - dy], [16 * x + dx, 16 * y + dy]];
}

function side(a: Point, b: Point, p: Point): number {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}

function besideLine(p: Point, a: Point, b: Point): boolean {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const x = p[0] - a[0], y = p[1] - a[1];
  const along = dx * x + dy * y;
  const length = dx * dx + dy * dy;
  const limit = 32 ** 2;
  if (along <= 0) return x * x + y * y <= limit;
  if (along >= length) return (p[0] - b[0]) ** 2 + (p[1] - b[1]) ** 2 <= limit;
  return (dx * y - dy * x) ** 2 <= limit * length;
}

export function logsTouch(first: LogLie, second: LogLie): boolean {
  // Each centreline is half a tile long. The logs touch when the gap between the segments is at most 2/16 of a tile.
  const [a, b] = ends(first), [c, d] = ends(second);
  return (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0)
    || besideLine(a, c, d) || besideLine(b, c, d) || besideLine(c, a, b) || besideLine(d, a, b);
}

export function logLieError(pile: LogPile | undefined, lie: LogLie | undefined, ring: boolean): string | undefined {
  if (lie !== undefined && !isLogLie(lie)) return LOG_LIE_OUTSIDE;
  if (ring || !pile) return undefined;
  const first = pile.lie?.[0] ?? DEFAULT_LOG_LIES[0]!;
  const next = lie ?? DEFAULT_LOG_LIES[1]!;
  if (!logsTouch(first, next)) return LOG_LIE_APART;
}
