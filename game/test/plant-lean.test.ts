/**
 * A small plant does not hitch a walk. Met dead centre, the foot of the herb plant took her pace down to a fifth for some frames
 * while she slid round it; now she leans aside half a tile before it and keeps her pace. The foot itself stays closed, and every other foot answers as before.
 */
import { describe, expect, test } from 'vitest';

import { ART_PX, FOOT_RADIUS, type Disc, type Open, Walker, boxFree } from '../src/walking';
import { LIGHT_STEP_MS } from '../src/route-run';

const FIELD: Open = () => true;
/** The herb plant's own foot, half its width in art px: a row of small circles on one line (kit-feet.ts `groundDiscs`). */
const HERB = 7;
const RIM = 0.1;
/** The herb plant's foot with its middle at (x, y); `lean`: with the mark kit-feet gives it. */
function plant(x: number, y: number, lean: boolean): Disc[] {
  const half = HERB - RIM;
  return Array.from({ length: 5 }, (_, i) => ({ x: x - half + (i * half) / 2, y, r: RIM, ...(lean && i === 0 ? { lean: x + half } : {}) }));
}
const DIRECTIONS: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Walk `dir` past a foot with its middle at (1000, 1000), `offset` to the side of its middle: the lowest pace, the lowest pace along the held way (both shares of the full pace) and how near she came to its edge. */
function past(foot: readonly Disc[], dir: readonly [number, number], offset: number, ms = 1000 / 60, open = FIELD) {
  const len = Math.hypot(...dir);
  const [ux, uy] = [dir[0] / len, dir[1] / len];
  const body = new Walker();
  body.x = 1000 - ux * 100 - uy * offset;
  body.y = 1000 - uy * 100 + ux * offset;
  const full = (ART_PX * ms) / LIGHT_STEP_MS;
  let pace = Infinity;
  let ahead = Infinity;
  let gap = Infinity;
  for (let t = 0; t < 1300; t += ms) {
    const [x, y] = [body.x, body.y];
    body.frame(dir, ms, LIGHT_STEP_MS, open, foot);
    pace = Math.min(pace, Math.hypot(body.x - x, body.y - y) / full);
    ahead = Math.min(ahead, ((body.x - x) * ux + (body.y - y) * uy) / full);
    gap = Math.min(gap, ...foot.map((d) => Math.hypot(body.x - d.x, body.y - d.y) - d.r - FOOT_RADIUS));
  }
  return { pace, ahead, gap, beyond: (body.x - 1000) * ux + (body.y - 1000) * uy };
}

