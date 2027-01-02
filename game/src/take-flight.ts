/**
 * The short flight of a thing taken in passing (decisions/2027-01-02-a-lying-thing-is-taken-at-once.md): from where it lies to the hand, while
 * the body goes on with what it does. Only numbers, so a test plays it with no renderer; scenes/stones.ts moves the picture.
 */
import { type Action, type Bundle } from '@game/kernel';
import { BESIDE_LAG } from './prop-depth';

/** From the ground to the hand, ms: long enough to be seen leaving, over before the next step ends (a walked tile takes longer). */
export const TAKE_MS = 140;
/** The hand over the feet, as a share of her height. */
export const TAKE_HAND = 0.44;
/** How far the hand is over the point she stands on the map by: her crown is `over` it and she is `tall`, and her drawn soles lie under it by the rest. */
export const handOver = (at: { over: number; tall: number }): number => at.over - at.tall * (1 - TAKE_HAND);
/** How far the way rises over the straight line between the two, world px. */
export const TAKE_RISE = 4;
/** Her chin, as a share of her height over the soles: what passes before her stays under it. */
export const CHIN = 0.68;
/** How far the chin is over the point she stands on the map by (`handOver`). */
export const chinOver = (at: { over: number; tall: number }): number => at.over - at.tall * (1 - CHIN);

/**
 * Whether a thing that lay on the row `ground` passes before the body whose soles are on the row `soles`: only one that lay south of her does. One from beside her or from the north goes
 * behind her and is gone there, as the row it lay on says. Told once, as it leaves the ground.
 */
export const passesBefore = (ground: number, soles: number): boolean => ground > soles + BESIDE_LAG;

/** The share of the flight from which the thing goes into the hand and is seen no more. */
const INTO_HAND = 0.75;

/** How much of the way is behind it, 0 to 1, at `t` of the flight: it starts gently and is quick into the hand. */
export const takeShare = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** How high it is over the straight line at `t`, a share of `TAKE_RISE`. */
export const takeRise = (t: number): number => (t <= 0 || t >= 1 ? 0 : 4 * t * (1 - t));

export const takeAlpha = (t: number): number => (t <= INTO_HAND ? 1 : t >= 1 ? 0 : (1 - t) / (1 - INTO_HAND));

/** Whether an action takes a lying thing in passing, with no work of the body: the walk goes on while it is answered. */
export function takenInPassing(b: Bundle, action: Action): boolean {
  if (action.t === 'pickup' || action.t === 'takepackitem') return true;
  if (action.t === 'lift') return b.params.liftables[action.kind]?.class === 'hand';
  if (action.t !== 'dig') return false;
  const spot = b.instances[action.spot];
  const find = spot?.kind === 'treasure' ? b.treasures[spot.source] : undefined;
  return find !== undefined && !find.tool;
}
