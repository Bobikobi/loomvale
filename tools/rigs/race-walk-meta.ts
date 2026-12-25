// what clip:gate reads of a walk recorded in the game: the steady part of every leg (its set-off and its stop are the game's own easing, not the pace), the pose clock over the sheet, and where the feet stand in the frame
import { TILE_PX } from '../../tools/src/fauna-count.js';
export type W = { t: number; key: string; frame: string; x: number; y: number; f: string; sx: number; sy: number; nf: number };
// in the page: the feet's place in the picture (the canvas may be scaled on the screen) and the sheet's own number of pictures
export const FEET = `...(() => { const p = __game.world.player, c = __game.world.cameras.main, k = c.scaleManager.canvas.getBoundingClientRect(), v = c.worldView; return { sx: k.left + ((p.x - v.x) / v.width) * k.width, sy: k.top + ((p.y - v.y) / v.height) * k.height, nf: p.texture.frameTotal - 1, kx: p.scaleX, ky: p.scaleY, ox: p.originX, oy: p.originY, flip: p.flipX }; })()`;
const FACE: Record<string, number> = { right: 0, down: 90, left: 180, up: 270 };
export function walkMeta(walk: W[], fps: number, log: string) {
  const mv = walk.map((s, k) => (k ? { k, dx: s.x - walk[k - 1]!.x, dy: s.y - walk[k - 1]!.y } : { k, dx: 0, dy: 0 }));
  const legs: number[][] = []; let cur: number[] = [];
  for (const m of mv) { const on = Math.hypot(m.dx, m.dy) > 0.01, last = cur.length ? walk[cur[cur.length - 1]!]! : undefined;
    if (on && last && (last.f !== walk[m.k]!.f || last.key !== walk[m.k]!.key)) { legs.push(cur); cur = []; }
    if (on) cur.push(m.k); else if (cur.length) { legs.push(cur); cur = []; } }
  if (cur.length) legs.push(cur);
  const steady = legs.filter((l) => l.length > 16).map((l) => l.slice(8, -4));
  let ground = 0, secs = 0, turns = 0, clock = 0; const poses = new Set<number>();
  for (const l of steady) for (const k of l) { ground += Math.hypot(mv[k]!.dx, mv[k]!.dy) * (TILE_PX / 16); secs += (walk[k]!.t - walk[k - 1]!.t) / 1000; }
  // the pose clock: pictures the sheet moved on, over the time they took
  for (const l of steady) for (let i = 1; i < l.length; i++) { const a = walk[l[i - 1]!]!, b = walk[l[i]!]!; poses.add(b.nf); turns += ((Number(b.frame) - Number(a.frame) + b.nf) % b.nf) / b.nf; clock += (b.t - a.t) / 1000; }
  const speed = ground / secs;
  return { body: 'figure-walk', elev_deg: 30, art_px_scale: 1, pace_ms_per_tile: Number(((TILE_PX * 1000) / speed).toFixed(1)), poses: Math.max(...poses), cycle_ms: Number(((clock / turns) * 1000).toFixed(1)), ground_speed_art_px_per_s: Number(speed.toFixed(2)), facings: 4,
    heading_samples: steady.flatMap((l) => l.filter((_, i) => i % 5 === 0)).map((k) => ({ heading_deg: Number((((Math.atan2(mv[k]!.dy, mv[k]!.dx) * 180) / Math.PI + 360) % 360).toFixed(2)), facing_deg: FACE[walk[k]!.f] ?? -1 })),
    subject_feet_px: walk.map((s, frame) => ({ frame, x: Math.round(s.sx), y: Math.round(s.sy) })).filter((_, k) => k % 10 === 0),
    measured_from: { capture: `the game loop stepped at ${fps} frames a second`, log, steady: 'every leg without its first 8 and last 4 frames', legs: steady.map((l) => [l[0], l[l.length - 1]]), sheet_sizes: [...poses], sheets: [...new Set(steady.flat().map((k) => walk[k]!.key))] } };
}
