/**
 * The lines `pnpm clip:gate` reads from the frames themselves: `step-slip`, how far a planted foot moves over the ground while it stands, and `sheet-shadow`, a video's
 * drop shadow left under the drawn feet. Seen from the front or the back the cells alone give `foot-hold`, how far the ground passes under a sole that stays where it is. Inputs: the cells of the gait in the clip's own view (`--sheet`, one row of cells; `--cell-width` when they are not square) and, for `step-slip`, the log of a 60 frames a second take of the built game (`--steps`).
 *
 * Why a share of the step: a drift speed asks how fast the foot's ground place moves between the first and last frame of a stance. While one picture is held the
 * place moves with the body, so a stance cut inside a held picture reads the body's own speed (1.0), planted or not. The distance the foot moves over a whole stance does not depend on
 * where the stance is cut, and the step is the length it is seen against.
 *
 * The slip has two parts. `of_it_slid` is the drawing's: the foot's place from picture to picture. It holds the bar, in art px. `of_it_held` is the body riding on while one picture stays up: the
 * number of poses in a step and the screen's refresh make it, no drawing can change it, so it is printed with no bar.
 *
 * A clip about something else than its walk, whose walk sheets the `compare` line proved to be develop's, shows the walk the game ships. When that walk itself is over the bar, `step-slip` holds the
 * clip to today's game: the log of the other take of the pair (`compare.steps`), read on the same cells. The bar is then the most today's walk reads whatever moment its pictures change at against
 * the screen's frames (`MOMENTS`): that is the measure's own spread, for the same walk read twice differs by nothing else.
 *
 * A walk sheet a decision entry names may slide up to the number written there (`clip-gate-known.ts`): the line passes and says so, the number and the bar side by side.
 *
 * The sheet is one cycle of the gait, and the meta's `steps_per_cycle` says how many steps it holds. It has no default: a line that needs it and does not find it fails.
 *
 * The log is `{ rows: [...] }`, one row a frame: `tex` and `frame` (sheet and picture), `flip`, `x` (the body's place, world units), `dw` (the cell's drawn width in the same units), `ox` (the
 * anchor's share of the cell), `bpx`, `bpy` and `speed` (the body's place in art px, art px a second), `moving`, `take`. Beside `rows`, `build` is the build it was taken on (`buildSha`,
 * `clip-gate-subject.ts`): owed only where two takes are held to each other.
 */
import type { PNG } from 'pngjs';

import { FIGURE_ART_H } from '../../game/src/contact';
import type { Check } from './clip-gate.js';
import { type Footfalls, footfalls } from './clip-gate-footfalls.js';
import type { KnownSlip } from './clip-gate-known.js';

/** How far a clip's pace may sit from the game's, as a share (the order of 2026-12-08). */
export const PACE_TOLERANCE = 0.02;
/** The most the drawing may slide a planted foot over the ground in one stance, art px, the worst foot (the ruling of 2026-12-23; until then the whole slip was held to 0.1 of a step). */
export const STEP_SLID_MAX_ART_PX = 1;
/** The most ground that may pass under a sole that stays on its row, art px, front and back views: less than a pose of any gait covers, so a sole may keep its row for one pose only. */
export const FOOT_HOLD_MAX_ART_PX = 2;
/** The gaits with a float: a foot need not stay down for the whole step, so it can hold the ground in every view. The others keep a foot down all the time. */
const FLOATS: readonly string[] = ['figure-walk', 'figure-run'];
/** How far a leg reaches over the ground from landing to lift, share of the standing height, at the most (a lunge), and what of it the picture shows toward the viewer: the sine of the 35 degrees figures are drawn from. */
const REACH_SHARE = 0.65;
const TOWARD_VIEWER = Math.sin((35 * Math.PI) / 180);
/** Below this a take hides what a held picture does (two frames of 60 a second are one frame of 30), so its slip reads too low. */
export const STEPS_MIN_FPS = 55;
/** The fewest planted feet a verdict stands on. */
const MIN_STANCES = 12;
/** Planted feet found against the steps the pictures make: outside this the reader has lost feet or split them. */
const STANCES_PER_STEP = { min: 0.75, max: 1.5 } as const;
/** How many moments of the picture change today's walk is read at, spread evenly over its cycle, to know how far two takes of one walk read apart. */
const MOMENTS = 64;
/** How far the length of a step may differ between the two takes of a pair, as a share: a log of 24 steps reads it to a picture, a fiftieth. A body that outruns its feet by more than this is not today's walk. */
const SAME_STEP = 0.05;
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

