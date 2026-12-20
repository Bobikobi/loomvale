/**
 * Where the feet land on a side walk, jog or run, measured. A leg that pushes off needs a foot BEHIND the hip, and a
 * figure whose feet all reach ahead of it reads as sitting while it moves (the woman's new side jog, 20.12: feet 0.33
 * of her height ahead of the hip on average and 0.16 behind, the owner: "the legs are forward, it looks funny").
 * Gate (g) measures foot slip, not this, so a sheet like that passed every check.
 *
 * Per frame of a left-facing gait sheet: body height H = the rows with any ink; hips = the middle of the body
 * (42% to 58% of H from the top), their x the mean of those pixels; feet = the lowest quarter of the body. Reach ahead
 * = hip x minus the foremost foot pixel, reach behind = the rearmost foot pixel minus hip x, both over H.
 * Bar (from the shipped woman's jog, 0.16 ahead and 0.22 behind): the mean reach behind plus REACH_SLACK is at least the
 * mean reach ahead, and at least two frames have the rear foot REAR_FRAMES_REACH or more behind the hip.
 */
import { join } from 'node:path';

import type { PNG } from 'pngjs';

import type { Assembled } from './assemble';
import type { Issue } from './load';
import { readPng } from './pngcache';

/** Pixels more opaque than this count as the body. */
const ALPHA_MIN = 40;
/** A frame's rear foot counts as pushing off from this far behind the hip (share of body height). */
export const REAR_FRAME_REACH = 0.2;
/** At least this many frames must push off. */
export const REAR_FRAMES_MIN = 2;
/** The mean reach behind may fall short of the mean reach ahead by this much (the shipped elf and skeleton gaits sit within 0.03). */
export const REACH_SLACK = 0.04;
/** Left-facing sheets this check judges: walk, slow walk, jog, run (a sneak takes short steps and is left out). */
export const GAIT_SHEET = /^chars\/[a-z]+_(walk|slow_walk|jog|run|reed-walker)_left$/;
/**
 * Shipped sheets known to fail, by name, each with its reason; a redraw takes its name off.
 * human_run_left is the 30.10 drawing of another man (a different person from the new woman), waiting for its redraw.
 */
export const KNOWN_FAILING: Readonly<Record<string, string>> = {
  'chars/human_run_left': 'the 30.10 drawing of another man (feet 0.19 ahead, 0.12 behind), waiting for the woman\u2019s run; comes off at the redraw',
};

export interface Reach {
  /** Per frame: [ahead, behind] as a share of body height. */
  frames: [number, number][];
  meanAhead: number;
  meanBehind: number;
  rearFrames: number;
}

/** The reach of every frame of a left-facing sheet (`frames` frames of `w` x `h`, `cols` to a row). */
export function reachOf(png: PNG, w: number, h: number, frames: number, cols = frames): Reach {
  const out: [number, number][] = [];
  for (let f = 0; f < frames; f++) {
    const ox = (f % cols) * w;
    const oy = Math.floor(f / cols) * h;
    let top = h;
    let bottom = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((png.data[((oy + y) * png.width + ox + x) * 4 + 3] ?? 0) > ALPHA_MIN) {
          if (y < top) top = y;
          bottom = y;
        }
      }
    }
    if (bottom < 0) continue;
    const H = bottom - top + 1;
    let hipSum = 0;
    let hipN = 0;
    let footMin = w;
    let footMax = -1;
    for (let y = top; y <= bottom; y++) {
      for (let x = 0; x < w; x++) {
        if ((png.data[((oy + y) * png.width + ox + x) * 4 + 3] ?? 0) <= ALPHA_MIN) continue;
        if (y >= top + 0.42 * H && y <= top + 0.58 * H) {
          hipSum += x;
          hipN++;
        }
        if (y >= bottom - 0.25 * H) {
          if (x < footMin) footMin = x;
          if (x > footMax) footMax = x;
        }
      }
    }
    if (hipN === 0 || footMax < 0) continue;
    const hip = hipSum / hipN;
    out.push([(hip - footMin) / H, (footMax - hip) / H]);
  }
  const n = out.length || 1;
  return {
    frames: out,
    meanAhead: out.reduce((s, r) => s + r[0], 0) / n,
    meanBehind: out.reduce((s, r) => s + r[1], 0) / n,
    rearFrames: out.filter((r) => r[1] >= REAR_FRAME_REACH).length,
  };
}

/** What is wrong with a gait sheet's reach, or null when it clears the bar. */
export function reachFault(r: Reach): string | null {
  const bad: string[] = [];
  if (r.meanBehind + REACH_SLACK < r.meanAhead) {
    bad.push(`the feet reach ${r.meanAhead.toFixed(2)} of her height ahead of the hip on average and only ${r.meanBehind.toFixed(2)} behind it`);
  }
  if (r.rearFrames < REAR_FRAMES_MIN) {
    bad.push(`only ${r.rearFrames} frame(s) push off with the rear foot ${REAR_FRAME_REACH} or more behind the hip, at least ${REAR_FRAMES_MIN} are needed`);
  }
  return bad.length ? bad.join('; ') : null;
}

export function checkSideReach(a: Assembled): Issue[] {
  const issues: Issue[] = [];
  for (const [kitId, kit] of Object.entries(a.kits)) {
    for (const [name, s] of Object.entries(kit.sprites)) {
      if (!GAIT_SHEET.test(name) || KNOWN_FAILING[name] !== undefined) continue;
      let r: Reach;
      try {
        r = reachOf(readPng(join(kit.dir, s.file)), s.w, s.h, s.frames ?? 1, s.cols);
      } catch {
        continue; // a missing or unreadable PNG is checkKits' error to report
      }
      const fault = reachFault(r);
      if (fault !== null) {
        issues.push({
          file: `content/kit/${kitId}/${s.file}`,
          where: `art.sidereach.${kitId}:${name}`,
          message: `${fault}. A side gait needs a leg pushing off behind the body (the shipped human jog: 0.16 ahead, 0.22 behind).`,
          level: 'error',
        });
      }
    }
  }
  return issues;
}
