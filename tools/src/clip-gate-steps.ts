/**
 * The lines `pnpm clip:gate` reads from the frames themselves: `step-slip`, how far a planted foot moves over the ground while it stands, and `sheet-shadow`, a video's
 * drop shadow left under the drawn feet. Inputs: the cells of the gait seen from the side (`--sheet`, one row of cells; `--cell-width` when they are not square) and the log of a 60 frames a second take of the built game (`--steps`).
 *
 * Why a share of the step: a drift speed asks how fast the foot's ground place moves between the first and last frame of a stance. While one picture is held the
 * place moves with the body, so a stance cut inside a held picture reads the body's own speed (1.0), planted or not. The distance the foot moves over a whole stance does not depend on
 * where the stance is cut, and the step is the length it is seen against.
 *
 * The sheet is one cycle of the gait: two steps, or the meta's `steps_per_cycle`.
 *
 * The log is `{ rows: [...] }`, one row a frame: `tex` and `frame` (sheet and picture), `flip`, `x` (the body's place, world units), `dw` (the cell's drawn width in the same units), `ox` (the
 * anchor's share of the cell), `bpx`, `bpy` and `speed` (the body's place in art px, art px a second), `moving`, `take`.
 */
import type { PNG } from 'pngjs';

import type { Check } from './clip-gate.js';

/** The most a planted foot may move over the ground in one stance, as a share of the step: the bar the drift line had (the manager's ruling of 2026-12-08), for the median foot and for the worst. */
export const STEP_SLIP_MAX = 0.1;
/** Below this a take hides what a held picture does (two frames of 60 a second are one frame of 30), so its slip reads too low. */
export const STEPS_MIN_FPS = 55;
/** The fewest planted feet a verdict stands on. */
const MIN_STANCES = 12;
/** Planted feet found against the steps the pictures make: outside this the reader has lost feet or split them. */
const STANCES_PER_STEP = { min: 0.75, max: 1.5 } as const;
/** Frames left out at the start of a stretch: the body is still getting up to speed. */
const RAMP_FRAMES = 8;

/** The shadow line, in pixels of a 128 px cell (they scale with the cell). A drop shadow is a flat dark band with air above it; a drawn sole has a leg on it. */
const SHADOW = {
  /** the band starts within this many rows of the cell's lowest drawn row */ rows: 5,
  /** and is at most this thick */ thick: 3,
  /** and this dark (luma, 0 to 255) */ luma: 60,
  /** the widest such band allowed: the shipped walks and runs read 2 at most; only a clip with a heap of dug earth reads 4 or 5 */ wide: 3,
} as const;
/** The widest band allowed in a cell of this width, its own pixels: never under one. */
const widest = (cell: number): number => Math.max(1, (SHADOW.wide * cell) / 128);
const ALPHA = 40;

/** One stretch of drawn pixels on the ground, cell pixels, both ends included. */
type Run = readonly [number, number];
interface Cell { width: number; shadow: number; bottom: number; runs: Run[]; planted: boolean }

