/** Integer routes for a drink within the animal's roam (CREATURE_BEHAVIOUR section 4). */
import { type Field, type Open, homeMap, NEIGHBOURS, nextTile, valueAt } from './paths';
import { d2 } from './senses';
import { type Creature, type Tile, type WildKind, type WildView, inHours } from './types';

export function drinkWindow(kind: WildKind, view: WildView): number | undefined {
  if (!view.water) return;
  const window = kind.drink?.hours.find((hours) => inHours(hours, view.hour));
  if (!window) return;
  const [from, to] = window;
  const day = view.water.day - (from > to && view.hour < to ? 1 : 0);
  return day * 24 + from;
}

function drinkGround(kind: WildKind, view: WildView): Open {
  return (x, y) => d2([x, y], view.anchorAt) <= kind.roam * kind.roam && view.open(x, y) && !view.water?.at(x, y);
}

/** Follow a distance map to its seed, including both ends. */
function route(field: Field, from: Tile, open: Open): Tile[] {
  const tiles = [from];
  let at = from;
  while (valueAt(field, at[0], at[1]) > 0) {
    at = nextTile(field, at, open)!;
    tiles.push(at);
  }
  return tiles;
}

/** The reachable bank tile with the shortest walk. Ties use row order, then N E S W for the water. */
export function tripToWater(kind: WildKind, c: Creature, view: WildView): Creature['drink'] {
  const water = view.water;
  if (!water) return;
  const open = drinkGround(kind, view);
  const field = homeMap(open, c.at, view.anchorAt, kind.roam);
  if (valueAt(field, ...view.anchorAt) < 0) return;
  const { x0, y0, w, h } = field.box;
  let best = w * h;
  let edge: { ground: Tile; water: Tile } | undefined;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const steps = valueAt(field, x, y);
      if (steps < 0 || steps >= best || !open(x, y)) continue;
      const adjacent = NEIGHBOURS.find(([dx, dy]) => water.at(x + dx, y + dy));
      if (!adjacent) continue;
      best = steps;
      edge = { ground: [x, y], water: [x + adjacent[0], y + adjacent[1]] };
    }
  }
  if (!edge) return;
  const path = route(field, edge.ground, open);
  path.pop();
  return { path, water: edge.water };
}

export function tripFromWater(kind: WildKind, c: Creature, view: WildView): Creature['drink'] {
  const open = drinkGround(kind, view);
  const field = homeMap(open, view.anchorAt, view.anchorAt, kind.roam);
  if (valueAt(field, ...c.at) < 0) return;
  const path = route(field, c.at, open).reverse();
  path.pop();
  return { path };
}
