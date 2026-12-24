/**
 * Shelter from the rain (public #2009; CREATURE_BEHAVIOUR 2, "Rain and storm"): which tree an animal goes to. A deer or a hare
 * walks under the nearest one it can reach, a bird flies up into one. Only trees inside the kind's roam count, as for everything
 * else it does in quiet, and one that has none stays as it is. Integers only, no draw: the same animal goes to the same tree.
 */
import { landingPath } from './paths';
import { avoids } from './groups';
import { d2 } from './senses';
import { type Creature, type Tile, type WildKind, type WildView, WILD } from './types';

/** A tree tile this animal may take: inside its roam, free, and out of the ring it keeps clear of after a flight. */
function free(kind: WildKind, c: Creature, view: WildView): (x: number, y: number) => boolean {
  return (x, y) => d2([x, y], view.anchorAt) <= kind.roam * kind.roam && !!view.shelter?.(x, y) && !avoids(c, view.tick, [x, y]);
}

/** The tree tile a walking animal shelters at: the one it stands on, else the shortest walk away. */
export function coverUnder(kind: WildKind, c: Creature, view: WildView): Tile | undefined {
  const tree = free(kind, c, view);
  if (tree(c.at[0], c.at[1])) return [c.at[0], c.at[1]];
  const path = landingPath(view.open, (x, y) => tree(x, y) && view.open(x, y), c.at, 2 * kind.roam);
  return path?.[0];
}

/** The tree tile a bird goes up into: the nearest at least a flight away, else the farthest of the nearer ones; ties by row, then column. */
export function crownUp(kind: WildKind, c: Creature, view: WildView): Tile | undefined {
  const tree = free(kind, c, view);
  const flight = WILD.roostFlight * WILD.roostFlight;
  let best: Tile | undefined;
  let bestD = 0;
  for (let y = view.anchorAt[1] - kind.roam; y <= view.anchorAt[1] + kind.roam; y++) {
    for (let x = view.anchorAt[0] - kind.roam; x <= view.anchorAt[0] + kind.roam; x++) {
      const d = d2([x, y], c.at);
      if (d === 0 || !tree(x, y)) continue;
      if (!best || (d >= flight ? bestD < flight || d < bestD : bestD < flight && d > bestD)) {
        best = [x, y];
        bestD = d;
      }
    }
  }
  return best;
}

/** The way through the air between two tiles, in reverse order for stepping: the longer leg first, then the shorter, so it turns once. */
export function airWay(from: Tile, to: Tile): Tile[] {
  const way: Tile[] = [];
  const at: [number, number] = [from[0], from[1]];
  const wide = Math.abs(to[0] - from[0]) >= Math.abs(to[1] - from[1]);
  for (const axis of (wide ? [0, 1] : [1, 0]) as (0 | 1)[]) {
    while (at[axis] !== to[axis]) {
      at[axis] += Math.sign(to[axis] - at[axis]);
      way.push([at[0], at[1]]);
    }
  }
  return way.reverse();
}