/** The cells of a one-row sheet: the widest shadow band of each, and the soles on the ground with that band taken away. */
export function readCells(png: PNG, size = png.height): Cell[] {
  const count = png.width / size;
  if (!Number.isInteger(count) || count < 1) throw new Error(`the sheet is ${png.width} x ${png.height}: one row of cells ${size} px wide is wanted (--cell-width)`);
  const k = png.height / 128;
  const thick = Math.max(1, Math.floor(SHADOW.thick * k));
  const cells = Array.from({ length: count }, (_, n): Cell => {
    const opaque = (x: number, y: number): boolean => y >= 0 && png.data[(y * png.width + n * size + x) * 4 + 3]! > ALPHA;
    const dark = (x: number, y: number): boolean => {
      const i = (y * png.width + n * size + x) * 4;
      return 0.2126 * png.data[i]! + 0.7152 * png.data[i + 1]! + 0.0722 * png.data[i + 2]! <= SHADOW.luma;
    };
    const xs = Array.from({ length: size }, (_v, x) => x);
    const lowest = (skip: ReadonlySet<number>): number => {
      for (let y = png.height - 1; y >= 0; y--) if (xs.some((x) => opaque(x, y) && !skip.has(y * size + x))) return y;
      return -1;
    };
    const floor = lowest(new Set());
    if (floor < 0) return { width: size, shadow: 0, bottom: -1, runs: [], planted: false };
    // the lowest stack of each column: a thin dark one with air above it is a piece of the band
    const stacks = xs.map((x) => {
      let y = floor;
      while (y > floor - SHADOW.rows * k && !opaque(x, y)) y--;
      if (y <= floor - SHADOW.rows * k) return undefined;
      let t = 0;
      while (t <= thick && opaque(x, y - t) && dark(x, y - t)) t++;
      return t > 0 && t <= thick && !opaque(x, y - t) ? { y, t } : undefined;
    });
    let shadow = 0;
    const band = new Set<number>();
    for (let x = 0; x < size; x++) {
      if (!stacks[x]) continue;
      let end = x;
      while (stacks[end + 1]) end++;
      shadow = Math.max(shadow, end - x + 1);
      if (end - x + 1 > widest(size)) for (let c = x; c <= end; c++) for (let t = 0; t < stacks[c]!.t; t++) band.add((stacks[c]!.y - t) * size + c);
      x = end;
    }
    const bottom = lowest(band);
    const runs: [number, number][] = [];
    for (const x of xs) {
      if (![bottom, bottom - 1].some((y) => opaque(x, y) && !band.has(y * size + x))) continue;
      const last = runs[runs.length - 1];
      if (last && x <= last[1] + 3 * k) last[1] = x;
      else runs.push([x, x]);
    }
    return { width: size, shadow, bottom, runs, planted: false };
  });
  // a foot stands in the pictures whose lowest row is the lowest of their half step
  const near = Math.max(1, Math.floor(count / 4));
  const ground = Math.max(...cells.map((c) => c.bottom));
  cells.forEach((c, i) => {
    let peak = -1;
    for (let d = -near; d <= near; d++) peak = Math.max(peak, cells[(((i + d) % count) + count) % count]!.bottom);
    c.planted = c.bottom >= peak - Math.max(1, Math.round(k)) && peak >= ground - 4 * k;
  });
  return cells;
}

interface Row { take?: number; tex: string; frame: string | number; flip: boolean; x: number; dw: number; ox: number; bpx: number; bpy: number; speed: number; moving: boolean }
/** A planted foot in one frame: its heel and toe along the heading (world units) and the picture shown. */
interface Foot { heel: number; toe: number; picture: number }

/** How far a foot moved between two frames: heel and toe the same way is a slide (the smaller of the two); a foot that rolls keeps one end where it was. */
const moved = (a: Foot, b: Foot): number => {
  const heel = b.heel - a.heel;
  const toe = b.toe - a.toe;
  if (heel * toe <= 0) return 0;
  return Math.abs(heel) < Math.abs(toe) ? heel : toe;
};
const smaller = (a: number, b: number): number => (Math.abs(a) < Math.abs(b) ? a : b);

/** One stance: the whole slip, and its two causes: `held`, the body moving on under a held picture, and `slid`, the foot itself between the first frames of its pictures. */
function slipOf(stance: readonly Foot[]): { slip: number; held: number; slid: number } {
  const firsts: Foot[] = [];
  const ride = stance.map((f, i) => {
    if (i === 0 || f.picture !== stance[i - 1]!.picture) firsts.push(f);
    return { at: firsts.length - 1, by: f.heel - firsts[firsts.length - 1]!.heel };
  });
  const path = [0];
  for (let i = 1; i < firsts.length; i++) path.push(path[i - 1]! + moved(firsts[i - 1]!, firsts[i]!));
  const slide = (a: number, b: number): number => smaller(path[b]! - path[a]!, moved(firsts[a]!, firsts[b]!));
  let slip = 0;
  let slid = 0;
  for (let i = 0; i < ride.length; i++) for (let j = i + 1; j < ride.length; j++) slip = Math.max(slip, Math.abs(slide(ride[i]!.at, ride[j]!.at) + ride[j]!.by - ride[i]!.by));
  for (let i = 0; i < firsts.length; i++) for (let j = i + 1; j < firsts.length; j++) slid = Math.max(slid, Math.abs(slide(i, j)));
  return { slip, slid, held: Math.max(...ride.map((r) => Math.abs(r.by))) };
}

const mid = (f: Foot): number => (f.heel + f.toe) / 2;
const middle = (values: readonly number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  return (v[(v.length - 1) >> 1]! + v[v.length >> 1]!) / 2;
};

