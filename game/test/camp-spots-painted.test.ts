/**
 * The camp's spots against the painted valley (kernel CAMP_SPOTS): a built chest, shelf or bench stands on its spot's tile, so no spot may lie on
 * a solid of the plate: a wall cell, or a trunk (the scene's `feet` discs, the walk's own trunks). The storage and workshop spots stood on an oak
 * each (12,12 and 16,12; the unbuilt shelf drew over the oak's trunk at noon). Each spot also keeps a free tile beside it to stand on, and the
 * fire's spot stays the centre the others are read round.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { CAMP_SPOTS } from '../../kernel/src/world.js';
import { walkableCell } from '../src/painted-link';
import { ART_PX } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { cells: string[]; feet: [number, number, number][] };
const map = JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8')) as { map: { slots: { kind: string; x: number; y: number }[] } };
const camp = map.map.slots.find((s) => s.kind === 'camp')!;
const ORIGIN = 1; // the game's one-tile ring: scene cell (cx, cy) is world tile (cx + 1, cy + 1), and lower by the rows on top that wait for their paint

/** What stands on a tile of the plate: a wall cell, or a trunk disc touching the tile's square. */
function solidOn(tx: number, ty: number): string[] {
  const cx = tx - ORIGIN;
  const cy = ty - ORIGIN - PAINTED_TOP_ROWS;
  const out: string[] = [];
  if (!walkableCell(scene.cells[cy]?.[cx])) out.push('a wall cell');
  const x0 = cx * ART_PX;
  const y0 = cy * ART_PX;
  for (const [fx, fy, r] of scene.feet) {
    const dx = Math.max(x0 - fx, 0, fx - (x0 + ART_PX));
    const dy = Math.max(y0 - fy, 0, fy - (y0 + ART_PX));
    if (dx * dx + dy * dy < r * r) out.push(`a trunk at ${fx},${fy}`);
  }
  return out;
}

describe("the camp's spots on the painted valley", () => {
  const spots = Object.entries(CAMP_SPOTS).map(([name, [dx, dy]]) => ({ name, x: camp.x + dx, y: camp.y + dy }));

  test('no spot lies on a solid of the plate', () => {
    expect(spots.map((s) => ({ spot: s.name, tile: [s.x, s.y], on: solidOn(s.x, s.y) })).filter((s) => s.on.length > 0)).toEqual([]);
  });

  test('every spot has a free tile beside it to stand on, not another spot', () => {
    const taken = new Set(spots.map((s) => `${s.x},${s.y}`));
    const bare = spots.filter((s) => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !taken.has(`${s.x + dx!},${s.y + dy!}`) && solidOn(s.x + dx!, s.y + dy!).length === 0));
    expect(bare.map((s) => s.name)).toEqual([]);
  });

  test('the test can fail: the old corner spots were on a trunk each', () => {
    expect(solidOn(camp.x, camp.y)).toHaveLength(1);
    expect(solidOn(camp.x + 4, camp.y)).toHaveLength(1);
  });
});