describe('a walk into a small plant', () => {
  test.each([[1, 0], [0, 1], [0, -1], [1, 1]] as const)('dead centre, toward %f,%f: the whole pace is kept, where the same foot unmarked takes it well under', (...dir) => {
    const plain = past(plant(1000, 1000, false), dir, 0);
    const leant = past(plant(1000, 1000, true), dir, 0);
    console.info(`toward ${dir}, dead centre, lowest pace of the full one: plain ${plain.pace.toFixed(2)} (along the held way ${plain.ahead.toFixed(2)}, beyond ${plain.beyond.toFixed(0)}), a small plant ${leant.pace.toFixed(2)} (${leant.ahead.toFixed(2)}, ${leant.beyond.toFixed(0)})`);
    // the slide round an unmarked foot keeps the held way since, and at a slant takes her to 0.71 of the pace
    expect(plain.pace).toBeLessThan(0.75);
    expect(leant.pace).toBeGreaterThan(0.99);
    expect(leant.ahead).toBeGreaterThan(0.85);
  });

  test.each([1000 / 30, 1000 / 60, 1000 / 144])('keeps the pace and never enters the foot, from every offset and direction, at frames of %f ms', (ms) => {
    const bad: string[] = [];
    for (const dir of DIRECTIONS) {
      for (let offset = -16; offset <= 16; offset += 0.5) {
        const { pace, ahead, gap, beyond } = past(plant(1000, 1000, true), dir, offset, ms);
        if (pace < 0.97 || ahead < 0.85 || gap < -1e-6 || beyond < 60) bad.push(`${dir} ${offset}: pace ${pace.toFixed(3)}, ahead ${ahead.toFixed(3)}, gap ${gap.toFixed(3)}, beyond ${beyond.toFixed(0)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('a walk that starts right beside the plant is not swung sideways', () => {
    for (let from = HERB + FOOT_RADIUS + 0.5; from < 40; from += 0.5) {
      const body = new Walker();
      body.x = 1000 - from;
      body.y = 1000;
      body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, FIELD, plant(1000, 1000, true));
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
      const [plain, leant] = [false, true].map((lean) => {
        const body = new Walker();
        body.x = 900;
        body.y = 1000 + offset;
        const discs = [...plant(1000, 1000, lean), mate];
        for (let i = 0; i < 120; i++) body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, FIELD, discs);
        return body.x;
      });
      if (plain! > 1040 && leant! < 1040) short.push(`r ${r} gap ${gap} turn ${turn} offset ${offset}: ${leant!.toFixed(0)} against ${plain!.toFixed(0)}`);
    }
    expect(short).toEqual([]);
  });

  test('straight up or down into the row she gets past from any start, also from right at it, and never back and forth', () => {
    const bad: string[] = [];
    for (const uy of [1, -1]) for (const from of [6.86, 8, 12, 18, 20.5, 24, 40]) for (let offset = -13; offset <= 13; offset += 0.5) {
      const foot = plant(1000, 1000, true);
      const body = new Walker();
      body.x = 1000 + offset;
      body.y = 1000 - uy * from;
      let turns = 0;
      let last = 0;
      for (let i = 0; i < 90; i++) {
        const { x } = body;
        body.frame([0, uy], 1000 / 60, LIGHT_STEP_MS, FIELD, foot);
        if ((body.x - x) * last < -0.05) turns++;
        if (Math.abs(body.x - x) > 0.2) last = body.x - x;
      }
      if ((body.y - 1000) * uy < 40 || turns > 0) bad.push(`${uy} from ${from} offset ${offset}: ${((body.y - 1000) * uy).toFixed(0)}, ${turns} turns`);
    }
    expect(bad).toEqual([]);
  });

  test('with a neighbour close on one side she goes past on the other, whichever side it is', () => {
    for (const uy of [1, -1]) for (const beside of [-24, -20, 20, 24]) {
      const body = new Walker();
      body.x = 1000;
      body.y = 1000 - uy * 100;
      const discs = [...plant(1000, 1000, true), { x: 1000 + beside, y: 1000, r: 5 }];
      for (let i = 0; i < 90; i++) body.frame([0, uy], 1000 / 60, LIGHT_STEP_MS, FIELD, discs);
      expect((body.y - 1000) * uy, `toward ${uy}, neighbour at ${beside}`).toBeGreaterThan(40);
    }
  });

  test('a big foot without the mark is slid round, not leant past', () => {
    expect(past([{ x: 1000, y: 1000, r: 9 }], [1, 0], 0).pace).toBeLessThan(0.6);
  });

  test('with a wall beside the plant the foot and the wall stay closed, and she does not tremble', () => {
    // the row of tiles below the plant is shut, so the way she would lean to first is not free
    const wall: Open = (_x, y) => y < 16;
    const foot = plant(1000, 1010, true);
    for (const start of [990, 996, 1002, 1008, 1010, 1014]) {
      const body = new Walker();
      body.x = 900;
      body.y = start;
      if (!boxFree(body.x, body.y, wall, foot)) continue;
      let turns = 0;
      let last = 0;
      for (let i = 0; i < 90; i++) {
        const y = body.y;
        body.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, wall, foot);
        expect(boxFree(body.x, body.y, wall, foot)).toBe(true);
        const dy = body.y - y;
        if (dy * last < -0.05) turns++;
        if (Math.abs(dy) > 0.2) last = dy;
      }
      expect(turns, `from ${start}`).toBeLessThanOrEqual(2);
    }
  });
});
