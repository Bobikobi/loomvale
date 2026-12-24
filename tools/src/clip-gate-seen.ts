/**
 * Is the figure of a clip seen, and is the clip one place? Two takes of one clip passed every line of `clip:gate` on 23.12: in one a painted tree hid her from the first blow to the last,
 * in the other the first three seconds showed another part of the land and the picture then jumped. The gate had no question for either, because the meta said `body: "none"`.
 *
 * The render meta:
 *   figure_seen[]   { frame, share }: at a moment of the clip, the pixels of her box that change when her sprite alone is hidden, over her drawing's own ink at that size. 0 when a crown covers her
 *                   whole, near 1 when nothing stands before her. The recorder draws the same stepped moment twice, with her and without her. Three moments or more, in every third of the clip.
 *   no_figure       why no figure is in the clip (a fire at night, a tile): one or the other is owed by a clip with `body: "none"`.
 *   cuts[]          { frame, why }: a jump to another picture that is meant. The gate finds the jumps in the frames themselves.
 */
import { execFileSync } from 'node:child_process';

import type { Check } from './clip-gate.js';

/** The least share of her that must be seen at every sampled moment: the hidden take reads under it at every moment, the good take over it at every moment (the numbers are in the decision). */
export const SEEN_MIN = 0.6;
/** The fewest moments, one at least in each third of the clip. */
const MOMENTS_MIN = 3;
/** A frame that changes more than this share of the picture against the one before it is a jump: the bad takes read 0.81 and 0.82, the good one 0.51 at most, a walk in the dark 0.51 at most; four night clips laid end to end read 0.66 to 0.68. */
export const JUMP_SHARE = 0.6;
/** More than her whole drawing cannot be seen; a share over this is a percentage or a count of pixels. */
const SEEN_MAX = 1.5;
/**
 * The size the frames are compared at, and how far a grey level moves before a pixel counts as changed: `levels` in a picture whose greys spread as wide as a day's (a standard deviation of `spread`),
 * less in a flatter one, down to `least`. At one fixed step the night's jumps read 0.29 to 0.34 and passed.
 */
export const SMALL = { width: 160, height: 90, levels: 16, spread: 44, least: 4 } as const;
const SOURCE = 'decisions/2026-12-24-clip-gate-sees-her.md';

export interface SeenMeta {
  figure_seen?: { frame: number; share: number }[];
  no_figure?: string;
  cuts?: { frame: number; why: string }[];
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const said = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** The figure is seen at every sampled moment, or the meta says why there is none. A clip of a walking body without the field is reported, not failed: its recorders do not write it yet. */
export function checkSeen(meta: SeenMeta | undefined, body: string | undefined, frames: number): Check[] {
  const bar = `${SEEN_MIN * 100}% of her seen at every moment, ${MOMENTS_MIN} moments or more, one in each third of the clip`;
  const done = (pass: boolean, value: unknown, info = false): Check[] => [{ id: 'figure-seen', pass, ...(info ? { info } : {}), value, bar, source: SOURCE }];
  const seen = meta?.figure_seen;
  if (seen === undefined) {
    if (body !== 'none') return done(true, 'unmeasured: the meta has no figure_seen', true);
    if (said(meta?.no_figure)) return done(true, { no_figure: meta.no_figure });
    return done(false, 'body "none" with no figure_seen and no reason: measure that she is seen (figure_seen), or say why no figure is in the clip (no_figure)');
  }
  if (meta?.no_figure !== undefined) return done(false, 'figure_seen and no_figure together: the clip has a figure or it has none');
  if (!Array.isArray(seen) || seen.some((s) => !Number.isInteger(s?.frame) || s.frame < 0 || s.frame >= frames || !num(s?.share) || s.share < 0 || s.share > SEEN_MAX)) return done(false, `figure_seen wants { frame, share }, a frame of the clip (0 to ${frames - 1}) and a share from 0 to ${SEEN_MAX}, 1 being the whole of her`);
  const thirds = new Set(seen.map((s) => Math.floor((3 * s.frame) / frames)));
  if (seen.length < MOMENTS_MIN || thirds.size < 3) return done(false, `${seen.length} moment(s) in ${thirds.size} third(s) of the clip`);
  const low = seen.reduce((a, b) => (b.share < a.share ? b : a));
  return done(low.share >= SEEN_MIN, { moments: seen.length, lowest: Number(low.share.toFixed(2)), at_frame: low.frame });
}

/** The share of the picture that changes from each frame to the next, of small grey frames laid end to end. */
export function sharesOf(raw: Uint8Array): number[] {
  const size = SMALL.width * SMALL.height;
  const spread = (from: number): number => {
    let sum = 0;
    let squares = 0;
    for (let i = from; i < from + size; i++) {
      sum += raw[i]!;
      squares += raw[i]! ** 2;
    }
    return Math.sqrt(Math.max(0, squares / size - (sum / size) ** 2));
  };
  const out: number[] = [];
  let before = spread(0);
  for (let f = 1; (f + 1) * size <= raw.length; f++) {
    const now = spread(f * size);
    const step = Math.max(SMALL.least, SMALL.levels * Math.min(1, Math.min(before, now) / SMALL.spread));
    let moved = 0;
    for (let i = 0; i < size; i++) if (Math.abs(raw[f * size + i]! - raw[(f - 1) * size + i]!) > step) moved++;
    out.push(moved / size);
    before = now;
  }
  return out;
}

/** `sharesOf` over the frames of a clip. */
export function changes(clip: string): number[] {
  return sharesOf(execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', clip, '-vf', `scale=${SMALL.width}:${SMALL.height}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 }));
}

/** The clip stays in one place: a jump of the whole picture is named in the meta with its reason, or the clip fails. `shares[i]` is the change from frame i to frame i + 1. */
export function checkOnePlace(meta: SeenMeta | undefined, shares: readonly number[]): Check {
  const jumps = shares.flatMap((s, i) => (s > JUMP_SHARE ? [{ frame: i + 1, share: Number(s.toFixed(2)) }] : []));
  const named = Array.isArray(meta?.cuts) ? meta.cuts.filter((c) => Number.isInteger(c?.frame) && said(c?.why)) : [];
  const loose = jumps.filter((j) => !named.some((c) => Math.abs(c.frame - j.frame) <= 1));
  return { id: 'one-place', pass: loose.length === 0, value: loose.length > 0 ? { jumps: loose } : { largest_change: Number(Math.max(0, ...shares).toFixed(2)), ...(jumps.length ? { cuts: named } : {}) },
    bar: `no frame changes more than ${JUMP_SHARE * 100}% of the picture, unless the meta names the cut (cuts: [{ frame, why }])`, source: SOURCE };
}
