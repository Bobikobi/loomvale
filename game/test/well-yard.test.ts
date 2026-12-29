/**
 * The well's yard on the painted valley: the ring, the barrel and the rail are painted into the ground, so nothing but a line in `valley-v1.blocks.json` stops a body there. Held here is
 * where her DRAWN soles come to rest, 12 px under the feet that stop: never in the ring, and never on the rail, from inside or from the road.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { walkableCell } from '../src/painted-link';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, SOLE_DRAWN, Walker, boxFree, trunkDiscsOf } from '../src/walking';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, '..', ...p), 'utf8')) as T;
const scene = read<{ cells: string[]; feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
/** the rail is several lines, one for each piece it is drawn in */
const inYard = (id: string): boolean => id === 'well-ring' || id === 'well-barrel' || id.startsWith('well-fence');
const land = (lines: BlocksFile['lines']): Disc[] => trunkDiscsOf([...scene.feet, ...blockFeet({ ...blocks, lines })], 1, 1);
const now = land(blocks.lines);
const bare = land(blocks.lines.filter((l) => !inYard(l.id)));
const open: Open = (x, y) => walkableCell(scene.cells[y - 1]?.[x - 1]);
type P = [number, number];
/** her body's point for soles drawn at scene px (x, y) */
const body = ([x, y]: P): P => [x + ART_PX, y - SOLE_DRAWN + ART_PX];

/** The soles' places a body reaches from the oak's side, on a 2 px grid round the yard. */
function reached(discs: readonly Disc[]): P[] {
  const near = discs.filter((d) => d.x > 1800 && d.x < 2140 && d.y > 1130 && d.y < 1420);
  const seen = new Map<string, P>();
  const stack: P[] = [[1840, 1260]];
  while (stack.length) {
    const p = stack.pop()!;
    const [x, y] = p;
    if (seen.has(`${p}`) || x < 1800 || x > 2040 || y < 1170 || y > 1340 || !boxFree(...body(p), open, near)) continue;
    seen.set(`${p}`, p);
    stack.push([x + 2, y], [x - 2, y], [x, y + 2], [x, y - 2]);
  }
  return [...seen.values()];
}
/** the ring's foot on the ground, read by eye from its drawn outline */
const inRing = ([x, y]: P): boolean => ((x - 1900) / 19) ** 2 + ((y - 1250) / 12) ** 2 < 1;
const inBarrel = ([x, y]: P): boolean => x > 1969 && x < 1992 && y > 1287 && y < 1298;
/** the ground under the rail's posts, from the west end round to the south one */
const RAIL: P[] = [[1849, 1229], [1859, 1229], [1874, 1217], [1901, 1200], [1918, 1214], [1942, 1228], [1967, 1241], [1987, 1256], [1963, 1270], [1941, 1282], [1916, 1294]];
/** on the drawn rail: less than 8 px above the ground of its posts */
const onRail = ([x, y]: P): boolean => RAIL.slice(1).some((b, i) => {
  const a = RAIL[i]!;
  if (x < Math.min(a[0], b[0]) || x > Math.max(a[0], b[0])) return false;
  const row = a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  return y > row - 8 && y < row;
});

describe('the well’s yard stops her drawn soles', () => {
  const was = reached(bare);
  const is = reached(now);

  test.each([['the ring', inRing], ['the barrel', inBarrel], ['the rail', onRail]] as const)('no sole stands in %s, and without the yard’s lines it does', (_what, inside) => {
    expect(was.filter(inside).length).toBeGreaterThan(20);
    expect(is.filter(inside)).toEqual([]);
  });

  test('the ground between the well and the rail is still hers', () => {
    expect(is.filter(([x, y]) => x > 1925 && x < 1960 && y > 1235 && y < 1262).length).toBeGreaterThan(100);
  });

  test.each([1250, 1258, 1266])('east from the oak with her soles on row %i: she goes round the ring, not through it', (row) => {
    const walk = (discs: readonly Disc[]): P[] => {
      const w = new Walker();
      [w.x, w.y] = body([1840, row]);
      const trail: P[] = [];
      for (let f = 0; f < 90; f++) {
        w.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, open, discs);
        trail.push([w.x - ART_PX, w.y + SOLE_DRAWN - ART_PX]);
      }
      return trail;
    };
    if (row < 1262) expect(walk(bare).some(inRing)).toBe(true);
    const trail = walk(now);
    expect(trail.filter(inRing)).toEqual([]);
    expect(trail.at(-1)![0], 'she is not caught at it').toBeGreaterThan(1930);
  });
});
