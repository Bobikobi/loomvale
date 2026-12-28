/**
 * The charged throw's client side (DECISIONS.md, 2026-11-22): the power a held press reaches, the aim line's tiles and
 * the tremble past full. Pure numbers, every one read from the kernel, so the line and the throw cannot disagree.
 */
import { type Bundle, type PublicState, type Tile, FULL_POWER, chargePower, flightHits, lineTiles, stonePrey, throwFlight, throwHoldLimit } from '@game/kernel';
import type { DistanceId } from './audio/distance';
import type { SfxId } from './audio/sfx';
import type { StoneSize } from './stone-art';
import { ART_PX, type Disc, FOOT_DRAWN } from './walking';

/** What a hold of `heldMs` whole game milliseconds has charged to. */
export interface Charge {
  /** the power reached, a thousandth part: `stones.throw_min_power` to `FULL_POWER` */
  power: number;
  /** the charge is full: the aim line wavers from here until it leaves */
  full: boolean;
  /** held past the hold limit: the throw leaves on its own at full power */
  over: boolean;
}

/** The charge a hold of `heldMs` has reached: the one curve the kernel's `chargePower` draws. */
export function chargeAt(bundle: Bundle, heldMs: number): Charge {
  const power = chargePower(bundle, heldMs);
  return { power, full: power >= FULL_POWER, over: heldMs >= throwHoldLimit(bundle) };
}

/**
 * The tiles the aim line covers: the kernel's own flight at `power`, the very tiles a throw at that power passes over
 * (`throwFlight`, the function the throw action runs). Never a second formula, so the line and the throw cannot disagree.
 */
export function aimLine(bundle: Bundle, state: PublicState, kind: string, aim: Tile, power: number): Tile[] {
  const flight = throwFlight(bundle, state, kind, aim, power);
  return 'error' in flight ? [] : flight.air;
}

/** The tremble of the aim line's far end once the charge is full: 0 until then, then a small shake of at most 2 art pixels (no clip). */
export function trembleAt(nowMs: number, full: boolean): number {
  if (!full) return 0;
  return Math.round(Math.sin(nowMs / 60) * 2);
}

/** An animal the world shows, by its spot and the tile it stands on now (scenes/wildlife.ts `shown`). */
export interface Standing {
  spot: number;
  tile: Tile;
}

/** Whether `kind` is a stone of the hand, the one that takes small game: a large stone over the head never does. */
export function takesGame(bundle: Bundle, kind: string): boolean {
  return bundle.params.liftables[kind]?.class === 'hand';
}

/**
 * The aim a held B starts at (#923): when a small stone is in hand and a hare a stone could take stands in the half the figure
 * faces, the line points at the nearest one, so the player's skill is the charge, how long to hold, not the pointing. With none
 * it returns nothing and the aim is the way the figure faces. `dir` is the facing's step; the kernel decides what is takeable.
 */
export function assistAim(bundle: Bundle, state: PublicState, tick: number, kind: string, animals: readonly Standing[], dir: readonly [number, number]): { aim: Tile; spot: number } | undefined {
  if (!takesGame(bundle, kind)) return undefined;
  const at = state.player.at;
  let best: { aim: Tile; spot: number } | undefined;
  let nearest = Infinity;
  for (const { spot, tile } of animals) {
    const dx = tile[0] - at[0];
    const dy = tile[1] - at[1];
    const d = dx * dx + dy * dy;
    if (d === 0 || d >= nearest || dx * dir[0] + dy * dir[1] <= 0) continue;
    if (!stonePrey(bundle, state, tick, spot, at, tile)) continue;
    nearest = d;
    best = { aim: [tile[0], tile[1]], spot };
  }
  return best;
}

/**
 * The animal a throw of `kind` at `aim` and `power` would strike: the nearest one whose tile the flight's touch or rest lies within
 * the hit's width of (the kernel's own `flightHits` over its own `throwFlight`, so the client names what the kernel will accept).
 * The action then carries `prey` and `stands`; with none, the stone is only thrown.
 */