export interface StepSlip { fps: number; speed: number; steps: number; stances: number; slip: { median: number; worst: number }; held: { median: number; worst: number }; slid: { median: number; worst: number } }

/** Reads every planted foot of the take's steady sideways stretches. Throws when the log or the sheet cannot be read together. */
export function readSteps(rows: readonly Row[], cells: readonly Cell[], stepsPerCycle = 2): StepSlip {
  if (!Array.isArray(rows) || rows.some((r) => typeof r?.tex !== 'string')) throw new Error('the log is not { rows: [{ tex, frame, x, ... }] }, one object a frame');
  const side = rows.filter((r) => r.moving && /_(left|right)$/.test(r.tex) && !/_(up|down)_(left|right)$/.test(r.tex) && !r.tex.includes('_idle_'));
  const seen = new Map<string, number>();
  for (const r of side) seen.set(r.tex, (seen.get(r.tex) ?? 0) + 1);
  const tex = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (tex === undefined) throw new Error('the log has no frame of a body moving sideways');
  const top = Math.max(...side.map((r) => r.speed));
  const stretches: Row[][] = [];
  let open: Row[] = [];
  for (const r of rows) {
    const steady = r.moving && r.tex === tex && r.speed >= 0.98 * top;
    const last = open[open.length - 1];
    const back = open.length > 1 && Math.sign(r.x - last!.x) === -Math.sign(open[1]!.x - open[0]!.x) && r.x !== last!.x;
    if (last && (!steady || back || last.flip !== r.flip || last.take !== r.take || Math.abs(last.bpy - r.bpy) > 0.5)) {
      stretches.push(open);
      open = [];
    }
    if (steady) open.push(r);
  }
  stretches.push(open);
  // each stretch begins with a fresh picture: half a hold at the cut would read as a slide
  const runs = stretches.map((s) => s.slice(s.findIndex((r, i) => i >= RAMP_FRAMES && r.frame !== s[i - 1]!.frame) >>> 0)).filter((s) => s.length > RAMP_FRAMES);
  let ground = 0;
  let artPx = 0;
  let frames = 0;
  let pictures = 0;
  for (const s of runs) {
    ground += Math.abs(s[s.length - 1]!.x - s[0]!.x);
    artPx += Math.abs(s[s.length - 1]!.bpx - s[0]!.bpx);
    frames += s.length - 1;
    for (let i = 0; i < s.length; i++) {
      const at = Number(s[i]!.frame);
      if (!(Number.isInteger(at) && at >= 0 && at < cells.length)) throw new Error(`the log shows picture ${s[i]!.frame} of ${tex}, the sheet has ${cells.length}: not the sheet of this take`);
      if (i > 0) pictures += (at - Number(s[i - 1]!.frame) + cells.length) % cells.length;
    }
  }
  if (!(ground > 0) || !(artPx > 0) || pictures === 0) throw new Error(`the log has no steady stretch of ${tex}`);
  const steps = (pictures * stepsPerCycle) / cells.length;
  const step = ground / steps;

  const stances: Foot[][] = [];
  for (const s of runs) {
    const heading = Math.sign(s[s.length - 1]!.x - s[0]!.x);
    let stance: Foot[] = [];
    const close = (): void => {
      if (stance.length > 1) stances.push(stance);
      stance = [];
    };
    for (const r of s) {
      const picture = Number(r.frame);
      const cell = cells[picture]!;
      const feet = !cell.planted ? [] : cell.runs.map(([a, b]): Foot => {
        const place = (px: number): number => (r.x + (r.flip ? -1 : 1) * (px / cell.width - r.ox) * r.dw) * heading;
        const ends = [place(a), place(b + 1)];
        return { heel: Math.min(...ends), toe: Math.max(...ends), picture };
      });
      const last = stance[stance.length - 1];
      const same = last && feet.length > 0 ? feet.reduce((p, f) => (Math.abs(mid(f) - mid(last)) < Math.abs(mid(p) - mid(last)) ? f : p)) : undefined;
      if (last && same && Math.abs(mid(same) - mid(last)) < 0.25 * step) stance.push(same);
      else {
        close();
        if (feet.length > 0) stance.push(feet.reduce((p, f) => (f.toe > p.toe ? f : p)));
      }
    }
    close();
  }
  if (stances.length === 0) throw new Error('no planted foot was found');
  const read = stances.map(slipOf);
  const both = (key: 'slip' | 'held' | 'slid'): { median: number; worst: number } => ({ median: middle(read.map((v) => v[key])) / step, worst: Math.max(...read.map((v) => v[key])) / step });
  return { speed: top, fps: (top * frames) / artPx, steps, stances: stances.length, slip: both('slip'), held: both('held'), slid: both('slid') };
}

