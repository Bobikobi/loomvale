/**
 * What the player's place sounds like (NEXT.md 4b): how loud the campfire, the stream, the
 * dread of the ruins and the crackle of a burning fire are from where they stand. Pure, from
 * the bundle, the state and a position in tiles; the world scene reads it every quarter second
 * and hands the levels to the sound bus.
 */
import { OWN_FIRE, type Bundle, campTile, cardAt, fireBurns, hazardsOf, isNight, isSafe, minuteOfDay, tagAt, windowOpen, type PublicState } from '@game/kernel';
import { FROG_RANGE, GROVE_RANGE, SUNRISE, type NatureFrame, type NearbyGround } from './audio/nature-schedule';
import { falloff, panFor } from './audio/spatial';
import { BOWL_FLAMES } from './bowl-flames';
import { seedOf } from './flicker';

/** [near, far] in tiles: full volume inside near, silent beyond far. */
export const FIRE_RANGE = [1.5, 12] as const;
export const STREAM_RANGE = [1.5, 6] as const;
export const DREAD_RANGE = [0, 6] as const;
/** A burning fire crackles within six tiles of it, louder nearer, and not at all once it is out. */
export const CRACKLE_RANGE = [1.5, 6] as const;

export interface Scape {
  fire: { level: number; pan: number };
  stream: { level: number; pan: number };
  dread: { level: number; pan: number };
  /** the nearest burning fire heard, and its id, so the scene can breathe it with the fire's flicker; `bowl` when it is a stone fire bowl, which always burns and has a voice of its own size */
  crackle: { level: number; pan: number; id?: string; bowl?: true };
}

interface Spot {
  x: number;
  y: number;
}

interface GroundSpots {
  water: Spot[];
  grove: Spot[];
  ruin: Spot[];
}

const tilesCache = new WeakMap<Bundle, GroundSpots>();

function tiles(b: Bundle): GroundSpots {
  let found = tilesCache.get(b);
  if (!found) {
    found = { water: [], grove: [], ruin: [] };
    for (let y = 0; y < b.map.height; y += 1) {
      for (let x = 0; x < b.map.width; x += 1) {
        const tag = tagAt(b.map, x, y);
        if (tag === 'water') found.water.push({ x, y });
        else if (tag === 'grove') found.grove.push({ x, y });
        else if (tag === 'ruin') found.ruin.push({ x, y });
      }
    }
    tilesCache.set(b, found);
  }
  return found;
}

function nearest(spots: readonly Spot[], x: number, y: number): { distance: number; spot: Spot | undefined } {
  let best = Number.POSITIVE_INFINITY;
  let at: Spot | undefined;
  for (const s of spots) {
    const d = Math.hypot(s.x + 0.5 - x, s.y + 0.5 - y);
    if (d < best) {
      best = d;
      at = s;
    }
  }
  return { distance: best, spot: at };
}

function groundSound(spots: readonly Spot[], x: number, y: number, far: number): NearbyGround {
  const { distance, spot } = nearest(spots, x, y);
  return { distance, pan: spot ? panFor(spot.x + 0.5 - x, far) : 0 };
}

/** The nature layer reads the same mapped water as the stream, at the body's centre in tile units; `hunter` is the tiles to the nearest wolf that is out. */
export function natureAt(b: Bundle, tick: number, x: number, y: number, cover: number, sunrise = SUNRISE, hunter = Infinity): NatureFrame {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const ground = tiles(b);
  return {
    seed: seedOf(b.map.id),
    tick,
    minute: minuteOfDay(b, tick),
    sunrise,
    cover,
    warmMeadow: tagAt(b.map, tx, ty) === 'meadow' && cardAt(b, tx, ty)?.climate !== 'cold',
    water: groundSound(ground.water, x, y, FROG_RANGE[1]),
    grove: groundSound(ground.grove, x, y, GROVE_RANGE[1]),
    at: [x, y],
    hunter,
  };
}

/**
 * The player's position (x, y in tiles, fractions allowed, the tile's centre at +0.5) to the bed levels. `indoors`: in a house the position is its door's, what is outside comes
 * through the walls (audio/beds.ts `Walls`), and no dread comes in at all.
 */
export function soundscape(b: Bundle, state: PublicState, tick: number, x: number, y: number, indoors = false): Scape {
  const none = { level: 0, pan: 0 };
  const scape: Scape = { fire: none, stream: none, dread: none, crackle: none };

  // the campfire sounds only once it is built
  const fireBuilt = Object.entries(b.camps).some(([id, c]) => c.slot === 'fire' && state.player.camp.includes(id));
  const fire = fireBuilt ? campTile(b, 'fire') : undefined;
  if (fire) {
    const d = Math.hypot(fire[0] + 0.5 - x, fire[1] + 0.5 - y);
    scape.fire = { level: falloff(d, FIRE_RANGE[0], FIRE_RANGE[1]), pan: panFor(fire[0] + 0.5 - x, FIRE_RANGE[1]) };
  }

  const water = groundSound(tiles(b).water, x, y, STREAM_RANGE[1]);
  scape.stream = { level: falloff(water.distance, ...STREAM_RANGE), pan: water.pan };

  // dread: the ruins, and a predator's ground while it hunts; never on safe ground or in a house, softer by day
  const here: [number, number] = [Math.floor(x), Math.floor(y)];
  if (!indoors && !isSafe(b, state, here)) {
    const ruin = nearest(tiles(b).ruin, x, y);
    let near = ruin.distance;
    for (const h of hazardsOf(b)) {
      if (h.kind !== 'predator' || !windowOpen(b, h, tick)) continue;
      const dx = Math.max(h.rect.x - x, 0, x - (h.rect.x + h.rect.w));
      const dy = Math.max(h.rect.y - y, 0, y - (h.rect.y + h.rect.h));
      near = Math.min(near, Math.max(0, Math.hypot(dx, dy) - h.reach));
    }
    const dusk = isNight(b, tick) ? 1 : 0.5;
    scape.dread = { level: falloff(near, DREAD_RANGE[0], DREAD_RANGE[1]) * dusk, pan: 0 };
  }

  // a fire prop crackles while the kernel says it burns, and silent once out, a stone fire bowl at every hour, and the fire the player kindled on its own tile (NEXT 21b): the nearest alone
  // is heard, by its distance and not its level (inside the near ring every level is 1), so two never add up
  let closest: number = CRACKLE_RANGE[1];
  const hear = (cx: number, cy: number, who: { id?: string; bowl?: true }): void => {
    const d = Math.hypot(cx - x, cy - y);
    if (d >= closest) return;
    closest = d;
    scape.crackle = { level: falloff(d, CRACKLE_RANGE[0], CRACKLE_RANGE[1]), pan: panFor(cx - x, CRACKLE_RANGE[1]), ...who };
  };
  for (const p of b.map.props) {
    if (p.sprite in BOWL_FLAMES) hear(p.x + p.w / 2, p.y + p.h / 2, { bowl: true });
    else if (p.fire === true && p.id !== undefined && fireBurns(state, p.id, tick)) hear(p.x + p.w / 2, p.y + p.h / 2, { id: p.id });
  }
  const own = state.player.own;
  if (own !== null && fireBurns(state, OWN_FIRE, tick)) hear(own.at[0] + 0.5, own.at[1] + 0.5, { id: OWN_FIRE });
  return scape;
}
