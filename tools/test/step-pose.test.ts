/** The calm walk of the small figures: which drawing is held for a second frame, and how far the standing foot slides by it, read off the sheets with the clip gate's own reader. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { readCells, readSteps } from '../src/clip-gate-steps';
import { REPO_ROOT } from '../src/load';
import { type StepSeen, stepPose } from '../../game/src/clips';
import { FIGURES, SHEETS } from '../../game/src/small-figure';

const { frames, travel_mpx, stance } = SHEETS.walk2;
const TRAVEL = travel_mpx! / 3000;
/** art px a second of the calm walk: a tile of 64 in 520 ms */
const PACE = 64 / 0.52;
const WHO = Object.keys(FIGURES) as (keyof typeof FIGURES)[];
/** where in a drawing the walk's first frame falls: a take starts anywhere, and with no mend that alone decided its reading */
const STARTS = Array.from({ length: 16 }, (_, i) => ((i + 0.01) / 16) * TRAVEL);

const byWay = (walked: number): number => Math.floor(walked / TRAVEL) % frames;
function shown(ways: readonly number[], mend: boolean): number[] {
  let seen: StepSeen | undefined;
  return ways.map((walked) => {
    if (!mend) return byWay(walked);
    const next = stepPose(seen, 'walk', stance!, TRAVEL, frames, walked);
    seen = next.seen;
    return next.frame;
  });
}
const waysOf = (fps: number, from: number, seconds = 4): number[] => Array.from({ length: fps * seconds }, (_, i) => from + (i * PACE) / fps);

/** The sheet's drawings in one row, as the reader wants them. */
function cellsOf(who: (typeof WHO)[number]): ReturnType<typeof readCells> {
  const { cell } = FIGURES[who];
  const src = PNG.sync.read(readFileSync(resolve(REPO_ROOT, `game/public/small/${who}/walk2-side.png`)));
  const row = new PNG({ width: cell * frames, height: cell });
  for (let i = 0; i < frames; i++) PNG.bitblt(src, row, (i % 12) * cell, Math.floor(i / 12) * cell, cell, cell, i * cell, 0);
  return readCells(row, cell);
}

/** The slide of a standing foot, art px, the median of a take, at every start: the least and the most. */
function slides(who: (typeof WHO)[number], fps: number, mend: boolean): { least: number; most: number; worst: number; rode: number } {
  const cells = cellsOf(who);
  const { cell } = FIGURES[who];
  const reads = STARTS.map((from) => {
    const ways = waysOf(fps, from);
    const rows = shown(ways, mend).map((frame, i) => ({ tex: 'human_slow_walk_left', frame: String(frame), flip: false, x: (4000 - ways[i]!) / 4, y: 0, dw: cell / 12, ox: 0.5, bpx: 4000 - ways[i]!, bpy: 0, speed: PACE, moving: true, take: 0 }));
    const { slid, held, step } = readSteps(rows, cells, 2);
    return { median: slid.median * step, worst: slid.worst * step, rode: held.worst * step };
  });
  return { least: Math.min(...reads.map((r) => r.median)), most: Math.max(...reads.map((r) => r.median)), worst: Math.max(...reads.map((r) => r.worst)), rode: Math.max(...reads.map((r) => r.rode)) };
}

describe('the held drawing of the calm walk', () => {
  it.each(WHO)('%s: every drawing of the sheet with a foot on the ground is named as standing', (who) => {
    const named = stance!.lands.flatMap((land) => Array.from({ length: stance!.poses }, (_, i) => land + i));
    const planted = cellsOf(who).flatMap((c, i) => (c.planted ? [i] : []));
    expect(planted.length).toBeGreaterThan(7);
    for (const i of planted) expect(named, `drawing ${i}`).toContain(i);
  });

  it.each(WHO)('%s: by the way alone the slide hangs on where the walk began; now it does not, and is at the low end', (who) => {
    const before = slides(who, 60, false);
    const after = slides(who, 60, true);
    expect(before.most).toBeGreaterThan(1.7);
    expect(after.most - after.least).toBeLessThan(0.05);
    expect(after.most).toBeLessThan(before.least + 0.05);
    // the drawings' own 22 sheet px over three frames of 2.05 art px: what no choice of drawing takes away
    expect(after.most).toBeLessThan(1.2);
    expect(after.worst).toBeLessThan(1.5);
    // the body never rides on over a standing foot while one drawing stays up: with four drawings named it did over the man's fifth, 2.05 art px a step
    expect(before.rode).toBeGreaterThan(2);
    expect(after.rode).toBe(0);
  });

  it('holds a drawing with the foot in the air, never a standing one, at 60 frames a second', () => {
    for (const from of STARTS) {
      const pictures = shown(waysOf(60, from), true).slice(28);
      const held = new Set(pictures.filter((p, i) => i > 0 && p === pictures[i - 1]));
      expect(held.size).toBeGreaterThan(0);
      for (const p of held) expect(p % 12, `drawing ${p}`).toBeGreaterThanOrEqual(stance!.poses);
    }
  });

  it('is the way alone where a drawing takes two frames or more', () => {
    for (const fps of [120, 144, 240]) for (const from of STARTS) {
      const ways = waysOf(fps, from);
      expect(shown(ways, true)).toEqual(shown(ways, false));
    }
  });

  it('never goes a drawing back and never leaves the way walked by a whole drawing', () => {
    for (const fps of [30, 50, 60, 75, 90]) for (const from of STARTS) {
      let seen: StepSeen | undefined;
      let last = -1;
      for (const walked of waysOf(fps, from)) {
        seen = stepPose(seen, 'walk', stance!, TRAVEL, frames, walked).seen;
        expect(seen.pose).toBeGreaterThanOrEqual(last);
        last = seen.pose;
        expect(Math.abs(seen.pose - Math.floor(walked / TRAVEL))).toBeLessThanOrEqual(1);
      }
    }
  });

  it('begins again on another sheet, a walk begun anew, and a frame that lost a step', () => {
    const seen = stepPose(undefined, 'walk', stance!, TRAVEL, frames, 100).seen;
    for (const [key, walked] of [['other', 101], ['walk', 3], ['walk', 200]] as const) expect(stepPose(seen, key, stance!, TRAVEL, frames, walked).frame).toBe(byWay(walked));
  });
});
