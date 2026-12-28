/** The areas of the land a sound can belong to, read off the map's own ground tags: the ones the music and the steps go by, so no second list of borders exists. */
export type Area = 'wood' | 'meadow' | 'shore' | 'ruins' | 'town';

/** A path belongs to the ground it runs through, so it has no row; any other ground without one has no singers. */
const AREA_OF: Readonly<Record<string, Area>> = { grove: 'wood', meadow: 'meadow', riverbank: 'shore', water: 'shore', ruin: 'ruins', town: 'town' };
const BESIDE = [[0, 0], [0, 1], [1, 0], [0, -1], [-1, 0]] as const;

/** The area of the tile a tree stands on, `tag` the ground tag of a tile; on a path, the area beside it. */
export function areaAt(tag: (x: number, y: number) => string | undefined, x: number, y: number): Area | undefined {
  for (const [dx, dy] of BESIDE) {
    const own = tag(x + dx, y + dy);
    if (own !== 'path') return AREA_OF[own ?? ''];
  }
  return undefined;
}
