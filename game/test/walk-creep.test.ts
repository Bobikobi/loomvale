/**
 * Her legs and the ground agree while she slides along a face she meets almost square (walking.ts, rule 4 of `slidePiece`). The walk's pose turns by the distance walked, so a body that
 * inches along such a face held one pose for up to a second and more. Now she goes along it at half her pace where it ends near, and stands where it does not.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { type ClipSprites, WALK_POSE_STRETCH, clipFor } from '../src/clips';
import { BODY_ART_PX } from '../src/contact';
import type { Dir } from '../src/input';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { walkableCell } from '../src/painted-link';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, Walker, trunkDiscsOf } from '../src/walking';

const HERE = dirname(fileURLToPath(import.meta.url));
const DT = 1000 / 60;
const PACE = (ART_PX * DT) / LIGHT_STEP_MS;
/** The longest one pose may stay on the screen while she moves, frames. */
const LONGEST_POSE = 12;
const FIELD: Open = () => true;
type P = readonly [number, number];

const sprites = loadBundle().sprites as ClipSprites;
/** The number of the pose shown at a distance walked, as `gaitPose` turns it at the size a person is drawn on a painted land. */
const poseAt = (dir: Dir, walked: number): number => Math.floor(walked / (clipFor(sprites, 'jog', 'core/human', dir)!.poseTravel! * WALK_POSE_STRETCH * BODY_ART_PX));

interface Frame { x: number; y: number; step: number; pose: number }
function hold(w: Walker, dir: P, frames: number, open: Open, discs: readonly Disc[], look: Dir): Frame[] {
  return Array.from({ length: frames }, () => {
    const [x, y] = [w.x, w.y];
    w.frame(dir, DT, LIGHT_STEP_MS, open, discs);
    return { x: w.x, y: w.y, step: Math.hypot(w.x - x, w.y - y), pose: poseAt(look, w.walked) };
  });
}
const at = (x: number, y: number): Walker => {
  const w = new Walker();
  w.x = x;
  w.y = y;
  return w;
};
/** The longest run of frames in which she moves and one pose stays. */
function longestPose(rows: readonly Frame[]): number {
  let [longest, run, last] = [0, 0, -1];
  for (const r of rows) {
    run = r.step === 0 ? 0 : r.pose === last ? run + 1 : 1;
    last = r.pose;
    longest = Math.max(longest, run);
  }
  return longest;
}

describe('a fence met almost square, held up', () => {
  /** Posts 4 px apart in a row through (500, 500), its right end `right` px on and its left end far away, rising to the right by `lean` degrees: her slide goes right. */
  const fence = (lean: number, right: number): Disc[] => Array.from({ length: Math.round((right + 240) / 4) + 1 }, (_, i) => {
    const along = right - 4 * i;
    return { x: 500 + along * Math.cos((lean * Math.PI) / 180), y: 500 - along * Math.sin((lean * Math.PI) / 180), r: 4 };
  });

  test.each([1, 3, 8, 15])('leaning %i degrees with its end near: she goes along at half the pace or more, and past it', (lean) => {
    const rows = hold(at(500, 540), [0, -1], 90, FIELD, fence(lean, 16), 'up');
    const met = rows.findIndex((r) => r.step < 0.9 * PACE);
    expect(met).toBeGreaterThan(0);
    // the frame that meets the fence is part way there and part along it
    for (const r of rows.slice(met + 1)) expect(r.step).toBeGreaterThanOrEqual(0.49 * PACE);
    expect(longestPose(rows)).toBeLessThanOrEqual(LONGEST_POSE);
    expect(rows.at(-1)!.y).toBeLessThan(450);
  });

  test.each([1, 3, 8, 15])('leaning %i degrees and long: she stands, does not stir, and walks on the frame the key leans away', (lean) => {
    const w = at(500, 540);
    const rows = hold(w, [0, -1], 300, FIELD, fence(lean, 240), 'up');
    const stand = rows.findIndex((r) => r.step === 0);
    expect(stand).toBeGreaterThan(0);
    expect(stand).toBeLessThan(14);
    expect(rows.slice(stand).every((r) => r.step === 0)).toBe(true);
    expect(w.moving).toBe(false);
    expect(hold(w, [1, -1], 1, FIELD, fence(lean, 240), 'up')[0]!.step).toBeGreaterThan(0.6 * PACE);
  });

  test('a stand ends when the fence opens beside her', () => {
    const w = at(500, 540);
    const long = fence(3, 240);
    expect(hold(w, [0, -1], 60, FIELD, long, 'up').at(-1)!.step).toBe(0);
    const opened = long.filter((d) => d.x < 510);
    expect(hold(w, [0, -1], 60, FIELD, opened, 'up').at(-1)!.y).toBeLessThan(450);
  });

  test('a stick that turns slowly past the square to the other side takes her round the other end', () => {
    // a short level fence, 10 px to the left of her and 34 to the right: she starts to the right, and the stick turns a degree a frame to 14 degrees left
    const w = at(500, 540);
    const short = Array.from({ length: 12 }, (_, i): Disc => ({ x: 490 + 4 * i, y: 500, r: 4 }));
    let still = 0;
    let right = 0;
    for (let i = 0; i < 160; i++) {
      const lean = ((8 - Math.min(22, Math.max(0, i - 8))) * Math.PI) / 180;
      const y = w.y;
      w.frame([Math.sin(lean), -Math.cos(lean)], DT, LIGHT_STEP_MS, FIELD, short);
      if (w.y > 460 && !w.moving) still++;
      if (y > 460) right = Math.max(right, w.x);
    }
    expect(right).toBeGreaterThan(505);
    expect(w.y).toBeLessThan(450);
    expect(still).toBeLessThan(15);
  });

  test('a stick that drifts a little about the fence does not make her start and stop', () => {
    // the slide's share of the pace swings between 0.30 and 0.34, about the bar of a creep
    const w = at(500, 540);
    const long = fence(8, 240);
    let [starts, moving] = [0, true];
    for (let i = 0; i < 240; i++) {
      const lean = ((10.65 + 1.2 * Math.sin(i / 5)) * Math.PI) / 180;
      w.frame([Math.sin(lean), -Math.cos(lean)], DT, LIGHT_STEP_MS, FIELD, long);
      if (w.moving && !moving) starts++;
      moving = w.moving;
    }
    expect(starts).toBeLessThanOrEqual(1);
  });
});

describe("the painted valley's walks that held one pose", () => {
  const land = join(HERE, '..', 'public', 'painted', 'valley-v1');
  const scene = JSON.parse(readFileSync(join(land, 'scene.json'), 'utf8')) as { cells: string[]; feet: [number, number, number][] };
  const blocks = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
  const open: Open = (x, y) => walkableCell(scene.cells[y - 1]?.[x - 1]);
  const discs = trunkDiscsOf([...scene.feet, ...blockFeet(blocks)], 1, 1);

  // before: 62, 19 and 19 frames in the recorded takes of the first three
  test.each([
    ['left', 2272, 1504, -1, 0, 560], ['up', 1248, 1632, 0, -1, 130], ['left', 2144, 1632, -1, 0, 330],
    ['up', 1440, 1056, 0, -1, 200], ['left', 2272, 1760, -1, 0, 300], ['left', 1440, 736, -1, 0, 200], ['up', 1888, 1056, -1, -1, 200],
  ] as const)('held %s from %i,%i: no pose stays longer than the bar', (look, x, y, dx, dy, frames) => {
    expect(longestPose(hold(at(x, y), [dx, dy], frames, open, discs, look))).toBeLessThanOrEqual(LONGEST_POSE);
  });
});
