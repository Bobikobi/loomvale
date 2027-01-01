import type { Bundle } from './bundle';
import { idiv } from './num';
import { OWN_FIRE, type FireState, type PublicState, fireOf, isTorchFire, logMsOf } from './state';
import { inRect, type Rect } from './world';

/** The duration of the warning at the end of a burn, in game milliseconds. */
export function fireWarnMs(bundle: Bundle): number {
  return idiv(bundle.params.fire.warn_min * bundle.params.day_length_ms, 24 * 60);
}

/** Last wood is embers once it is within the warning and at most half a log remains. A lying torch holds no logs: it flames to its end. */
export function fireEmbersAt(bundle: Bundle, state: PublicState, id: string, fire: FireState): number {
  if (isTorchFire(id)) return fire.until;
  return fire.until - Math.min(fireWarnMs(bundle), idiv(logMsOf(bundle, state, id), 2));
}

type Prop = Bundle['map']['props'][number];
const fireProps = new WeakMap<Bundle, readonly Prop[]>();

/** The fires that stand on the map now. One the map retired (`map.retired_fires`) is not among them: only a logged `feed` still finds it. */
export function standingFires(bundle: Bundle): readonly Prop[] {
  let props = fireProps.get(bundle);
  if (!props) {
    props = bundle.map.props.filter((prop) => prop.fire === true);
    fireProps.set(bundle, props);
  }
  return props;
}

/** Where the map's fire of this id stands. One the map retired stands where it stood for a logged action only (`map.retired_fires`): a live one finds no fire there. */
export function mapFire(bundle: Bundle, id: string, replay: boolean): Rect | undefined {
  const prop = standingFires(bundle).find((p) => p.id === id);
  if (prop || !replay) return prop;
  const retired = bundle.map.retired_fires?.find((r) => r.id === id);
  return retired && { x: retired.x, y: retired.y, w: 1, h: 1 };
}

/**
 * Whether a fire of the map stands on this tile, so no other is made there (`kindle`, `lay`, `light`). The tile of a retired fire
 * is free, in a replay too: what was refused there while it stood was never logged, so no log can ask for it.
 */
export function fireStandsOn(bundle: Bundle, tile: readonly [number, number]): boolean {
  return standingFires(bundle).some((prop) => inRect(tile[0], tile[1], prop));
}

/** A flame on this exact tile at any point from `since` through `tick`. One flame can touch the player at a time. */
export function flameAt(bundle: Bundle, state: PublicState, at: readonly [number, number], tick: number, since = tick): string | undefined {
  if (!bundle.params.fire.touch_full_ms || state.player.aboard) return undefined;
  const [x, y] = at;
  const own = state.player.own;
  if (own?.at[0] === x && own.at[1] === y && overlapsFlame(bundle, state, OWN_FIRE, own, since, tick)) return OWN_FIRE;
  for (const prop of standingFires(bundle)) {
    if (prop.id === undefined || prop.x !== x || prop.y !== y) continue;
    const fire = fireOf(state, prop.id);
    if (fire && overlapsFlame(bundle, state, prop.id, fire, since, tick)) return prop.id;
  }
  for (const torch of state.player.torches ?? []) {
    if (torch.at[0] === x && torch.at[1] === y && overlapsFlame(bundle, state, torch.id, torch, since, tick)) return torch.id;
  }
  return undefined;
}

function overlapsFlame(bundle: Bundle, state: PublicState, id: string, fire: FireState, since: number, tick: number): boolean {
  return fire.lit <= tick && Math.max(since, fire.lit) < fireEmbersAt(bundle, state, id, fire);
}
