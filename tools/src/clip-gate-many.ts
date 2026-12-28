/**
 * The two lines that let a front walk, and the slow walk from the side, show more than 30 drawings a second (`CLIP_LIMITS.POSES_PER_S_MAX`), up to one a frame of a 60 Hz screen: `drawing-blink` and `step-change`.
 *
 * Thirty a second keeps every drawing up for two frames of the screen, because a drawing seen for one frame between two that differ from it reads as a flicker. A walk of many close
 * drawings has no such drawing: each lies between its neighbours. So both lines ask for that on the sheet itself, in every drawing and over the join from the last to the first:
 * - `drawing-blink`: the share of the figure that changes for one drawing and is back in the next. It sees a body that drops for one frame and a shade that switches on and off.
 * - `step-change`: how much the step of a hand or a foot differs from its step before, in pixels of the sheet. It sees a limb that jumps at a join, which the first line does not.
 *
 * The hands cannot be read from pixels, so the sheet brings its joints (`--joints`), bound to it by the picture's sha256. A number that cannot be read fails, it is never a notice.
 * From the side the bars hold for the slow walk alone. Hers, 28 drawings with 2.7 px of ground a drawing, blinks 5.5 % with a step change of 2.3 px; a refused side sheet with about the same ground a drawing,
 * whose head flashes out for one drawing, blinks 17.1 %. A good side jog of 28 drawings blinks 20.7 %: its limbs cross 7 px a drawing, more than their own width, so this number cannot tell it from a bad
 * one. The side jog stays at 30, and so does every back sheet until one is measured.
 */
import { createHash } from 'node:crypto';

import { PNG } from 'pngjs';

import type { Check } from './clip-gate.js';
import { CLIP_LIMITS } from './standards/clip-score.js';

/** One drawing a frame of a 60 Hz screen: the most a sheet may show. */
export const MANY_POSES_PER_S_MAX = 60;
/** The most of the figure that may change for one drawing alone, as a share of its mean drawn pixels. */
export const BLINK_MAX = 0.1;
/** The most a hand's or a foot's step may differ from its step before, in pixels of the sheet. */
export const STEP_CHANGE_MAX_PX = 5;
/** The bodies the two bars were measured on, her walks, each with the views it was measured in (as a clip's meta names them). A run or a sneak stays at 30. */
const WALKS: Readonly<Record<string, readonly string[]>> = { 'figure-walk': ['front'], 'figure-slow_walk': ['front', 'side'] };
/** Whether a sheet of this body and view may show more than 30 drawings a second when both numbers hold. */
export const mayShowMany = (body?: string, view?: string): boolean => view !== undefined && (WALKS[body ?? ''] ?? []).includes(view);
/** Two pixels differ when one is drawn and the other is not, or their three channels differ by more than this together. */
const COLOUR_STEP = 60;
const DRAWN_ALPHA = 127;
/** Fewer drawings than this have no neighbours to compare: the one before and the one after are the same. */
const MIN_CELLS = 3;
const SOURCE = 'tools/src/clip-gate-many.ts; DECISIONS 2026-12-24 and 2026-12-28';

export type Point = readonly [number, number];
/** Where the hands and feet are in one cell, pixels of the sheet. The order of the points is the same in every cell. */
export interface JointCell { hands: readonly Point[]; feet: readonly Point[] }
/** A sheet's joints file: the picture it belongs to and one entry a cell. */
export interface SheetJoints { sheet_sha256: string; cells: readonly JointCell[] }

const at = (n: number, k: number): number => ((k % n) + n) % n;

/** How the cells lie on the sheet: `cols` a row, `rows` rows, read row by row. */
interface Grid { width: number; height: number; cols: number; rows: number }

/** The grid of a sheet of cells `width` x `height`; one row as high as the picture when no height is named. */
function gridOf(png: PNG, width = png.height, height = png.height): Grid {
  const [cols, rows] = [png.width / width, png.height / height];
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols * rows < MIN_CELLS) throw new Error(`the sheet is ${png.width} x ${png.height}: at least ${MIN_CELLS} whole cells of ${width} x ${height} px are wanted (--cell-width)`);
  return { width, height, cols, rows };
}

