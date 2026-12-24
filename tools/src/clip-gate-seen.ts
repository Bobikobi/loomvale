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
/** A frame that changes more than this share of the picture against the one before it is a jump: the bad takes read 0.77 and 0.78, the good one 0.47 at most, a walk 0.31. */
export const JUMP_SHARE = 0.6;
/** The size the frames are compared at, and how far a grey level moves before a pixel counts as changed. */
const SMALL = { width: 160, height: 90, levels: 16 } as const;
const SOURCE = 'the ruling of 2026-12-23 (DECISIONS): a clip whose figure nobody can see is no clip';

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
  if (!Array.isArray(seen) || seen.some((s) => !Number.isInteger(s?.frame) || s.frame < 0 || s.frame >= frames || !num(s?.share) || s.share < 0)) return done(false, `figure_seen wants { frame, share }, a frame of the clip (0 to ${frames - 1}) and a share of 0 or more`);
  const thirds = new Set(seen.map((s) => Math.floor((3 * s.frame) / frames)));
  if (seen.length < MOMENTS_MIN || thirds.size < 3) return done(false, `${seen.length} moment(s) in ${thirds.size} third(s) of the clip`);
  const low = seen.reduce((a, b) => (b.share < a.share ? b : a));
  return done(low.share >= SEEN_MIN, { moments: seen.length, lowest: Number(low.share.toFixed(2)), at_frame: low.frame });
}

/** The share of the picture that changes from each frame to the next. */
export function changes(clip: string): number[] {
  const size = SMALL.width * SMALL.height;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', clip, '-vf', `scale=${SMALL.width}:${SMALL.height}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
  const out: number[] = [];
  for (let f = 1; (f + 1) * size <= raw.length; f++) {
    let moved = 0;
    for (let i = 0; i < size; i++) if (Math.abs(raw[f * size + i]! - raw[(f - 1) * size + i]!) > SMALL.levels) moved++;
    out.push(moved / size);
  }
  return out;
}

/** The clip stays in one place: a jump of the whole picture is named in the meta with its reason, or the clip fails. `shares[i]` is the change from frame i to frame i + 1. */
export function checkOnePlace(meta: SeenMeta | undefined, shares: readonly number[]): Check {
  const jumps = shares.flatMap((s, i) => (s > JUMP_SHARE ? [{ frame: i + 1, share: Number(s.toFixed(2)) }] : []));
  const named = Array.isArray(meta?.cuts) ? meta.cuts.filter((c) => Number.isInteger(c?.frame) && said(c?.why)) : [];
  const loose = jumps.filter((j) => !named.some((c) => Math.abs(c.frame - j.frame) <= 1));
  return { id: 'one-place', pass: loose.length === 0, value: loose.length > 0 ? { jumps: loose } : { largest_change: Number(Math.max(0, ...shares).toFixed(2)), ...(jumps.length ? { cuts: named } : {}) },
    bar: `no frame changes more than ${JUMP_SHARE * 100}% of the picture, unless the meta names the cut (cuts: [{ frame, why }])`, source: SOURCE };
}