export function preyOf(bundle: Bundle, state: PublicState, tick: number, kind: string, aim: Tile, power: number, animals: readonly Standing[]): { prey: number; stands: Tile } | undefined {
  if (!takesGame(bundle, kind)) return undefined;
  const flight = throwFlight(bundle, state, kind, aim, power);
  if ('error' in flight) return undefined;
  const at = state.player.at;
  let best: { prey: number; stands: Tile } | undefined;
  let nearest = Infinity;
  for (const { spot, tile } of animals) {
    if (!flightHits(bundle, flight, tile) || !stonePrey(bundle, state, tick, spot, at, tile)) continue;
    const d = (flight.touch[0] - tile[0]) ** 2 + (flight.touch[1] - tile[1]) ** 2;
    if (d >= nearest) continue;
    nearest = d;
    best = { prey: spot, stands: [tile[0], tile[1]] };
  }
  return best;
}

/**
 * Sound to audition: beside her, a small stone's hit is about 6 dB under the tool's blow on the same thing (axe, pick) and a large one's about 3 dB. The two sounds differ in
 * their own level, the landing trunk's being the louder by 7 dB, so each surface has its own pair.
 */
const STONE_BLOW_GAIN = { wood: { small: 0.08, large: 0.12 }, stone: { small: 0.18, large: 0.26 } } as const satisfies Record<ImpactSurface, Record<StoneSize, number>>;
export type ImpactSurface = 'wood' | 'stone';

const WOOD_PROP = /^(?:sign|log|fallen_branches|dead_tree|lantern_post|fence|barrel|crate)(?:_|$)/;
const STONE_PROP = /^(?:standing_stone|lantern_post_stone|broken_statue|rubble|rock)(?:_|$)/;

export function propImpactSurface(ref: string): ImpactSurface | undefined {
  const name = ref.slice(ref.lastIndexOf('/') + 1);
  if (STONE_PROP.test(name)) return 'stone';
  if (WOOD_PROP.test(name)) return 'wood';
}

export function stoneImpact(size: StoneSize, surface?: ImpactSurface): { id: SfxId; row: DistanceId; gain: number } {
  return {
    id: surface === 'wood' ? 'treehit' : surface === 'stone' ? 'strike' : 'step',
    row: size === 'large' ? 'bigStone' : 'body',
    gain: surface ? STONE_BLOW_GAIN[surface][size] : 1,
  };
}

/** The event names the last clear air tile. Recover the next tile on the kernel's line, without running its map search again. */
export function stoneStop({ from, touch }: { from: Tile; touch: Tile }, aim: readonly [number, number], range: number, roll: number): Tile | undefined {
  const dx = aim[0] - from[0];
  const dy = aim[1] - from[1];
  const axis = Math.max(Math.abs(dx), Math.abs(dy));
  const walked = Math.max(Math.abs(touch[0] - from[0]), Math.abs(touch[1] - from[1]));
  if (axis === 0 || walked >= range) return undefined;
  const reach = Math.max(1, range + roll);
  const offset = (d: number) => Math.sign(d) * Math.round(Math.abs(d) * reach / axis);
  const next = lineTiles(from, [from[0] + offset(dx), from[1] + offset(dy)])[walked];
  if (next && (next[0] - from[0]) ** 2 + (next[1] - from[1]) ** 2 <= range ** 2) return next;
}

/** The closest drawn foot in the tile that stopped the throw, if its material is known. A disc is kept where the body's point stands, so its drawn foot is FOOT_DRAWN under it. */
export function stoneStopSurface([x, y]: Tile, touch: Tile, discs: readonly Disc[]): ImpactSurface | undefined {
  let nearest = Infinity;
  let surface: ImpactSurface | undefined;
  for (const d of discs) {
    const dx = d.x - Math.max(x * ART_PX, Math.min(d.x, (x + 1) * ART_PX));
    const foot = d.y + FOOT_DRAWN;
    const dy = foot - Math.max(y * ART_PX, Math.min(foot, (y + 1) * ART_PX));
    if (dx ** 2 + dy ** 2 > d.r ** 2) continue;
    const distance = (d.x - (touch[0] + 0.5) * ART_PX) ** 2 + (foot - (touch[1] + 0.5) * ART_PX) ** 2;
    if (distance >= nearest) continue;
    nearest = distance;
    surface = d.material;
  }
  return surface;
}
