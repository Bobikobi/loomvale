/** A world whose whole map moved inside a larger one (`map.moved`): new shut or open ground at the top and the left, everything authored one step on. */
import type { Bundle } from '../../src';

type Earlier = NonNullable<Bundle['map']['earlier']>[number];

/** The step that brought saves into this bundle's own frame, as a later map lists it under `earlier`. */
export function stepInto(bundle: Bundle): Earlier[] {
  const { frame, width, height, moved, remap, slots, earlier } = bundle.map;
  if ((frame ?? 1) < 2) return [];
  const own: Earlier = remap
    ? { frame: frame!, width, height, remap: structuredClone(remap), slots: slots.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })) }
    : { frame: frame!, width, height, moved: structuredClone(moved) };
  return [...structuredClone(earlier ?? []), own];
}

/**
 * The same world with its map grown by `dy` rows at the top and `dx` columns at the left, one frame on: every authored tile, the wakes and the
 * rows that name old tiles for a logged step (`moved_nodes` and its neighbours) move with it, as the script that grows the shipped map moves them.
 */
export function shiftedMap(world: Bundle, by: { dx: number; dy: number }, earlier: Earlier[] = stepInto(world), tag = `${world.tag}+shifted`): Bundle {
  const { dx, dy } = by;
  const open = Object.entries(world.map.legend).find(([, tile]) => !tile.solid)![0];
  const map = structuredClone(world.map);
  map.width += dx;
  map.height += dy;
  const grow = (rows: string[], fill: string): string[] => [...Array<string>(dy).fill(fill.repeat(map.width)), ...rows.map((row) => fill.repeat(dx) + row)];
  map.ground = grow(map.ground, open);
  if (map.levels) map.levels = grow(map.levels, '0');
  const move = (thing: { x: number; y: number }): void => {
    thing.x += dx;
    thing.y += dy;
  };
  const moveTile = (tile: number[]): void => {
    tile[0]! += dx;
    tile[1]! += dy;
  };
  move(map.spawn);
  for (const row of map.slots) {
    move(row);
    for (const tile of row.tiles ?? []) move(tile);
  }
  for (const row of map.props) {
    move(row);
    if (row.portal) move(row.portal);
    for (const tile of row.hazard?.round ?? []) moveTile(tile);
  }
  for (const row of map.creatures?.spots ?? []) {
    move(row);
    for (const tile of row.route ?? []) moveTile(tile);
  }
  for (const rows of [map.stones?.spots, map.retired_fires, map.moved_nodes, map.moved_props, map.moved_stones, map.regions]) for (const row of rows ?? []) move(row);
  for (const row of map.moved_people ?? []) {
    move(row);
    if (row.door) moveTile(row.door);
  }
  if (map.plan) {
    for (const region of map.plan.regions ?? []) for (const cell of region.cells) moveTile(cell);
    for (const path of map.plan.paths ?? []) for (const tile of path.via) moveTile(tile);
    for (const route of map.plan.routes ?? []) for (const tile of route.via) moveTile(tile);
    for (const tile of map.plan.rests ?? []) move(tile);
    for (const exit of map.plan.exits ?? []) if (exit.at) moveTile(exit.at);
  }
  map.frame = (world.map.frame ?? 1) + 1;
  map.moved = { dx, dy };
  delete map.remap;
  if (earlier.length > 0) map.earlier = earlier;
  else delete map.earlier;
  const pockets = structuredClone(world.pockets);
  for (const pocket of Object.values(pockets)) move(pocket.wake);
  const instances = structuredClone(world.instances);
  for (const instance of Object.values(instances)) move(instance);
  const npcs = structuredClone(world.npcs);
  for (const npc of Object.values(npcs)) if (npc.home) moveTile(npc.home.door);
  return { ...world, tag, map, pockets, instances, npcs };
}
