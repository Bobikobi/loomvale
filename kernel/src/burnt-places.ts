import type { Bundle } from './bundle';
import { mulDiv } from './num';
import { groundKey, type BurntPlace, type OwnFire, type Player, type PublicState, type State } from './state';

export const BURNT_PLACE_CAP = 4;
const STAGES = ['logs', 'heap', 'thin', 'patch'] as const;
export type BurntStage = typeof STAGES[number] | 'gone';

export function burntStage(bundle: Bundle, since: number, tick: number): BurntStage {
  const age = tick - since;
  const day = bundle.params.day_length_ms;
  if (age < 0 || age >= 2 * day) return 'gone';
  return STAGES[mulDiv(age, 2, day)]!;
}

function withBurntPlace(places: BurntPlace[], place: BurntPlace): BurntPlace[] {
  const key = groundKey(place.at);
  return [...places.filter(({ at }) => groundKey(at) !== key), place].slice(-BURNT_PLACE_CAP);
}

/** Read the remains between actions too, including an old save whose last own fire was already cold. */
export function burntPlacesAt(bundle: Bundle, state: Pick<PublicState, 'player' | 'tick'>, tick: number): BurntPlace[] | undefined {
  const { own, burnt } = state.player;
  const places = burnt?.filter(({ since }) => burntStage(bundle, since, tick) !== 'gone');
  if (!own || own.until > tick || (burnt !== undefined && own.until <= state.tick)) return places;
  if (burntStage(bundle, own.until, tick) === 'gone') return places ?? [];
  return withBurntPlace(places ?? [], { at: own.at, since: own.until, ...(own.lie && { lie: own.lie }) });
}

export function ageBurntPlaces(bundle: Bundle, state: State, tick: number): void {
  const burnt = burntPlacesAt(bundle, state, tick);
  if (burnt !== undefined) state.player.burnt = burnt;
}

/** Only the current fire's black logs can be fed. The own-fire record also carries the last vigil. */
export function ownFireTakesWood(bundle: Bundle, state: PublicState, tick: number): boolean {
  const { own, burnt } = state.player;
  if (!own) return false;
  if (tick < own.until) return true;
  if (burntStage(bundle, own.until, tick) !== 'logs') return false;
  return burnt === undefined || own.until > state.tick
    || burnt.some(({ at, since }) => since === own.until && groundKey(at) === groundKey(own.at));
}

export function leaveBurntPlace(player: Player, { at, lie }: OwnFire, since: number): void {
  player.burnt = withBurntPlace(player.burnt ?? [], { at, since, ...(lie && { lie }) });
}

export function clearBurntPlace(player: Player, tile: readonly [number, number]): void {
  if (player.burnt === undefined) return;
  const key = groundKey(tile);
  player.burnt = player.burnt.filter(({ at }) => groundKey(at) !== key);
}
