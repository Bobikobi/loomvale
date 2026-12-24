/**
 * A small plant does not hitch a walk. Met dead centre, the foot of the herb plant took her pace down to a fifth for some frames
 * while she slid round it; now she leans aside half a tile before it and keeps her pace. The foot itself stays closed, and every other foot answers as before.
 */
import { describe, expect, test } from 'vitest';

import { ART_PX, FOOT_RADIUS, type Disc, type Open, Walker, boxFree } from '../src/walking';
import { LIGHT_STEP_MS } from '../src/route-run';

const FIELD: Open = () => true;
/** The herb plant's own foot, art px: with hers it is met 0.2 tile from its middle. */
const HERB = 6.5;
const DIRECTIONS: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Walk `dir` past a foot at (1000, 1000), `offset` to the side of its middle: the lowest pace, the lowest pace along the held way (both shares of the full pace) and how near she came to its edge. */
function past(foot: Omit<Disc, 'x' | 'y'>, dir: readonly [number, number], offset: number, ms = 1000 / 60, open = FIELD) {
  const len = Math.hypot(...dir);
  const [ux, uy] = [dir[0] / len, dir[1] / len];
  const disc: Disc = { x: 1000, y: 1000, ...foot };
  const body = new Walker();
  body.x = disc.x - ux * 100 - uy * offset;
  body.y = disc.y - uy * 100 + ux * offset;
  const full = (ART_PX * ms) / LIGHT_STEP_MS;
  let pace = Infinity;
  let ahead = Infinity;
  let gap = Infinity;
  for (let t = 0; t < 1300; t += ms) {
    const [x, y] = [body.x, body.y];
    body.frame(dir, ms, LIGHT_STEP_MS, open, [disc]);
    pace = Math.min(pace, Math.hypot(body.x - x, body.y - y) / full);
    ahead = Math.min(ahead, ((body.x - x) * ux + (body.y - y) * uy) / full);
    gap = Math.min(gap, Math.hypot(body.x - disc.x, body.y - disc.y) - disc.r - FOOT_RADIUS);
  }
  return { pace, ahead, gap, beyond: (body.x - disc.x) * ux + (body.y - disc.y) * uy };
}

describe('a walk into a small plant', () => {
  test('dead centre: the whole pace is kept, where a plain foot of that size takes it under half', () => {
    const plain = past({ r: HERB }, [1, 0], 0);
    const plant = past({ r: HERB, lean: true }, [1, 0], 0);
    console.info(`a foot of ${HERB} px met dead centre, lowest pace of the full one: plain ${plain.pace.toFixed(2)} (along the held way ${plain.ahead.toFixed(2)}), a small plant ${plant.pace.toFixed(2)} (${plant.ahead.toFixed(2)})`);
    expect(plain.pace).toBeLessThan(0.5);
    expect(plant.pace).toBeGreaterThan(0.99);
    expect(plant.ahead).toBeGreaterThan(0.85);
  });

  test.each([1000 / 30, 1000 / 60, 1000 / 144])('keeps the pace and never enters the foot, from every offset and direction, at frames of %f ms', (ms) => {
    const bad: string[] = [];
    for (const dir of DIRECTIONS) {
      for (let offset = -16; offset <= 16; offset += 0.5) {
        const { pace, ahead, gap, beyond } = past({ r: HERB, lean: true }, dir, offset, ms);
        if (pace < 0.97 || ahead < 0.85 || gap < -1e-6 || beyond < 60) bad.push(`${dir} ${offset}: pace ${pace.toFixed(3)}, ahead ${ahead.toFixed(3)}, gap ${gap.toFixed(3)}, beyond ${beyond.toFixed(0)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('a walk that starts right beside the plant is not swung sideways', () => {
    for (let from = HERB + FOOT_RADIUS + 0.5; from < 32; from += 0.5) {
      const body = new Walker();
      body.x = 1000 - from;
      body.y = 1000;
      body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, FIELD, [{ x: 1000, y: 1000, r: HERB, lean: true }]);
      const dx = body.x - (1000 - from);
      // the first frame goes the held way within 35 degrees, or is the slide's own (from contact, within one frame of it)
      if (from > HERB + FOOT_RADIUS + 3) expect(dx / Math.hypot(dx, body.y - 1000), `from ${from}`).toBeGreaterThan(0.81);
    }
  });

  test('she is not led into the notch between a plant and its neighbour: she gets as far as past a plain foot', () => {
    const short: string[] = [];
    for (const r of [4, 8, 9]) for (let gap = 2; gap <= 14; gap += 1.5) for (let turn = -90; turn <= 90; turn += 10) for (let offset = -12; offset <= 12; offset += 2) {
      const reach = HERB + r + gap;
      const mate: Disc = { x: 1000 + Math.cos((turn * Math.PI) / 180) * reach, y: 1000 + Math.sin((turn * Math.PI) / 180) * reach, r };
      const [plain, plant] = [undefined, true as const].map((lean) => {
        const body = new Walker();
        body.x = 900;
        body.y = 1000 + offset;
        const discs: Disc[] = [{ x: 1000, y: 1000, r: HERB, ...(lean ? { lean } : {}) }, mate];
        for (let i = 0; i < 120; i++) body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, FIELD, discs);
        return body.x;
      });
      if (plain! > 1040 && plant! < 1040) short.push(`r ${r} gap ${gap} turn ${turn} offset ${offset}: ${plant!.toFixed(0)} against ${plain!.toFixed(0)}`);
    }
    expect(short).toEqual([]);
  });

  test('a big foot answers as before: the mark alone changes the walk', () => {
    expect(past({ r: 9 }, [1, 0], 0).pace).toBeLessThan(0.6);
  });

  test('with a wall beside the plant the foot and the wall stay closed, and she does not tremble', () => {
    // the row of tiles below the plant is shut, so the way she would lean to first is not free
    const wall: Open = (_x, y) => y < 16;
    const disc: Disc = { x: 1000, y: 1010, r: HERB, lean: true };
    for (const start of [990, 996, 1002, 1008, 1010, 1014]) {
      const body = new Walker();
      body.x = 900;
      body.y = start;
      if (!boxFree(body.x, body.y, wall, [disc])) continue;
      let turns = 0;
      let last = 0;
      for (let i = 0; i < 90; i++) {
        const y = body.y;
        body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, wall, [disc]);
        expect(boxFree(body.x, body.y, wall, [disc])).toBe(true);
        const dy = body.y - y;
        if (dy * last < -0.05) turns++;
        if (Math.abs(dy) > 0.2) last = dy;
      }
      expect(turns, `from ${start}`).toBeLessThanOrEqual(2);
    }
  });
});
