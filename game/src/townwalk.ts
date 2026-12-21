/**
 * A trial walk for recording (public #1523, step 2's first clip): one person walks a straight stretch of the town square from A to B and back (or, for the back view, north along a stretch and again from its start), at their own pace, so the clip gate
 * can measure a townsperson's walk beside the player. FOR RECORDING ONLY: it is behind the dev lever `?debug&walker=<person>` (world.ts `walkerOf`), off by default, and no
 * NPC, route or hour uses it. Step 2's real routes (`plan.routes` in map.json) and the walk design stay in the lane's moves-design.md.
 *
 * Pure: no Phaser, no clock of its own. The pace is the person's own value, not the player's walk (`WALK_PACE`), and the pose is locked to the ground walked, as the game's walks are
 * (`work.ts poseFrame`): a pose lasts a drawn step, so a foot is never slid across the ground faster or slower than it was drawn.
 *
 * Where it sits in the skill tree: nowhere a player grows in; it changes only how a recording is made.
 */

/** One person's own walk: the sheet's poses, the drawn step of one pose in art px (the median planted-foot step of gate g) and the pace in art px a second. */
export interface WalkPace {
  /** the sheet name's person: `chars/<person>_walk_left` */
  person: string;
  /** poses in the sheet */
  poses: number;
  /** art px the planted foot travels in one pose (gate g, the median of the cut) */
  stepArtPx: number;
  /** art px a second: 0.9 x the shortest step x 30 poses a second (the manager's rule, 21.12: all of gate g passes at 30 poses a second or fewer with 10% margin) */
  paceArtPxS: number;
}

/** Art px of a tile (kernel TILE_PX): a pace in art px a second over this is tiles a second. */
export const TILE_ART_PX = 64;

/**
 * The townspeople's own paces. Wenna 2.62 and Corin 2.32 body heights a second sit inside the young's 2.1-2.65 of MOTION_TARGETS_1220.md section C; Pell's 1.77 is under that range
 * (his shortest drawn step allows no more). Maru keeps today's walk until a cut clears gate g's spread.
 */
export const WALK_PACE: Readonly<Record<string, WalkPace>> = {
  wenna: { person: 'wenna', poses: 6, stepArtPx: 5.1, paceArtPxS: 123.1 },
  ketil: { person: 'ketil', poses: 6, stepArtPx: 4.96, paceArtPxS: 115.8 },
  pell: { person: 'pell', poses: 6, stepArtPx: 4.02, paceArtPxS: 86.9 },
};

export interface Walker {
  /** tiles east of A the person stands; the stretch runs A at 0 to B at `len` (east-west), and stays 0 on a north-south one */
  x: number;
  /** tiles south of A on a north-south stretch (the person walks north from `len` to 0, then starts again from `len`); 0 on an east-west one */
  y: number;
  /** the walk's direction: east is the left sheet flipped */
  east: boolean;
  /** the pose shown */
  frame: number;
  /** tiles walked in all */
  walked: number;
}

/**
 * Where the walker is `ms` after the start, on a stretch of `len` tiles walked out and back for ever, at the person's pace. The turn at an end is instant (a recording of the walk, not
 * of the turn: the turn is step 1's).
 */
export function walkerAt(pace: WalkPace, ms: number, len: number, north = false): Walker {
  const walked = Math.max(0, ms) * (pace.paceArtPxS / TILE_ART_PX) / 1000;
  if (north) return { x: 0, y: len - (walked % len), east: false, frame: Math.floor((walked * TILE_ART_PX) / pace.stepArtPx) % pace.poses, walked };
  const lap = walked % (2 * len);
  const east = lap < len;
  const x = east ? lap : 2 * len - lap;
  const frame = Math.floor((walked * TILE_ART_PX) / pace.stepArtPx) % pace.poses;
  return { x, y: 0, east, frame, walked };
}
