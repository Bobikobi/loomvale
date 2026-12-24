/**
 * The two lines that let a front walk show more than 30 drawings a second (`CLIP_LIMITS.POSES_PER_S_MAX`), up to one a frame of a 60 Hz screen: `drawing-blink` and `step-change`.
 *
 * Thirty a second keeps every drawing up for two frames of the screen, because a drawing seen for one frame between two that differ from it reads as a flicker. A walk of many close
 * drawings has no such drawing: each lies between its neighbours. So both lines ask for that on the sheet itself, in every drawing and over the join from the last to the first:
 * - `drawing-blink`: the share of the figure that changes for one drawing and is back in the next. It sees a body that drops for one frame and a shade that switches on and off.
 * - `step-change`: how much the step of a hand or a foot differs from its step before, in pixels of the sheet. It sees a limb that jumps at a join, which the first line does not.
 *
 * The hands cannot be read from pixels, so the sheet brings its joints (`--joints`), bound to it by the picture's sha256. A number that cannot be read fails, it is never a notice.
 * Read on the front view alone: a figure seen from the side moves more a drawing (a good side jog blinks 20.7 %), so side and back sheets stay at 30 until their own number is measured.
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
/** The bodies the two bars were measured on: her walks. A run or a sneak stays at 30. */
const WALKS: ReadonlySet<string> = new Set(['figure-walk', 'figure-slow_walk']);
/** Two pixels differ when one is drawn and the other is not, or their three channels differ by more than this together. */
const COLOUR_STEP = 60;
const DRAWN_ALPHA = 127;
/** Fewer drawings than this have no neighbours to compare: the one before and the one after are the same. */
const MIN_CELLS = 3;
const SOURCE = 'tools/src/clip-gate-many.ts; DECISIONS 2026-12-24';

export type Point = readonly [number, number];
/** Where the hands and feet are in one cell, pixels of the sheet. The order of the points is the same in every cell. */
export interface JointCell { hands: readonly Point[]; feet: readonly Point[] }
/** A sheet's joints file: the picture it belongs to and one entry a cell. */
export interface SheetJoints { sheet_sha256: string; cells: readonly JointCell[] }

const at = (n: number, k: number): number => ((k % n) + n) % n;

/** The largest blink of a looping one-row sheet, and the cell it is in. */
export function readBlink(png: PNG, size = png.height): { worst: number; cell: number } {
  const count = png.width / size;
  if (!Number.isInteger(count) || count < MIN_CELLS) throw new Error(`the sheet is ${png.width} x ${png.height}: one row of at least ${MIN_CELLS} cells ${size} px wide is wanted (--cell-width)`);
  const index = (n: number, x: number, y: number): number => (y * png.width + at(count, n) * size + x) * 4;
  const drawn = (i: number): boolean => png.data[i + 3]! > DRAWN_ALPHA;
  const differ = (a: number, b: number): boolean => {
    if (drawn(a) !== drawn(b)) return true;
    return drawn(a) && [0, 1, 2].reduce((sum, c) => sum + Math.abs(png.data[a + c]! - png.data[b + c]!), 0) > COLOUR_STEP;
  };
  let figure = 0;
  const blinks = Array.from({ length: count }, (_, n) => {
    let blink = 0;
    for (let y = 0; y < png.height; y++) for (let x = 0; x < size; x++) {
      const [before, here, after] = [index(n - 1, x, y), index(n, x, y), index(n + 1, x, y)];
      if (drawn(here)) figure++;
      if (differ(before, here) && differ(here, after) && !differ(before, after)) blink++;
    }
    return blink;
  });
  if (figure === 0) throw new Error('the sheet is empty');
  const most = Math.max(...blinks);
  return { worst: (most * count) / figure, cell: blinks.indexOf(most) };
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

export interface ManyInputs { sheet?: Buffer; cellWidth?: number; joints?: string }

/** `drawing-blink` and `step-change` of one sheet. `poses` is the count the clip says it plays: a sheet of another count is not the one filmed. */
export function checkDrawings({ sheet, cellWidth, joints }: ManyInputs, poses?: number): Check[] {
  const line = (id: string, bar: string, read: () => { pass: boolean; value: unknown }): Check => {
    try {
      return { id, ...read(), bar, source: SOURCE };
    } catch (error) {
      return { id, pass: false, value: (error as Error).message, bar, source: SOURCE };
    }
  };
  const cellsOf = (): { bytes: Buffer; png: PNG; size: number; count: number } => {
    if (!sheet) throw new Error('no --sheet');
    const png = PNG.sync.read(sheet);
    const size = cellWidth ?? png.height;
    const count = png.width / size;
    if (poses !== undefined && count !== poses) throw new Error(`the sheet has ${count} cells and the clip plays ${poses} poses`);
    return { bytes: sheet, png, size, count };
  };
  return [
    line('drawing-blink', `at most ${BLINK_MAX * 100}% of the figure changes for one drawing and comes back`, () => {
      const { png, size } = cellsOf();
      const { worst, cell } = readBlink(png, size);
      return { pass: worst <= BLINK_MAX, value: { percent: Number((worst * 100).toFixed(1)), cell } };
    }),
    line('step-change', `a hand's or a foot's step differs from the one before by at most ${STEP_CHANGE_MAX_PX} px of the sheet`, () => {
      const { bytes, count } = cellsOf();
      if (joints === undefined) throw new Error('no --joints: the hands cannot be read from the pixels');
      const { worst, part, cell } = readStepChange(parseJoints(joints, bytes, count).cells);
      return { pass: worst <= STEP_CHANGE_MAX_PX, value: { px: Number(worst.toFixed(1)), part, cell } };
    }),
  ];
}

/** `poses-per-second`, and over 30 on a front walk the two lines above: it passes there only when both hold. */
export function checkPosesPerSecond(posesPerS: number | undefined, { body, view, poses }: { body?: string; view?: string; poses?: number }, inputs: ManyInputs, source: string): Check[] {
  const id = 'poses-per-second';
  const value = posesPerS === undefined ? 'missing' : Number(posesPerS.toFixed(2));
  const plain = `at most ${CLIP_LIMITS.POSES_PER_S_MAX}`;
  const few = posesPerS !== undefined && posesPerS <= CLIP_LIMITS.POSES_PER_S_MAX + 1e-9;
  if (few || posesPerS === undefined || view !== 'front' || !WALKS.has(body ?? '')) return [{ id, pass: few, value, bar: plain, source }];
  const read = checkDrawings(inputs, poses);
  return [
    { id, pass: posesPerS <= MANY_POSES_PER_S_MAX + 1e-9 && read.every((c) => c.pass), value, bar: `${plain}; a front walk at most ${MANY_POSES_PER_S_MAX} when drawing-blink and step-change both hold`, source: `${source}; ${SOURCE}` },
    ...read,
  ];
}
