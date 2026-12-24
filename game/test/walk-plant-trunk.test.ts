/**
 * A small plant beside a trunk on her way: the lean past the plant (leanAside) and the way kept round the trunk's foot
 * work together. A lean turns one piece of a frame and is no new steer, so the kept way stays; the kept way never takes
 * her into the plant's foot.
 */
import { describe, expect, test } from 'vitest';

import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, FOOT_RADIUS, type Open, Walker } from '../src/walking';

const FIELD: Open = () => true;
/** The herb plant's foot, half its width in art px: a row of small circles with the lean mark kit-feet gives the first. */
const HERB = 7;
const RIM = 0.1;
function plant(x: number, y: number): Disc[] {
  const half = HERB - RIM;
  return Array.from({ length: 5 }, (_, i) => ({ x: x - half + (i * half) / 2, y, r: RIM, ...(i === 0 ? { lean: x + half } : {}) }));
}

describe('a small plant beside a trunk', () => {
  // 4 px between the two: the trunk's kept way is what carries her; 10 px: the plant's lean is
  test.each([[135, 4], [225, 4], [135, 10], [225, 10]])('plant at %i degrees, %i px off the trunk: from every offset she gets past, never back and forth, outside both feet', (turn, apart) => {
    const trunk: Disc = { x: 1000, y: 1000, r: 9 };
    const reach = HERB + trunk.r + apart;
    const discs = [trunk, ...plant(1000 + Math.cos((turn * Math.PI) / 180) * reach, 1000 + Math.sin((turn * Math.PI) / 180) * reach)];
    const bad: string[] = [];
    for (let offset = -14; offset <= 14; offset++) {
      const body = new Walker();
      body.x = 910;
      body.y = 1000 + offset;
      let turns = 0;
      let last = 0;
      let gap = Infinity;
      for (let i = 0; i < 100; i++) {
        const y = body.y;
        body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, FIELD, discs);
        const across = body.y - y;
        if (across * last < -0.0025) turns++;
        if (Math.abs(across) > 0.2) last = across;
        gap = Math.min(gap, ...discs.map((d) => Math.hypot(body.x - d.x, body.y - d.y) - d.r - FOOT_RADIUS));
      }
      if (body.x <= 1040 || turns > 0 || gap < -1e-6) bad.push(`offset ${offset}: x ${body.x.toFixed(0)}, ${turns} turns, gap ${gap.toFixed(3)}`);
    }
    expect(bad).toEqual([]);
  });
});
