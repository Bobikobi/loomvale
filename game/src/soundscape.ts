/**
 * What the player's place sounds like (NEXT.md 4b): how loud the campfire, the stream and
 * the crackle of a burning fire are from where they stand. Pure, from
 * the bundle, the state and a position in tiles; the world scene reads it every quarter second
 * and hands the levels to the sound bus.
 */
import { OWN_FIRE, type Bundle, campTile, cardAt, fireBurns, minuteOfDay, tagAt, type PublicState } from '@game/kernel';
import { areaAt } from './audio/areas';
import { BROOK_WIDTH, DISTANCES, carried, sideOf, type SoundRow } from './audio/distance';
import { GROVE_RANGE, SUNRISE, type NatureFrame, type NearbyGround, type Spot } from './audio/nature-schedule';
import { BOWL_FLAMES } from './bowl-flames';
import { seedOf } from './flicker';

/** A sound of the place as heard: its level, its side, and its highs (Hz) once the way has taken some. */
interface Placed {
  level: number;
  pan: number;
  highs?: number;
}

export interface Scape {
  fire: Placed;
  /** the nearest brook; the wide river is calm and has no sound (audio/distance.ts) */
  stream: Placed;
  /** the nearest burning fire heard, and its id, so the scene can breathe it with the fire's flicker; `bowl` when it is a stone fire bowl, which always burns and has a voice of its own size */
  crackle: Placed & { id?: string; bowl?: true };
}

interface GroundSpots {
  water: Spot[];
  brook: Spot[];
  grove: Spot[];
  /** the meadows that are no cold land's */
  meadow: Spot[];
  /** where the birds of the meadow, the shore, the ruins and the town call from: the ground of their area, the shore's right beside the water */
  perches: Spot[];
}

/** The water no wider than a brook: a stretch of water that is wider anywhere is a river all along, with its narrows and the pools beside it. */
export function brooks(water: readonly Spot[]): Spot[] {
  const key = (x: number, y: number): string => `${x},${y}`;
  const thin = new Map(water.map((w) => [key(w.x, w.y), w]));
  const side = BROOK_WIDTH + 1;
  const river = water.filter(({ x, y }) => {
    for (let i = 0; i < side * side; i += 1) if (!thin.has(key(x + (i % side), y + Math.floor(i / side)))) return false;
    return true;
  });
  for (const { x, y } of river) thin.delete(key(x, y));
  // from its wide places to all the water that hangs together with it, over a tile of ground too; `river` grows as it is walked
  for (const { x, y } of river) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const near = thin.get(key(x + dx, y + dy));
        if (near && thin.delete(key(near.x, near.y))) river.push(near);
      }
    }
  }
  return [...thin.values()];
}

/** What `row` leaves of a sound `dx`, `dy` tiles from the player. */
function placed(row: SoundRow, dx: number, dy: number): Placed {
  const far = Math.hypot(dx, dy);
  const { level, highs } = carried(row, far);
  return { level, pan: level > 0 ? sideOf(dx, far, row.whole) : 0, ...(level > 0 && highs !== undefined ? { highs } : {}) };
}

const BESIDE = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const tilesCache = new WeakMap<Bundle, GroundSpots>();

