/**
 * The clip gates' scorer (public #1066, part 3b): one number for a clip from the numbers `tools/anim/prod` measured, the worst gate's share of its limit.
 *
 *   (a) feet:     spread after the re-snap <= 2 px and bob <= 3 px        share = max(spread / 2, bob / 3)
 *   (b) identity: worst frame's Lab distance to the race's palette <= 18  share = identity / 18
 *   (c) height:   upright deviation <= 3 px                             share = dev / 3
 *   (e) loop:     last -> first difference <= the largest neighbour step share = close / step      (only for a looping clip)
 *   (g) pace:     planted-foot art step >= pace / 30                    share = need / art          (only when the clip was measured for a pace)
 *
 * A clip passes when its score is at most 1 (every gate within its limit). The limits are not chosen here: `gates.py` and `footspeed.py` are their
 * source, and the paces are the game's own, read from `content/core/params.json` as `footspeed.py` reads them; `tools/test/standards.test.ts`
 * parses the first, runs the second's pace lines and fails when this table says anything else. Lower is better.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../load';

/** Art pixels a tile: a pace is this times 1000 over the milliseconds a tile. */
const TILE_ART_PX = 64;

/** The gaits in art px a second: the walk is the light step, the run divides it by `gait.run_div` (whole division), the sneak multiplies it by `gait.sneak_mul` (footspeed.py `paces_from_params`). */
function pacesFromParams(path: string = join(REPO_ROOT, 'content', 'core', 'params.json')): { walk: number; run: number; sneak: number; slow_walk: number } {
  const { params } = JSON.parse(readFileSync(path, 'utf8')) as { params: { load: { light_step_ms: { value: number }; slow_walk_step_ms: { value: number } }; gait: { run_div: { value: number }; sneak_mul: { value: number } } } };
  const walkMs = params.load.light_step_ms.value;
  const pace = (ms: number) => (TILE_ART_PX * 1000) / ms;
  return { walk: pace(walkMs), run: pace(Math.floor(walkMs / params.gait.run_div.value)), sneak: pace(walkMs * params.gait.sneak_mul.value), slow_walk: pace(params.load.slow_walk_step_ms.value) };
}

const PACES = pacesFromParams();

export const CLIP_LIMITS = {
  FEET_SPREAD_MAX: 2,
  BOB_MAX: 3,
  IDENTITY_MAX: 18,
  HEIGHT_DEV_MAX: 3,
  POSES_PER_S_MAX: 30,
  PACE_WALK: PACES.walk,
  PACE_RUN: PACES.run,
  PACE_SNEAK: PACES.sneak,
  PACE_SLOW_WALK: PACES.slow_walk,
} as const;

export const CLIP_SCORER = 'worst-gate-share';
export const CLIP_THRESHOLD = 1;

/** What a clip's `clip.json` holds of each gate; a gate that did not apply to the clip is left out. */
export interface ClipNumbers {
  a_spread_after: number;
  a_bob_px: number;
  b_identity_max: number;
  c_upright_dev_max: number;
  /** a looping clip only */
  e_close?: number;
  e_step_max?: number;
  /** gate g only: the measured planted-foot step in art px and the step the pace needs */
  g_art?: number;
  g_need?: number;
}

const CAP = 99;
const share = (v: number, limit: number): number => (limit > 0 ? v / limit : v > 0 ? CAP : 0);

export function gateShares(n: ClipNumbers): { a: number; b: number; c: number; e?: number; g?: number } {
  const L = CLIP_LIMITS;
  const out: { a: number; b: number; c: number; e?: number; g?: number } = {
    a: Math.max(share(n.a_spread_after, L.FEET_SPREAD_MAX), share(n.a_bob_px, L.BOB_MAX)),
    b: share(n.b_identity_max, L.IDENTITY_MAX),
    c: share(n.c_upright_dev_max, L.HEIGHT_DEV_MAX),
  };
  if (n.e_close !== undefined && n.e_step_max !== undefined) out.e = share(n.e_close, n.e_step_max);
  if (n.g_art !== undefined && n.g_need !== undefined) out.g = n.g_art > 0 ? Math.min(CAP, n.g_need / n.g_art) : CAP;
  return out;
}

export function scoreClip(n: ClipNumbers): number {
  const s = gateShares(n);
  return Math.round(Math.min(CAP, Math.max(s.a, s.b, s.c, s.e ?? 0, s.g ?? 0)) * 1000) / 1000;
}

/** The gates a clip fails, in the order the README names them. */
export function failedGates(n: ClipNumbers): string[] {
  const s = gateShares(n);
  return (['a', 'b', 'c', 'e', 'g'] as const).filter((k) => (s[k] ?? 0) > CLIP_THRESHOLD);
}
