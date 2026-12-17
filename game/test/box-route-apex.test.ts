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

  test.each([[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.5, 0.5], [-0.5, -0.5]])('a route to the tile below exists from the apex moved by %f,%f', (dx, dy) => {
    const [x, y] = apex();
    const from: [number, number] = [x + dx, y + dy];
    const route = boxRoute(from, goal, open, [KIT, TRUNK], 4);
    expect(route, `no route from ${from.join(',')}`).toBeDefined();
    const last = route![route!.length - 1]!;
    expect([Math.floor(last.x / ART_PX), Math.floor(last.y / ART_PX)]).toEqual(goal.tile);
    // every point of the way is a place the box may stand, corner to corner
    let at: [number, number] = from;
    for (const leg of route!) {
      const n = Math.max(1, Math.ceil(Math.hypot(leg.x - at[0], leg.y - at[1]) / 2));
      for (let i = 1; i <= n; i++) {
        const px = at[0] + ((leg.x - at[0]) * i) / n;
        const py = at[1] + ((leg.y - at[1]) * i) / n;
        expect(boxFree(px, py, open, [KIT, TRUNK]), `${px.toFixed(1)},${py.toFixed(1)} is not a place to stand`).toBe(true);
      }
      at = [leg.x, leg.y];
    }
  });

  test('a lane the notch closes on both sides still has no route', () => {
    const shut: Open = (x, y) => x >= 12 && x <= 13 && y >= 21 && y <= 24 && !(x === 13 && y === 21);
    const [x, y] = apex();
    expect(boxRoute([x, y], goal, shut, [KIT, TRUNK, { x: 800, y: 1400, r: 9 }, { x: 836, y: 1400, r: 9 }], 4)).toBeUndefined();
  });
});
