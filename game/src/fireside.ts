/**
 * The night by a fire (#2009, item 13): on safe ground beside a fire that burns, the night keeps off. Its music sinks,
 * no whisper comes, no eyes open inside the fire's reach, and a wolf that only keeps its post is not heard. One step
 * away, or once the fire is out, the night is whole again. Pure, and read at the four looks a second, never a frame.
 */
import { OWN_FIRE, type Bundle, type PublicState, campTile, fireBurns, isSafe } from '@game/kernel';
import type { MusicState } from './audio/state';
import type { Spot } from './telegraph';

/** How far a fire holds the night off, in tiles. Its sound carries as far as its size does (audio/distance.ts), and the two are not one number. */
export const FIRE_REACH = 6;
/** The share of its loudness the night's music keeps by the fire (about 10 dB down). */
export const FIRE_MUSIC = 0.3;

/** The middles of the fires that burn now: the camp's once it is built, the map's, and the one the player kindled. */
function burning(b: Bundle, state: PublicState, tick: number): Spot[] {
  const fires: Spot[] = [];
  const camp = Object.entries(b.camps).some(([id, c]) => c.slot === 'fire' && state.player.camp.includes(id)) ? campTile(b, 'fire') : undefined;
  if (camp) fires.push([camp[0] + 0.5, camp[1] + 0.5]);
  for (const p of b.map.props) if (p.fire === true && p.id !== undefined && fireBurns(state, p.id, tick)) fires.push([p.x + p.w / 2, p.y + p.h / 2]);
  const own = state.player.own;
  if (own && fireBurns(state, OWN_FIRE, tick)) fires.push([own.at[0] + 0.5, own.at[1] + 0.5]);
  return fires;
}

/** Whether a tile lies inside the reach of a fire with its middle at `fire`. */
export function inReach(fire: Spot, x: number, y: number): boolean {
  return Math.hypot(x + 0.5 - fire[0], y + 0.5 - fire[1]) <= FIRE_REACH;
}

/** The fire that holds the night off a player on the tile `at`; none off safe ground, and none that does not burn. */
export function firesideAt(b: Bundle, state: PublicState, tick: number, at: readonly [number, number]): Spot | undefined {
  if (!isSafe(b, state, [at[0], at[1]], tick)) return undefined;
  return burning(b, state, tick).find((fire) => inReach(fire, at[0], at[1]));
}

/** Whether a wolf that keeps its post is left unheard: by the fire, and only while none hunts her and she strikes at none. */
export function wolvesAtRest(fireside: Spot | undefined, state: PublicState, fighting = false): boolean {
  return fireside !== undefined && !fighting && state.player.chase == null;
}

/** How loud the music of the state that plays now is (`MusicHold.playing`): the night's sinks by the fire, and every other piece keeps its whole level. */
export function musicLevel(state: MusicState | undefined, fireside: Spot | undefined): number {
  return state === 'night' && fireside !== undefined ? FIRE_MUSIC : 1;
}
