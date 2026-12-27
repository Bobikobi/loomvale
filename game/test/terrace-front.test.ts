/**
 * The front wall of the east terraces: its line stands 11 px over the drawn base, so that who walks up to it from below stops with the soles at its stones (seen-stops.test.ts holds the 16 px
 * there), and 37,14, the open tile the wall runs through, is stood on below it. Held here: nobody is caught under the wall, and nothing goes through it: no walk crosses it, and a jump only
 * where it climbs a level.
 */
import { type Tile, levelAt } from '@game/kernel';
import { expect, test } from 'vitest';

import named from '../src/body-ground.json';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { ART_PX } from '../src/walking';
import { type Place, WAYS, tileAt, valley, valleyBlocks, valleyLand } from './helpers/valley-jumps';

/** the ground under the wall and over it in four strips, world art px */
const STRIPS = [35.5, 36.5, 37.5, 38.5].map((x) => [x * ART_PX, Math.min(x + 1, 39.6) * ART_PX] as const);
const [Y0, Y1] = [13 * ART_PX, 16.5 * ART_PX];

/** the terrace's rim on its west side and the front wall after it, one line, where a body's own point stands on it, world art px */
const lineOf = (id: string): Place[] => valleyBlocks.lines.find((l) => l.id === id)!.pts.map(([x, y]) => [x + 64, y + 64 * (1 + PAINTED_TOP_ROWS) - 32]);
const wall = [...lineOf('terr-rim').slice(1).reverse(), ...lineOf('terr-front')];
/** the side of a line a place lies on; one on the line itself counts with one side, so a way through a corner of the wall is over it once */
const turn = (p: Place, q: Place, r: Place): number => ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0 ? 1 : -1);
/** whether the two places lie on the two sides of the wall: a way that goes over it and back has not crossed */
const over = (p: Place, q: Place): boolean => wall.slice(1).filter((to, i) => turn(p, q, wall[i]!) !== turn(p, q, to) && turn(wall[i]!, to, p) !== turn(wall[i]!, to, q)).length % 2 === 1;
const isCut = (t: Tile): boolean => named.cut.some(([x, y]) => x === t[0] && y === t[1]);
/** a place on a tile's own ground: the middle, and near the upper side of a tile the wall runs through, which is a tile of the terrace */
const own = (t: Tile): Place => [(t[0] + 0.5) * ART_PX, isCut(t) ? t[1] * ART_PX + 4 : (t[1] + 0.5) * ART_PX];

/** Every place on a grid round the wall, walked the eight ways and jumped from: what goes over the wall, and where a body walks on no way. */
function round(land: ReturnType<typeof valleyLand>, x0: number, x1: number) {
  const [crossed, caught]: [string[], string[]] = [[], []];
  let [places, landings, climbed] = [0, 0, 0];
  for (let x = x0; x < x1; x += 8) for (let y = Y0; y < Y1; y += 8) {
    if (!land.free(x, y)) continue;
    places++;
    let walks = false;
    for (const way of WAYS) {
      const path = land.held(x, y, way, 30);
      path.reduce<Place>((at, to) => { if (over(at, to)) crossed.push(`walked over at ${to.map(Math.round)}`); return to; }, [x, y]);
      const [ex, ey] = path.at(-1)!;
      walks ||= Math.hypot(ex - x, ey - y) > 24;
    }
    if (!walks) caught.push(`${x},${y}`);
    // of a tile the wall runs through, the tiles told on her own side
    for (const told of land.toldAt(x, y)) if (!over([x, y], own(told))) for (const { to } of land.jumps(x, y, told)) {
      landings++;
      // up onto the terrace and down from it is the jump's own way (a level is one jump); then she stands on the side of the tile she is told on
      const levels = levelAt(valley.map, ...told) !== levelAt(valley.map, ...tileAt(...to));
      if (over(to, own(tileAt(...to))) || (over([x, y], to) && !levels)) crossed.push(`jumped from ${x},${y} (told on ${told}) to ${to.map(Math.round)}`);
      else if (levels) climbed++;
    }
  }
  return { places, landings, climbed, crossed, caught };
}

const today = valleyLand();

test.each(STRIPS)('round the front wall, %i to %i: nobody is caught, no walk crosses the wall, and a jump comes down on its own tile\'s side', (x0, x1) => {
  const now = round(today, x0, x1);
  console.log(`${now.places} places, ${now.landings} landings, ${now.climbed} of them up or down a level`);
  expect(now.crossed.slice(0, 12), `${now.crossed.length} crossings`).toEqual([]);
  expect(now.caught).toEqual([]);
  expect(now.landings).toBeGreaterThan(300);
});

test('37,14, the tile the wall runs through, is stood on below the wall and on the ledge above it, and a held key leads away from every place there', () => {
  const [above, below]: [Place[], Place[]] = [[], []];
  for (let x = 37 * ART_PX + 2; x < 38 * ART_PX; x += 4) for (let y = 14 * ART_PX + 1; y < 15 * ART_PX; y += 2) if (today.free(x, y)) (over([x, y], own([37, 14])) ? below : above).push([x, y]);
  console.log(`${below.length} places below the wall, ${above.length} above it`);
  expect(below.length).toBeGreaterThan(0);
  expect(above.length).toBeGreaterThan(0);
  const away = ([x, y]: Place, far: number): boolean => WAYS.some((way) => { const [ex, ey] = today.held(x, y, way, 30).at(-1)!; return Math.hypot(ex - x, ey - y) > far; });
  // on the ledge the jump leads away as well (two-heights.test.ts)
  expect(below.filter((at) => !away(at, 48))).toEqual([]);
  expect(above.filter((at) => !away(at, 24))).toEqual([]);
});

test('with the wall\'s line off the land she goes through it: the case can fail', () => {
  const without = valleyLand({ ...valleyBlocks, lines: valleyBlocks.lines.filter((l) => l.id !== 'terr-front') }, today.ground);
  expect(round(without, ...STRIPS[1]!).crossed.length).toBeGreaterThan(0);
});
