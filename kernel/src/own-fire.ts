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

const LOG_UNIT = 32;

// At the laid scale the two cuts are strips with half-lengths 112/32 and 116/32, slope ±3/10 and full thickness 28/32, in sixteenths of a tile.
function logBody({ x, y, turn }: LogLie) {
  const half = turn <= 3 ? 116 : 112;
  const slope = turn <= 3 ? 3 : -3;
  const centre = x * LOG_UNIT;
  return { left: centre - half, right: centre + half, slope, offset: y * LOG_UNIT * 10 - slope * centre };
}

/** The midpoint of the shared footprint, as integer numerators over one denominator in lie coordinates. */
export function logMeeting(first: LogLie, second: LogLie): { x: number; y: number; denominator: number } | undefined {
  const a = logBody(first), b = logBody(second);
  const tilt = a.slope - b.slope;
  const offset = a.offset - b.offset;
  const thickness = 28 * 10;
  const scale = Math.abs(tilt) || 1;
  let left = Math.max(a.left, b.left) * scale;
  let right = Math.min(a.right, b.right) * scale;
  if (tilt !== 0) {
    const crossing = tilt > 0 ? -offset : offset;
    left = Math.max(left, crossing - thickness);
    right = Math.min(right, crossing + thickness);
  } else if (Math.abs(offset) > thickness) {
    return undefined;
  }
  if (left > right) return undefined;

  const x = left + right;
  return {
    x: x * 20,
    y: (a.slope + b.slope) * x + 2 * scale * (a.offset + b.offset),
    denominator: 40 * scale * LOG_UNIT,
  };
}

export function logsTouch(first: LogLie, second: LogLie): boolean {
  return logMeeting(first, second) !== undefined;
}

export function defaultLogLie(pile: LogPile | undefined): LogLie {
  if (!pile) return DEFAULT_LOG_LIES[0]!;
  const first = pile.lie?.[0] ?? DEFAULT_LOG_LIES[0]!;
  return { x: first.x, y: first.y, turn: first.turn <= 3 ? 7 : 1 };
}

export function logLieError(pile: LogPile | undefined, lie: LogLie | undefined, ring: boolean): string | undefined {
  if (lie !== undefined && !isLogLie(lie)) return LOG_LIE_OUTSIDE;
  if (ring || !pile) return undefined;
  const first = pile.lie?.[0] ?? DEFAULT_LOG_LIES[0]!;
  const next = lie ?? defaultLogLie(pile);
  if (!logsTouch(first, next)) return LOG_LIE_APART;
}