/** Front and back views, in pixels of a 128 px cell: how far above the cycle's lowest row a foot still counts as near the ground, the rows of its lowest part that are its sole, and how far a sole that keeps its row may move up or down. */
const SOLE = { near: 4, rows: 3, still: 1 } as const;
/** A sole in one picture: its lowest row, and its first and last column. */
interface Sole { row: number; from: number; to: number }

/**
 * Front and back views: the most poses in a row that one sole keeps its row, and the poses whose ground passes under it meanwhile (all of them when it never leaves). The body moves up or down the
 * screen there, so a foot that holds the ground changes its row by the ground a pose covers; one that keeps its row slides with the body. A sole keeps its row within one pixel; two poses a pixel
 * apart are no slide, a foot comes down that way in its last pose before it lands. A foot that rises by a part of the ground is not caught: it left the row.
 */
export function soleOnItsRow(png: PNG, size = png.height): { poses: number; passes: number } {
  const count = png.width / size;
  if (!Number.isInteger(count) || count < 1) throw new Error(`the sheet is ${png.width} x ${png.height}: one row of cells ${size} px wide is wanted (--cell-width)`);
  const k = png.height / 128;
  const still = Math.max(1, Math.round(SOLE.still * k));
  const opaque = (n: number, x: number, y: number): boolean => png.data[(y * png.width + n * size + x) * 4 + 3]! > ALPHA;
  /** the lowest drawn row of each column, -1 for an empty one */
  const lows = Array.from({ length: count }, (_, n) => Array.from({ length: size }, (_v, x) => {
    let y = png.height - 1;
    while (y >= 0 && !opaque(n, x, y)) y--;
    return y;
  }));
  const ground = Math.max(...lows.flat());
  if (ground < 0) throw new Error('the sheet has no drawn pixel');
  const soles = lows.map((low): Sole[] => {
    const feet: number[][] = [];
    low.forEach((y, x) => {
      if (y < ground - SOLE.near * k) return;
      const last = feet[feet.length - 1];
      if (last && last[last.length - 1] === x - 1) last.push(x);
      else feet.push([x]);
    });
    return feet.map((xs) => {
      const row = Math.max(...xs.map((x) => low[x]!));
      const sole = xs.filter((x) => low[x]! > row - SOLE.rows * k);
      return { row, from: sole[0]!, to: sole[sole.length - 1]! };
    });
  });
  /** columns two soles share, when they are at least half of the narrower one: the same foot, even when the other foot touches it */
  const shared = (a: Sole, b: Sole): number => {
    const both = Math.min(a.to, b.to) - Math.max(a.from, b.from) + 1;
    return both * 2 >= Math.min(a.to - a.from, b.to - b.from) + 1 ? both : 0;
  };
  let best = { poses: 0, passes: 0 };
  for (let first = 0; first < count; first++) for (const start of soles[first]!) {
    const kept = [start];
    let next: Sole | undefined = start;
    while (kept.length <= count) {
      const at: Sole = next;
      const rows = kept.map((s) => s.row);
      next = soles[(first + kept.length) % count]!.filter((s) => shared(at, s) > 0 && Math.max(...rows, s.row) - Math.min(...rows, s.row) <= still).sort((a, b) => shared(at, b) - shared(at, a))[0];
      if (!next) break;
      kept.push(next);
    }
    // still there after a whole cycle: the ground of every pose has passed under it, not of all but the first
    if (kept.length > count) return { poses: count, passes: count };
    const passes = kept.length === 2 && kept[0]!.row !== kept[1]!.row ? 0 : kept.length - 1;
    if (passes > best.passes || (passes === best.passes && kept.length > best.poses)) best = { poses: kept.length, passes };
  }
  return best;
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

/** Shares of the step, but for `step`: its length in art px. */
export interface StepSlip { tex: string; fps: number; speed: number; steps: number; step: number; stances: number; slip: { median: number; worst: number }; held: { median: number; worst: number }; slid: { median: number; worst: number } }

const over0 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** The steps the meta says one cycle holds. Never a default: a sheet of three or four footfalls counted as two reads a wrong step length. */
export const stepsPerCycle = (meta: { steps_per_cycle?: unknown } | undefined): number | undefined => (over0(meta?.steps_per_cycle) ? meta.steps_per_cycle : undefined);
export const NO_STEP_COUNT = 'the meta must give steps_per_cycle: the steps one cycle of the sheet holds';

/** Reads every planted foot of the take's steady sideways stretches. Throws when the log or the sheet cannot be read together. */
export function readSteps(rows: readonly Row[], cells: readonly Cell[], stepsPerCycle: number): StepSlip {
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
  return { tex, speed: top, fps: (top * frames) / artPx, steps, step: artPx / steps, stances: stances.length, slip: both('slip'), held: both('held'), slid: both('slid') };
}

const share = (v: { median: number; worst: number }): { median: number; worst: number } => ({ median: Number(v.median.toFixed(3)), worst: Number(v.worst.toFixed(3)) });
const why = (error: unknown): string => (error as Error).message;

/** The same take with its pictures changed at another moment: each frame shows the picture the ground covered asks for, `part` of a cycle later. The body's places stay as logged, their rounding to the screen's pixels included. */
function relaid(rows: readonly Row[], { tex, step }: StepSlip, count: number, stepsPerCycle: number, part: number): Row[] {
  const travel = (step * stepsPerCycle) / count;
  let path = 0;
  return rows.map((r, i) => {
    if (i > 0) path += Math.abs(r.bpx - rows[i - 1]!.bpx);
    return r.tex === tex ? { ...r, frame: Math.floor(path / travel + part * count) % count } : r;
  });
}

/** Whether the planted feet found do not fit the steps the pictures make: lost, or split. */
const lost = (read: StepSlip): boolean => read.stances / read.steps < STANCES_PER_STEP.min || read.stances / read.steps > STANCES_PER_STEP.max;
const slidOf = (read: StepSlip): { median: number; worst: number } => ({ median: read.slid.median * read.step, worst: read.slid.worst * read.step });
const cut = (v: { median: number; worst: number }): { median: number; worst: number } => ({ median: Number(v.median.toFixed(2)), worst: Number(v.worst.toFixed(2)) });

/** Today's game on the same walk, given only when the `compare` line proved the walk sheets of both builds to be develop's. */
export interface StepsToday {
  /** the log of the other clip of the pair; without it the clip keeps the bar of a walk */
  log?: string;
  /** why that log could not be read */
  problem?: string;
  /** whether the cells given by `--sheet` are the picture develop holds for this sheet of the log */
  shipped: (tex: string) => boolean;
  /** whether the cells read for a front or back view are a shipped walk sheet at the width used */
  shippedHold?: (width: number) => boolean;
}

/** What the clip's take is held to by today's: the most today's walk slides at any moment of its picture change. `problem` when the two takes cannot stand beside each other. */
function besideToday(ours: StepSlip, today: StepsToday, cells: readonly Cell[], stepsPerCycle: number): { problem: string } | { own: StepSlip; most: { median: number; worst: number }; readings: number; lost: boolean } {
  if (today.problem !== undefined) return { problem: today.problem };
  if (today.log === undefined) return { problem: 'compare.steps names no log of the clip beside it' };
  if (!today.shipped(ours.tex)) return { problem: `--sheet is not develop's picture of ${ours.tex}` };
  try {
    const { rows } = JSON.parse(today.log) as { rows: Row[] };
    const own = readSteps(rows, cells, stepsPerCycle);
    if (own.tex !== ours.tex) return { problem: `the clip beside it shows ${own.tex}, this one ${ours.tex}` };
    if (own.fps < STEPS_MIN_FPS || own.stances < MIN_STANCES) return { problem: `the take beside it gives no reading: ${own.stances} planted feet at ${own.fps.toFixed(1)} frames a second` };
    if (Math.abs(own.speed - ours.speed) > 0.02 * own.speed) return { problem: `the take beside it goes ${own.speed.toFixed(1)} art px a second, this one ${ours.speed.toFixed(1)}` };
    if (Math.abs(own.step - ours.step) > SAME_STEP * own.step) return { problem: `a step covers ${own.step.toFixed(1)} art px in the take beside it, ${ours.step.toFixed(1)} in this one` };
    const reads = [own, ...Array.from({ length: MOMENTS }, (_, i) => readSteps(relaid(rows, own, cells.length, stepsPerCycle, i / MOMENTS), cells, stepsPerCycle))];
    // the feet of today's walk are not told apart when its own take says so, or most of its moments; one odd moment excuses nobody, and a walk that is read well is judged by its good readings only
    const unread = lost(own) || reads.filter(lost).length * 2 > reads.length;
    const kept = unread ? reads : reads.filter((r) => !lost(r));
    const slid = kept.map(slidOf);
    return { own, most: { median: Math.max(...slid.map((v) => v.median)), worst: Math.max(...slid.map((v) => v.worst)) }, readings: kept.length, lost: unread };
  } catch (error) {
    return { problem: `the log of the clip beside it: ${why(error)}` };
  }
}

/** What the command line gives: the sheet's pixels (or why there are none) and the log's text. */
export interface StepInputs { sheet?: PNG; cellWidth?: number; log?: string }
/** Why the cells may not be read for this meta: the sheet is another take's, or the count named is no count. */
function countProblem(meta: StepMeta, pictures: number): string | undefined {
  if (over0(meta.poses) && meta.poses !== pictures) return `the meta names ${meta.poses} poses, the sheet has ${pictures} pictures`;
  if (meta.steps_per_cycle !== undefined && !over0(meta.steps_per_cycle)) return `steps_per_cycle is ${JSON.stringify(meta.steps_per_cycle)}: a positive number is wanted`;
  return undefined;
}

/** The cells read for this meta: their count of steps, or why they may not be read. */
export function readCount(meta: StepMeta, sheet: PNG, cellWidth: number | undefined, view: string | undefined): { read?: Footfalls; wrong?: string } {
  const wrong = countProblem(meta, sheet.width / (cellWidth ?? sheet.height));
  if (wrong !== undefined) return { wrong };
  const read = footfalls(sheet, cellWidth, view);
  return read ? { read } : {};
}

/**
 * The `footfalls` line: the count read from the cells beside the one the meta names, as `steps_per_cycle` and as the steps a second of its own `compare` block over
 * `cycle_ms`. Both numbers are printed when they differ. Cells that give no reading leave the meta's count to stand.
 */
function footfallsLine(read: Footfalls | undefined, meta: StepMeta, wrong: string | undefined): Check {
  const id = 'footfalls';
  const bar = `the steps one cycle of the sheet holds, read from its cells, is the meta's steps_per_cycle and its compare.ours.steps_per_s over cycle_ms (within ${PACE_TOLERANCE * 100}%)`;
  const source = 'the order of 2026-12-26, tools/src/clip-gate-footfalls.ts';
  if (wrong !== undefined) return { id, pass: false, value: wrong, bar, source };
  if (!read) return { id, pass: true, info: true, value: 'not read from the cells', bar, source };
  const ours = (meta.compare as { ours?: { steps_per_s?: unknown } } | undefined)?.ours?.steps_per_s;
  const cycle = over0(meta.cycle_ms) ? meta.cycle_ms : undefined;
  const named = stepsPerCycle(meta);
  const claims = [named, over0(ours) && cycle !== undefined ? (ours * cycle) / 1000 : undefined].filter((v) => v !== undefined);
  const pass = claims.every((v) => Math.abs(v - read.count) <= PACE_TOLERANCE * read.count);
  const value = {
    cells: read.count, pictures: read.pictures, steps_per_cycle: named ?? 'not named',
    ...(cycle === undefined ? {} : { cells_steps_per_s: Number(((read.count * 1000) / cycle).toFixed(2)) }),
    ...(over0(ours) ? { compare_steps_per_s: ours } : {}),
  };
  return { id, pass, value, bar, source, ...(read.note === undefined ? {} : { note: read.note }) };
}

/** What the clip's meta says of the same body: a log or a sheet that disagrees belongs to another take. */
export interface StepMeta { steps_per_cycle?: unknown; poses?: unknown; cycle_ms?: unknown; ground_speed_art_px_per_s?: unknown; standing_height_art_px?: unknown; compare?: unknown }

/**
 * `foot-hold`, the front and back views of a figure's gait. A gait with a float must hold: the ground that passes under a sole on its row stays under the bar. A gait with a foot always down
 * cannot at a pace whose step is longer than the leg's reach as the picture shows it: its line prints the share of the step that must slide in any drawing, with no bar, until its pace is ruled on.
 */
function footHold(body: string, sheet: PNG | undefined, cellWidth: number | undefined, unread: string, meta: StepMeta, perCycle: number | undefined, noCount: string, today?: StepsToday): Check {
  const id = 'foot-hold';
  const source = 'the ruling of 2026-12-23 (DECISIONS), tools/src/clip-gate-steps.ts';
  const floats = FLOATS.includes(body);
  const bar = floats ? `at most ${FOOT_HOLD_MAX_ART_PX} art px of ground under a sole that stays on its row: while a foot is down it rises or falls in the cell by the ground a pose covers`
    : 'no bar: a gait with a foot always down cannot hold toward or away from the viewer at this pace; must_slide is the least share of a step any drawing slides';
  const fail = (value: unknown): Check => ({ id, pass: false, value, bar, source });
  if (!sheet) return fail(unread);
  const { poses, cycle_ms: cycle, ground_speed_art_px_per_s: speed } = meta;
  if (!over0(poses) || !over0(cycle) || !over0(speed)) return fail('the meta must give poses, cycle_ms and ground_speed_art_px_per_s');
  try {
    const held = soleOnItsRow(sheet, cellWidth);
    const count = sheet.width / (cellWidth ?? sheet.height);
    if (count !== poses) return fail(`the meta names ${poses} poses, the sheet has ${count} pictures`);
    const pose = (speed * cycle) / 1000 / poses;
    const value = { slides_art_px: Number((held.passes * pose).toFixed(1)), poses_on_one_row: held.poses, pose_art_px: Number(pose.toFixed(2)) };
    if (held.poses === 0) return fail({ ...value, unread: 'no sole was found' });
    const shipped = today?.shippedHold?.(cellWidth ?? sheet.height);
    const heldBar = "The reading is held to today's game because the walk sheet is develop's byte for byte.";
    if (floats) return shipped
      ? { id, pass: true, info: true, value, bar: heldBar, source: 'the ruling of 2026-12-28 (DECISIONS), tools/src/clip-gate-steps.ts' }
      : { id, pass: held.passes * pose <= FOOT_HOLD_MAX_ART_PX + 1e-9, value, bar, source };
    if (perCycle === undefined) return fail({ ...value, unread: noCount });
    const step = (pose * poses) / perCycle;
    const reach = REACH_SHARE * TOWARD_VIEWER * (over0(meta.standing_height_art_px) ? meta.standing_height_art_px : FIGURE_ART_H);
    return { id, pass: true, info: true, value: { ...value, step_art_px: Number(step.toFixed(1)), must_slide: Number(Math.max(0, 1 - reach / step).toFixed(2)) }, bar, source, ...(shipped ? { note: heldBar } : {}) };
  } catch (error) {
    return fail(why(error));
  }
}

/** The lines. `count` asks for the `footfalls` line, of a figure or a townsperson, and names the clip's view. A missing or unreadable input fails: a clip whose feet were not read has not passed. `hold` names the gait of a front or back view, `today` the take beside a clip about something else than its walk. */
export function checkSteps({ sheet, cellWidth, log }: StepInputs, { slip = true, hold, meta = {}, today, known, count }: { slip?: boolean; hold?: string; meta?: StepMeta; today?: StepsToday; known?: (tex: string) => KnownSlip | undefined; count?: { view?: string } } = {}): Check[] {
  const source = 'the rulings of 2026-12-22 and 2026-12-23 (DECISIONS), tools/src/clip-gate-steps.ts';
  const shadowBar = `no flat dark band wider than ${SHADOW.wide} px of a 128 px cell under the feet, any picture (a video's drop shadow left in the cells)`;
  const slipBar = `the drawing slides a planted foot at most ${STEP_SLID_MAX_ART_PX} art px in one stance, the worst foot (slid_art_px); of_it_held is the pose count and the screen, no bar; read from a take of ${STEPS_MIN_FPS} frames a second or more`;
  let cells: Cell[] | undefined;
  let unread = 'no --sheet: the cells of the gait';
  if (sheet) {
    try {
      cells = readCells(sheet, cellWidth);
    } catch (error) {
      unread = why(error);
    }
  }
  const checks: Check[] = [];
  const add = (id: string, pass: boolean, value: unknown, bar: string): void => void checks.push({ id, pass, value, bar, source });
  const { read, wrong } = count && cells ? readCount(meta, sheet!, cellWidth, count.view) : {};
  if (count && cells) checks.push(footfallsLine(read, meta, wrong));
  // the cells stand in only for a count the meta leaves out, never for a wrong one
  const perCycle = meta.steps_per_cycle === undefined ? read?.count : stepsPerCycle(meta);
  if (slip) {
    if (!cells) add('step-slip', false, unread, slipBar);
    else if (log === undefined) add('step-slip', false, 'no --steps: the log of a 60 frames a second take', slipBar);
    else if (perCycle === undefined) add('step-slip', false, wrong ?? NO_STEP_COUNT, slipBar);
    else {
      try {
        const read = readSteps((JSON.parse(log) as { rows: Row[] }).rows, cells, perCycle);
        const stranger = typeof meta.poses === 'number' && meta.poses !== cells.length ? `the meta names ${meta.poses} poses, the sheet has ${cells.length} pictures`
          : typeof meta.ground_speed_art_px_per_s === 'number' && Math.abs(meta.ground_speed_art_px_per_s - read.speed) > 0.02 * read.speed ? `the meta walks at ${meta.ground_speed_art_px_per_s} art px a second, the log at ${read.speed}` : undefined;
        const readable = stranger === undefined && read.fps >= STEPS_MIN_FPS && read.stances >= MIN_STANCES;
        const slid = slidOf(read);
        const value = { slid_art_px: cut(slid), step_art_px: Number(read.step.toFixed(1)), ...share(read.slip), of_it_held: share(read.held), of_it_slid: share(read.slid), stances: read.stances, steps: Number(read.steps.toFixed(1)), fps: Number(read.fps.toFixed(1)) };
        const doubt = stranger ?? (read.fps < STEPS_MIN_FPS ? `a take of ${value.fps} frames a second hides what a held picture does`
          : `${read.stances} planted feet over ${value.steps} steps: too few, or the feet were not told apart`);
        const seen = readable && !lost(read) ? value : { ...value, unread: doubt };
        const passes = readable && !lost(read) && slid.worst <= STEP_SLID_MAX_ART_PX + 1e-9;
        // only a take that is read well: a sheet's number says nothing of feet that were not told apart
        const named = passes || !readable || lost(read) ? undefined : known?.(read.tex);
        const allowed = named !== undefined && cut(slid).worst <= named.at_most; // the number the gate prints is the one an entry copies
        const beside = passes || allowed || !readable || !today ? undefined : besideToday(read, today, cells, perCycle);
        if (allowed) {
          checks.push({ id: 'step-slip', pass: true, value: seen, bar: slipBar, source,
            note: `known exception ${named.at_most} art px, bar ${STEP_SLID_MAX_ART_PX} art px: over the bar and named in ${named.entry}, not a good number` });
        } else if (beside === undefined) add('step-slip', passes, named === undefined ? seen : { ...seen, known: `over its own number too: at most ${named.at_most} art px, ${named.entry}` }, slipBar);
        else if ('problem' in beside) add('step-slip', false, { ...seen, today: beside.problem }, slipBar);
        else {
          const { own, most, readings } = beside;
          // feet the reader does not tell apart in today's walk either count neither for nor against the clip
          const held = (!lost(read) || beside.lost) && slid.median <= most.median + 1e-9 && slid.worst <= most.worst + 1e-9;
          const shipped = slidOf(own).worst > STEP_SLID_MAX_ART_PX ? `the shipped walk itself is over the bar of ${STEP_SLID_MAX_ART_PX} art px; this clip is not about it` : `the shipped walk is within the bar of ${STEP_SLID_MAX_ART_PX} art px`;
          add('step-slip', held, { ...seen, today: { slid_art_px: cut(slidOf(own)), at_most: cut(most), stances: own.stances, steps: Number(own.steps.toFixed(1)) }, shipped },
            `bar ${cut(most).worst} = today's highest of ${readings} readings (its own take, and that take at up to ${MOMENTS} moments of the picture change): no worse than today, not a good number; a clip about its walk is held to ${STEP_SLID_MAX_ART_PX} art px`);
        }
      } catch (error) {
        add('step-slip', false, why(error), slipBar);
      }
    }
  }
  if (hold !== undefined) checks.push(footHold(hold, cells && sheet, cellWidth, unread, meta, perCycle, wrong ?? NO_STEP_COUNT, today));
  if (!cells) add('sheet-shadow', false, unread, shadowBar);
  else {
    const found = cells.flatMap((c, i) => (c.shadow > widest(c.width) ? [i] : []));
    add('sheet-shadow', found.length === 0, { widest: Number(Math.max(...cells.map((c) => (c.shadow * 128) / c.width)).toFixed(1)), pictures_with_a_shadow: found }, shadowBar);
  }
  return checks;
}
