/**
 * The route the e2e walker takes round what holds her feet (`boxRoute`) must leave a pinch the walker itself leaves.
 *
 * The painted valley's wolf ring (stealth e2e, red since v0.1.19): a kit foot (816,1440 r8) and a trunk (843,1449 r9) stand 11.5 px apart,
 * closer than her 12.5 px foot, so together they are a wall; the walker steered at the tile below slides along it into the notch's apex
 * (830.2,1440.7), where she touches both. From there the only moves that gain ground lie in a 30 degree wedge that holds none of the eight
 * directions the route searches on its grid, so `boxRoute` said "no route" while the walker slides out and a way round exists.
 */
import { describe, expect, test } from 'vitest';

import { STEP_MS } from '../src/config';
import { ART_PX, FOOT_RADIUS, type Disc, type Open, Walker, boxFree, boxRoute } from '../src/walking';

const KIT: Disc = { x: 816, y: 1440, r: 8 };
const TRUNK: Disc = { x: 843, y: 1449, r: 9 };
/** The lane round the pinch: tiles 11 to 15, rows 21 to 24 are open. */
const open: Open = (x, y) => x >= 11 && x <= 15 && y >= 21 && y <= 24;
const goal = { tile: [13, 23] as [number, number] };

/** The point on the notch's north side that touches both discs: the circles of radius r + foot round each centre meet there. */
function apex(): [number, number] {
  const ra = KIT.r + FOOT_RADIUS;
  const rb = TRUNK.r + FOOT_RADIUS;
  const d = Math.hypot(TRUNK.x - KIT.x, TRUNK.y - KIT.y);
  const a = (ra * ra - rb * rb + d * d) / (2 * d);
  const h = Math.sqrt(ra * ra - a * a);
  const mx = KIT.x + (a * (TRUNK.x - KIT.x)) / d;
  const my = KIT.y + (a * (TRUNK.y - KIT.y)) / d;
  return [mx + (h * (TRUNK.y - KIT.y)) / d, my - (h * (TRUNK.x - KIT.x)) / d];
}

describe('a route from a pinch between two feet', () => {
  test('the two feet are a wall: closer than her foot is wide', () => {
    expect(Math.hypot(TRUNK.x - KIT.x, TRUNK.y - KIT.y) - KIT.r - TRUNK.r).toBeLessThan(2 * FOOT_RADIUS);
  });

  test('the walker steered north from the apex walks out of the notch', () => {
    const [x, y] = apex();
    const w = new Walker();
    w.x = x;
    w.y = y;
    for (let t = 0; t < 600; t += 16) w.frame([0, -1], 16, STEP_MS, open, [KIT, TRUNK]);
    expect(y - w.y).toBeGreaterThan(20);
  });

  test.each([[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.5, 0.5], [-0.5, -0.5]])('a route to the tile below exists from the apex moved by %f,%f, and the walker walks it to the tile', (dx, dy) => {
    const [x, y] = apex();
    const route = boxRoute([x + dx, y + dy], goal, open, [KIT, TRUNK], 4);
    expect(route, `no route from ${x + dx},${y + dy}`).toBeDefined();
    const last = route![route!.length - 1]!;
    expect([Math.floor(last.x / ART_PX), Math.floor(last.y / ART_PX)]).toEqual(goal.tile);
    // the e2e's walk (`detour`): hold each leg's direction until the feet are DETOUR_CLOSE from its end along it; the walker slides where a foot is in the way
    const w = new Walker();
    w.x = x + dx;
    w.y = y + dy;
    let ms = 0;
    for (const leg of route!) {
      const [hx, hy] = leg.dir;
      for (; ms < 20_000; ms += 16) {
        const left = ((leg.x - w.x) * hx + (leg.y - w.y) * hy) / (hx !== 0 && hy !== 0 ? 2 : 1);
        if (left <= 2.5) break;
        w.frame([hx, hy], 16, STEP_MS, open, [KIT, TRUNK]);
      }
    }
    expect(ms, 'the walk did not end in 20 s').toBeLessThan(20_000);
    expect(Math.hypot(w.x - last.x, w.y - last.y)).toBeLessThan(6);
    expect(boxFree(w.x, w.y, open, [KIT, TRUNK])).toBe(true);
  });

  test('a goal tile that is closed has no route', () => {
    const closed: Open = (x, y) => open(x, y, [x, y]) && !(x === goal.tile[0] && y === goal.tile[1]);
    const [x, y] = apex();
    expect(boxRoute([x, y], goal, closed, [KIT, TRUNK], 4)).toBeUndefined();
  });

  test('a wall of feet across the lane below the notch leaves no route: the escape makes none through it', () => {
    const [x, y] = apex();
    // the goal tile is open, and a row of round feet (each 14 px from the next, closer than her foot) runs across the whole lane between it and the notch
    const wall: Disc[] = Array.from({ length: 24 }, (_, i) => ({ x: 704 + i * 14, y: 1480, r: 9 }));
    expect(boxRoute([x, y], goal, open, [KIT, TRUNK, ...wall], 4)).toBeUndefined();
    // the same lane without the wall has the route
    expect(boxRoute([x, y], goal, open, [KIT, TRUNK], 4)).toBeDefined();
  });
});