/** The largest blink of a looping sheet, and the cell it is in. `count` is how many cells are drawn, all of them unless the last row is not full. */
export function readBlink(png: PNG, cellWidth?: number, cellHeight?: number, count?: number): { worst: number; cell: number } {
  const { width: size, height, cols, rows } = gridOf(png, cellWidth, cellHeight);
  count ??= cols * rows;
  const cells = count;
  const index = (n: number, x: number, y: number): number => {
    const cell = at(cells, n);
    return ((Math.floor(cell / cols) * height + y) * png.width + (cell % cols) * size + x) * 4;
  };
  const drawn = (i: number): boolean => png.data[i + 3]! > DRAWN_ALPHA;
  const differ = (a: number, b: number): boolean => {
    if (drawn(a) !== drawn(b)) return true;
    return drawn(a) && [0, 1, 2].reduce((sum, c) => sum + Math.abs(png.data[a + c]! - png.data[b + c]!), 0) > COLOUR_STEP;
  };
  let figure = 0;
  const blinks = Array.from({ length: cells }, (_, n) => {
    let blink = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
      const [before, here, after] = [index(n - 1, x, y), index(n, x, y), index(n + 1, x, y)];
      if (drawn(here)) figure++;
      if (differ(before, here) && differ(here, after) && !differ(before, after)) blink++;
    }
    return blink;
  });
  if (figure === 0) throw new Error('the sheet is empty');
  const most = Math.max(...blinks);
  return { worst: (most * cells) / figure, cell: blinks.indexOf(most) };
}

/** The largest change of step of any hand or foot over the loop, and where. */
export function readStepChange(cells: readonly JointCell[]): { worst: number; part: string; cell: number } {
  let found = { worst: -1, part: '', cell: 0 };
  for (const part of ['hands', 'feet'] as const) for (let p = 0; p < 2; p++) {
    const points = cells.map((c) => c[part][p]!);
    for (let n = 0; n < points.length; n++) {
      const [a, b, c] = [points[at(points.length, n - 1)]!, points[n]!, points[at(points.length, n + 1)]!];
      const worst = Math.hypot(c[0] - 2 * b[0] + a[0], c[1] - 2 * b[1] + a[1]);
      if (worst > found.worst) found = { worst, part: `${part}[${p}]`, cell: n };
    }
  }
  return found;
}

const isPoint = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v));

/** The joints file of this very picture, or an error that says what is wrong with it. */
export function parseJoints(text: string, sheet: Buffer, count: number): SheetJoints {
  const joints = JSON.parse(text) as Partial<SheetJoints> | null;
  if (!joints || !Array.isArray(joints.cells)) throw new Error('the joints file holds { sheet_sha256, cells: [{ hands, feet }] }');
  if (joints.sheet_sha256 !== createHash('sha256').update(sheet).digest('hex')) throw new Error('the joints file is of another picture (sheet_sha256)');
  if (joints.cells.length !== count) throw new Error(`the joints file has ${joints.cells.length} cells, the sheet ${count}`);
  for (const [n, cell] of (joints.cells as Partial<JointCell>[]).entries()) for (const part of ['hands', 'feet'] as const) {
    const points = cell?.[part];
    if (!Array.isArray(points) || points.length !== 2 || !points.every(isPoint)) throw new Error(`the joints file's cell ${n} wants two ${part}, each [x, y]`);
  }
  return joints as SheetJoints;
}

/** How far a joint may lie from the figure it is of, px of the sheet: a hand's point is inside the sleeve or the palm, an ankle's inside the boot. */
const JOINT_REACH_PX = 6;