const share = (v: { median: number; worst: number }): { median: number; worst: number } => ({ median: Number(v.median.toFixed(3)), worst: Number(v.worst.toFixed(3)) });
const why = (error: unknown): string => (error as Error).message;

/** What the command line gives: the sheet's pixels (or why there are none) and the log's text. */
export interface StepInputs { sheet?: PNG; cellWidth?: number; log?: string }
/** What the clip's meta says of the same body: a log or a sheet that disagrees belongs to another take. */
export interface StepMeta { steps_per_cycle?: unknown; poses?: unknown; ground_speed_art_px_per_s?: unknown }

/** The two lines. A missing or unreadable input fails: a clip whose feet were not read has not passed. */
export function checkSteps({ sheet, cellWidth, log }: StepInputs, { slip = true, meta = {} }: { slip?: boolean; meta?: StepMeta } = {}): Check[] {
  const source = 'the ruling of 2026-12-22 (DECISIONS), tools/src/clip-gate-steps.ts';
  const shadowBar = `no flat dark band wider than ${SHADOW.wide} px of a 128 px cell under the feet, any picture (a video's drop shadow left in the cells)`;
  const slipBar = `at most ${STEP_SLIP_MAX} of a step over the ground in one stance, the median foot and the worst, read from a take of ${STEPS_MIN_FPS} frames a second or more`;
  let cells: Cell[] | undefined;
  let unread = 'no --sheet: the cells of the gait seen from the side';
  if (sheet) {
    try {
      cells = readCells(sheet, cellWidth);
    } catch (error) {
      unread = why(error);
    }
  }
  const checks: Check[] = [];
  const add = (id: string, pass: boolean, value: unknown, bar: string): void => void checks.push({ id, pass, value, bar, source });
  if (slip) {
    if (!cells) add('step-slip', false, unread, slipBar);
    else if (log === undefined) add('step-slip', false, 'no --steps: the log of a 60 frames a second take', slipBar);
    else {
      try {
        const read = readSteps((JSON.parse(log) as { rows: Row[] }).rows, cells, typeof meta.steps_per_cycle === 'number' && meta.steps_per_cycle > 0 ? meta.steps_per_cycle : 2);
        const perStep = read.stances / read.steps;
        const stranger = typeof meta.poses === 'number' && meta.poses !== cells.length ? `the meta names ${meta.poses} poses, the sheet has ${cells.length} pictures`
          : typeof meta.ground_speed_art_px_per_s === 'number' && Math.abs(meta.ground_speed_art_px_per_s - read.speed) > 0.02 * read.speed ? `the meta walks at ${meta.ground_speed_art_px_per_s} art px a second, the log at ${read.speed}` : undefined;
        const trusted = stranger === undefined && read.fps >= STEPS_MIN_FPS && read.stances >= MIN_STANCES && perStep >= STANCES_PER_STEP.min && perStep <= STANCES_PER_STEP.max;
        const value = { ...share(read.slip), of_it_held: share(read.held), of_it_slid: share(read.slid), stances: read.stances, steps: Number(read.steps.toFixed(1)), fps: Number(read.fps.toFixed(1)) };
        const doubt = stranger ?? (read.fps < STEPS_MIN_FPS ? `a take of ${value.fps} frames a second hides what a held picture does`
          : `${read.stances} planted feet over ${value.steps} steps: too few, or the feet were not told apart`);
        add('step-slip', trusted && read.slip.median <= STEP_SLIP_MAX + 1e-9 && read.slip.worst <= STEP_SLIP_MAX + 1e-9, trusted ? value : { ...value, unread: doubt }, slipBar);
      } catch (error) {
        add('step-slip', false, why(error), slipBar);
      }
    }
  }
  if (!cells) add('sheet-shadow', false, unread, shadowBar);
  else {
    const found = cells.flatMap((c, i) => (c.shadow > widest(c.width) ? [i] : []));
    add('sheet-shadow', found.length === 0, { widest: Number(Math.max(...cells.map((c) => (c.shadow * 128) / c.width)).toFixed(1)), pictures_with_a_shadow: found }, shadowBar);
  }
  return checks;
}