function tiles(b: Bundle): GroundSpots {
  let found = tilesCache.get(b);
  if (!found) {
    found = { water: [], brook: [], grove: [], meadow: [], perches: [] };
    for (let y = 0; y < b.map.height; y += 1) {
      for (let x = 0; x < b.map.width; x += 1) {
        const tag = tagAt(b.map, x, y);
        if (tag === 'water') found.water.push({ x, y });
        else if (tag === 'grove') found.grove.push({ x, y });
        else if (tag === 'meadow' && cardAt(b, x, y)?.climate !== 'cold') found.meadow.push({ x, y });
        const area = tag === 'riverbank' && !BESIDE.some(([dx, dy]) => tagAt(b.map, x + dx, y + dy) === 'water') ? undefined : areaAt((ax, ay) => tagAt(b.map, ax, ay), x, y);
        if (area && area !== 'wood' && tag !== 'water' && tag !== 'path' && !(area === 'meadow' && cardAt(b, x, y)?.climate === 'cold')) found.perches.push({ x, y, area });
      }
    }
    found.brook = brooks(found.water);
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

function groundSound(spots: readonly Spot[], x: number, y: number, whole: number): NearbyGround {
  const { distance, spot } = nearest(spots, x, y);
  return { distance, pan: spot ? sideOf(spot.x + 0.5 - x, distance, whole) : 0 };
}

/** The nature layer reads the same mapped water as the stream, at the body's centre in tile units; `hunter` is the tiles to the nearest wolf that is out, and `trees` where the drawn land's trees stand (left out, one on each tile of the grove). */
export function natureAt(b: Bundle, tick: number, x: number, y: number, cover: number, sunrise = SUNRISE, hunter = Infinity, trees?: readonly Spot[]): NatureFrame {
  const ground = tiles(b);
  return {
    seed: seedOf(b.map.id),
    tick,
    minute: minuteOfDay(b, tick),
    sunrise,
    cover,
    meadow: groundSound(ground.meadow, x, y, DISTANCES.crickets.whole),
    water: groundSound(ground.water, x, y, DISTANCES.frogs.whole),
    grove: groundSound(ground.grove, x, y, GROVE_RANGE[0]),
    trees: trees?.length ? trees : ground.grove,
    ...(trees?.length ? { perches: ground.perches } : {}),
    at: [x, y],
    hunter,
  };
}

/** The player's position (x, y in tiles, fractions allowed, the tile's centre at +0.5) to the bed levels. In a house the position is its door's, and none of these comes in (audio/beds.ts `Walls`). */
export function soundscape(b: Bundle, state: PublicState, tick: number, x: number, y: number): Scape {
  const none = { level: 0, pan: 0 };
  const scape: Scape = { fire: none, stream: none, crackle: none };

  // the campfire sounds only once it is built
  const fireBuilt = Object.entries(b.camps).some(([id, c]) => c.slot === 'fire' && state.player.camp.includes(id));
  const fire = fireBuilt ? campTile(b, 'fire') : undefined;
  if (fire) scape.fire = placed(DISTANCES.bigFire, fire[0] + 0.5 - x, fire[1] + 0.5 - y);

  const { spot: brook } = nearest(tiles(b).brook, x, y);
  if (brook) scape.stream = placed(DISTANCES.brook, brook.x + 0.5 - x, brook.y + 0.5 - y);

  // a fire prop crackles while the kernel says it burns, and silent once out, a stone fire bowl at every hour, and the fire the player kindled on its own tile (NEXT 21b), each as far as its size
  // carries: the loudest alone is heard, and of two as loud the nearer, so two never add up
  let closest = Infinity;
  const hear = (row: SoundRow, cx: number, cy: number, who: { id?: string; bowl?: true }): void => {
    const at = placed(row, cx - x, cy - y);
    const d = Math.hypot(cx - x, cy - y);
    if (at.level <= 0 || at.level < scape.crackle.level || (at.level === scape.crackle.level && d >= closest)) return;
    closest = d;
    scape.crackle = { ...at, ...who };
  };
  for (const p of b.map.props) {
    if (p.sprite in BOWL_FLAMES) hear(DISTANCES.bowl, p.x + p.w / 2, p.y + p.h / 2, { bowl: true });
    else if (p.fire === true && p.id !== undefined && fireBurns(state, p.id, tick)) hear(DISTANCES.bigFire, p.x + p.w / 2, p.y + p.h / 2, { id: p.id });
  }
  const own = state.player.own;
  if (own !== null && fireBurns(state, OWN_FIRE, tick)) hear(DISTANCES.smallFire, own.at[0] + 0.5, own.at[1] + 0.5, { id: OWN_FIRE });
  return scape;
}