/** The first joint that is not on the figure of its own cell, in words; a file of zeros would otherwise read as limbs that never jump. */
export function strayJoint(png: PNG, joints: SheetJoints, cellWidth?: number, cellHeight?: number): string | undefined {
  const { width, height, cols } = gridOf(png, cellWidth, cellHeight);
  for (const [n, cell] of joints.cells.entries()) for (const part of ['hands', 'feet'] as const) for (const [p, [px, py]] of cell[part].entries()) {
    let near = false;
    for (let y = Math.max(0, Math.ceil(py - JOINT_REACH_PX)); y <= Math.min(height - 1, py + JOINT_REACH_PX) && !near; y++) for (let x = Math.max(0, Math.ceil(px - JOINT_REACH_PX)); x <= Math.min(width - 1, px + JOINT_REACH_PX) && !near; x++)
      near = png.data[((Math.floor(n / cols) * height + y) * png.width + (n % cols) * width + x) * 4 + 3]! > DRAWN_ALPHA;
    if (!near) return `${part}[${p}] of cell ${n} lies more than ${JOINT_REACH_PX} px off the figure`;
  }
  return undefined;
}

export interface ManyInputs { sheet?: Buffer; cellWidth?: number; cellHeight?: number; joints?: string }

/** `drawing-blink` and `step-change` of one sheet. `poses` is the count the clip says it plays: a sheet of another count is not the one filmed. */
export function checkDrawings({ sheet, cellWidth, cellHeight, joints }: ManyInputs, poses?: number): Check[] {
  const line = (id: string, bar: string, read: () => { pass: boolean; value: unknown }): Check => {
    try {
      return { id, ...read(), bar, source: SOURCE };
    } catch (error) {
      return { id, pass: false, value: (error as Error).message, bar, source: SOURCE };
    }
  };
  const cellsOf = (): { bytes: Buffer; png: PNG; count: number } => {
    if (!sheet) throw new Error('no --sheet');
    const png = PNG.sync.read(sheet);
    const { cols, rows } = gridOf(png, cellWidth, cellHeight);
    const count = poses ?? cols * rows;
    // only the last row of a grid may be short
    if (count > cols * rows || count <= cols * (rows - 1)) throw new Error(`the sheet has ${cols * rows} cells and the clip plays ${count} poses`);
    if (rows === 1 && count !== cols) throw new Error(`the sheet has ${cols} cells and the clip plays ${count} poses`);
    return { bytes: sheet, png, count };
  };
  return [
    line('drawing-blink', `at most ${BLINK_MAX * 100}% of the figure changes for one drawing and comes back`, () => {
      const { png, count } = cellsOf();
      const { worst, cell } = readBlink(png, cellWidth, cellHeight, count);
      return { pass: worst <= BLINK_MAX, value: { percent: Number((worst * 100).toFixed(1)), cell } };
    }),
    line('step-change', `a hand's or a foot's step differs from the one before by at most ${STEP_CHANGE_MAX_PX} px of the sheet`, () => {
      const { bytes, png, count } = cellsOf();
      if (joints === undefined) throw new Error('no --joints: the hands cannot be read from the pixels');
      const read = parseJoints(joints, bytes, count);
      const stray = strayJoint(png, read, cellWidth, cellHeight);
      if (stray) throw new Error(stray);
      const { worst, part, cell } = readStepChange(read.cells);
      return { pass: worst <= STEP_CHANGE_MAX_PX, value: { px: Number(worst.toFixed(1)), part, cell } };
    }),
  ];
}

/** `poses-per-second`, and over 30 on a walk that may show more (`mayShowMany`) the two lines above: it passes there only when both hold. */
export function checkPosesPerSecond(posesPerS: number | undefined, { body, view, poses }: { body?: string; view?: string; poses?: number }, inputs: ManyInputs, source: string): Check[] {
  const id = 'poses-per-second';
  const value = posesPerS === undefined ? 'missing' : Number(posesPerS.toFixed(2));
  const plain = `at most ${CLIP_LIMITS.POSES_PER_S_MAX}`;
  const few = posesPerS !== undefined && posesPerS <= CLIP_LIMITS.POSES_PER_S_MAX + 1e-9;
  if (few || posesPerS === undefined || !mayShowMany(body, view)) return [{ id, pass: few, value, bar: plain, source }];
  const read = checkDrawings(inputs, poses);
  return [
    { id, pass: posesPerS <= MANY_POSES_PER_S_MAX + 1e-9 && read.every((c) => c.pass), value, bar: `${plain}; a front walk or a side slow walk at most ${MANY_POSES_PER_S_MAX} when drawing-blink and step-change both hold`, source: `${source}; ${SOURCE}` },
    ...read,
  ];
}
