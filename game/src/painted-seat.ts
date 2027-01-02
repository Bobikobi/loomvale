import { coveringDepths, footprint, type ContactPoint, type FootprintOptions, type Support } from '../../tools/src/seat/footprint';

type RGB = readonly [number, number, number];
export type SeatMaterial = 'grass' | 'earth' | 'sand' | 'paving' | 'water';

export interface SeatBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SeatPose extends SeatBox, FootprintOptions {
  id: string;
  kind: string;
  airborne?: boolean;
}

export interface SeatGround {
  material(x: number, y: number): SeatMaterial;
  rgb(x: number, y: number): RGB;
}

interface SeatColumn {
  column: number;
  row: number;
  material: SeatMaterial;
  depth: number;
  reach: number;
  ground: RGB[];
  /** a built step: the ground does not colour it */
  laid?: boolean;
}

export interface Seat extends SeatBox {
  columns: SeatColumn[];
  blendsInk: boolean;
  heap: boolean;
  /** soil never draws a light line along its dark edge */
  keepsInk: boolean;
  shade: Uint8Array;
  soil: Uint8Array;
}

/** The export labels loose crown fragments as rocks and gives their cut edges foot lines. */
const AIRBORNE = new Set(['e10ce596eb80', '4485316644fb', 'fb2f02aae101']);
const SUPPORTS: Readonly<Record<string, readonly Support[]>> = {
  ec6e23acb1cc: [[0, 10], [24, 31]],
  '2b793c977061': [[13, 19], [34, 40], [59, 67]],
  c6f5af3d967d: [[0, 8], [21, 27]],
  '6a316925e780': [[0, 13], [24, 31]],
  '9c83c535f1c3': [[1, 13], [21, 27], [42, 48]],
  '75089b994d83': [[0, 5], [46, 54]],
  a5a5dbd63ac4: [[2, 15], [24, 34], [72, 86]],
  '91ac0e67063b': [[6, 11], [41, 52], [56, 61]],
  '4c0eb3e38c8f': [[26, 41], [77, 88], [95, 100]],
};

export function meetsSeat(a: SeatBox, b: SeatBox, pad = 0): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
}

export function seatOverlap(a: SeatBox, b: SeatBox): SeatBox | undefined {
  if (!meetsSeat(a, b)) return undefined;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
}

export const unseatedKey = (key: string): string => key.replace(/^seat[\da-f]+:/, '');

export function seatEligible(pose: Pick<SeatPose, 'id' | 'airborne'>): boolean {
  return !pose.airborne && !AIRBORNE.has(pose.id);
}

export function footprintOfSeat(pose: SeatPose, alpha: (x: number, y: number) => number): ContactPoint[] {
  if (!seatEligible(pose)) return [];
  const supports = pose.supports ?? SUPPORTS[pose.id];
  return footprint(pose.w, pose.h, alpha, { ...pose, supports });
}

export function seatMaterial(letter: string | undefined, meadow: boolean, [r, g, b]: RGB, heather = false): SeatMaterial {
  if (heather) return 'grass';
  if (letter === 's') return 'paving';
  if (letter === 'w' || b > r + 15) return 'water';
  if (letter === 'g') return meadow ? 'grass' : 'earth';
  if (r >= 215 && g >= 172 && b >= 99 && r - g >= 21) return 'sand';
  return meadow && letter === undefined ? 'grass' : 'earth';
}

const SUN = [45, 28, 13, 4, 0];
const SHADE = [51, 44, 35, 26, 18, 11, 6, 3, 1];
export const SEAT_REACH = 16;

function soilKernel(radius: number, back: number, front: number): readonly (readonly [number, number, number])[] {
  const out: [number, number, number][] = [];
  for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
    const range = Math.hypot(x, y);
    if (range > radius) continue;
    const loss = Math.floor((y >= 0 ? front : back) * (radius + 1 - range) / (radius + 1));
    if (loss > 0) out.push([x, y, loss]);
  }
  return out;
}

const SOIL = soilKernel(14, 5, 9);
const ROOT_SOIL = soilKernel(16, 7, 12);
const STONE_SOIL = soilKernel(14, 7, 12);
const HEAVY = /rock|stone|rubble|ruin|pillar|fence|post|statue|snag|stump|log|branch/;
/** The kinds whose pictures hold built steps, stairs and thresholds. */
const BUILT = new Set(['house', 'hut']);
/** A step is at least this wide; stone seen between two tufts is narrower. */
const STEP_WIDE = 10;

/** Whether the drawing shows stone from the foot of a column up. Its dark edge line and a warm rim are looked past: grey is stone, a rich colour is grass or timber. */
function stoneAtFoot(drawn: (column: number, row: number) => RGB, column: number, row: number): boolean {
  for (let d = 0; d < 6 && d <= row; d++) {
    const [r, g, b] = drawn(column, row - d);
    const lit = Math.max(r, g, b);
    if (lit < 100) continue;
    const colour = (lit - Math.min(r, g, b)) * 100;
    if (colour <= lit * 45) return true;
    if (colour > lit * 55) return false;
  }
  return false;
}

/**
 * Marks the columns of a built step: a broad run of stone at the foot, inside the sides of the picture. The ground colours none of it.
 * A narrower run is a wall's footing, and stone that runs off a side is a boulder at the corner: both sit like the rest.
 */
function laySteps(columns: readonly SeatColumn[], width: number, drawn: (column: number, row: number) => RGB): void {
  let run: SeatColumn[] = [];
  const end = (): void => {
    if (run.length >= STEP_WIDE && run[0]!.column > 0 && run.at(-1)!.column < width - 1) for (const c of run) c.laid = true;
    run = [];
  };
  for (const c of columns) {
    const stone = stoneAtFoot(drawn, c.column, c.row);
    // one column with no foot does not part a step
    if (!stone || (run.length && c.column > run.at(-1)!.column + 2)) end();
    if (stone) run.push(c);
  }
  end();
}

const clampByte = (n: number): number => Math.min(255, Math.max(0, n));
/** How much brighter than its own ink soil may make a root or a rock, on the mean: more reads as an outline. */
const SOIL_MEAN_RISE = 12;

export function makeSeat(pose: SeatPose, feet: readonly ContactPoint[], ground: SeatGround, drawn?: (column: number, row: number) => RGB): Seat | undefined {
  if (!feet.length) return undefined;
  const x = pose.x + feet[0]![0] - SEAT_REACH;
  const y = pose.y + Math.min(...feet.map(([, row]) => row)) - SEAT_REACH;
  const w = pose.x + feet.at(-1)![0] + SEAT_REACH + 1 - x;
  const h = pose.y + Math.max(...feet.map(([, row]) => row)) + SEAT_REACH + 1 - y;
  const shade = new Uint8Array(w * h);
  const soil = new Uint8Array(shade.length);
  const columns: SeatColumn[] = [];
  let seed = Math.imul(pose.x, 65537) ^ pose.y;
  for (const ch of pose.id.startsWith('sprite:') ? pose.kind : pose.id) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const cover = coveringDepths(feet, Math.max(...feet.map(([, row]) => row)) + 1, seed);
  const rooted = pose.rest === 'rooted';
  const big = rooted || (pose.kind.includes('rock') && feet.length >= 22);
  const small = !big && pose.rest !== 'embedded' && Math.max(pose.w, pose.h) <= 40;
  const heavy = HEAVY.test(pose.kind);
  const heap = /branch|heap/.test(pose.kind);
  const blendsInk = heap || pose.rest === 'lying' || pose.rest === 'embedded';
  let last = -2;
  let edge = -1;
  let flat = 0;

  for (const [i, [column, row]] of feet.entries()) {
    const wx = pose.x + column;
    const wy = pose.y + row;
    const material = ground.material(wx, wy + 1);
    if (material === 'water') continue;
    const bare = material !== 'grass';
    const phase = Math.floor(i / (2 + (seed >>> 16) % 4));
    const maxDepth = material === 'paving' ? 2 : rooted || pose.rest === 'embedded' || pose.rest === 'lying' ? 4 : heavy ? 8 : 3;
    let depth = 0;
    if (bare) {
      if (material === 'paving') depth = 1 + (cover[i]! + phase) % 2;
      else if (rooted) depth = 1 + (cover[i]! + phase + row) % 3 + Number(i < 3 || i >= feet.length - 3);
      else if (heavy) depth = maxDepth === 4 ? Math.max(2, cover[i]! - 3) : cover[i]!;
      else depth = 1 + (cover[i]! + phase) % 3;
      if (pose.kind.includes('bush') || pose.kind.includes('hearth')) depth = 0;
      if (depth > 0 && column === last + 1 && flat === 5 && row - depth === edge) depth += depth >= maxDepth ? -1 : 1;
    }
    flat = column === last + 1 && edge === row - depth ? flat + 1 : 1;
    last = column;
    edge = row - depth;
    const reach = 4 + ((Math.floor(column / 5) + pose.x + pose.y) % 5 + 5) % 5;
    const colours = bare ? Array.from({ length: Math.max(depth, 3) }, (_, d) => ground.rgb(wx, wy + d + 1)) : [];
    columns.push({ column, row, material, depth, reach, ground: colours });

    const cx = wx - x;
    const cy = wy - y;
    const jointRow = cy + 1 - Math.min(2, Math.floor(depth / 2));
    for (let dx = -4; dx <= 8; dx++) {
      const profile = dx < 0 ? SUN : SHADE;
      const end = (dx < 0 ? 4 : 8) - Math.abs(dx);
      for (let dy = 0; dy <= end; dy++) {
        const q = (jointRow + dy) * w + cx + dx;
        shade[q] = Math.max(shade[q]!, Math.floor(profile[dy]! * (10 - Math.abs(dx)) / 10));
      }
      // Extend underneath the foot to keep the joint closed when the meadow moves.
      for (let dy = 1; dy <= 4; dy++) {
        const q = (jointRow - dy) * w + cx + dx;
        shade[q] = Math.max(shade[q]!, Math.floor(profile[0]! * Math.max(0, 5 - dy - Math.abs(dx)) / 5));
      }
    }
    if (!bare) continue;
    const front = (cy + 1) * w + cx;
    if (material === 'paving' || material === 'sand') {
      for (const [i, loss] of [2, 4, 8, 15].entries()) {
        const q = (cy + i - 3) * w + cx;
        shade[q] = Math.max(shade[q]!, loss);
      }
    }
    shade[front] = Math.max(shade[front]!, 35);
    for (const [dx, dy, loss] of big ? (material === 'earth' ? ROOT_SOIL : STONE_SOIL) : SOIL) {
      const q = (cy + dy) * w + cx + dx;
      soil[q] = Math.max(soil[q]!, small && material === 'sand' ? Math.floor(loss / 2) : loss);
    }
  }

  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i;
    if (!shade[q] && !soil[q]) continue;
    const wx = x + i;
    const wy = y + j;
    const material = ground.material(wx, wy);
    if (material === 'grass' || material === 'water') soil[q] = 0;
    if (material === 'water') shade[q] = Math.floor(shade[q]! / 3);
    if (soil[q]) {
      const variation = ((wx * 13 ^ wy * 29 ^ (Math.floor(wx / 3) * 7 + Math.floor(wy / 2) * 31)) & 7) / 3 | 0;
      soil[q] = soil[q]! > variation + 1 ? soil[q]! + variation : 0;
    }
    shade[q] = Math.max(shade[q]!, soil[q]!);
  }
  if (!columns.length) return undefined;
  if (drawn && BUILT.has(pose.kind)) laySteps(columns, pose.w, drawn);
  return { x, y, w, h, shade, soil, columns, blendsInk, heap, keepsInk: rooted || pose.kind === 'rock' || pose.kind === 'stone' };
}

/** Lower bare-ground rows borrow the ground's colour while keeping the sprite's coverage. */
export function tintSeat(rgba: Uint8ClampedArray, stride: number, x: number, y: number, seat: Seat, shift?: (row: number) => number): void {
  for (const c of seat.columns) {
    if (c.material === 'grass') continue;
    for (let d = 0; d < c.depth + c.reach && d <= c.row; d++) {
      const row = c.row - d;
      const q = ((y + row) * stride + x + c.column + (shift?.(row) ?? 0)) * 4;
      tintSeatPixel(rgba, q, seat, c, d);
    }
  }
}

/** Tint one source pixel using the seat row it covers in the drawn pose. */
export function tintSeatPixel(rgba: Uint8ClampedArray, q: number, seat: Seat, c: SeatColumn, d: number): void {
  if (c.laid || c.material === 'grass' || d < 0 || d >= c.depth + c.reach || rgba[q + 3]! < 128) return;
  if (d >= c.depth) {
    const local = c.ground[2]!;
    const mean = Math.floor((local[0] + local[1] + local[2]) / 3);
    const weight = Math.floor(25 * (c.depth + c.reach - d) / c.reach);
    const value = Math.floor((rgba[q]! + rgba[q + 1]! + rgba[q + 2]!) / 3);
    for (let k = 0; k < 3; k++) {
      const target = clampByte(value + local[k]! - mean);
      rgba[q + k] = (rgba[q + k]! * (100 - weight) + target * weight + 50) / 100 | 0;
    }
  } else {
    let keep = c.material === 'sand' ? 85 + Math.floor(9 * d / Math.max(1, c.depth - 1))
      : c.material === 'paving' ? 71 + 9 * (d % 2) : 89 - Math.floor(23 * d / c.depth);
    if (seat.heap) keep = Math.min(keep, 72);
    const ground = c.ground[d]!;
    const cap = c.material !== 'paving' && seat.keepsInk
      ? Math.min(ground[0] + ground[1] + ground[2], rgba[q]! + rgba[q + 1]! + rgba[q + 2]! + 3 * SOIL_MEAN_RISE) : 765;
    for (let k = 0; k < 3; k++) {
      const colour = seat.blendsInk ? Math.floor((ground[k]! * 4 + rgba[q + k]!) / 5) : ground[k]!;
      rgba[q + k] = (colour * keep + 50) / 100 | 0;
    }
    const sum = rgba[q]! + rgba[q + 1]! + rgba[q + 2]!;
    if (sum > cap) {
      for (let k = 0; k < 3; k++) rgba[q + k] = Math.floor(rgba[q + k]! * cap / sum);
    }
  }
}

export function stampSeat(target: SeatBox, shade: Uint8Array, seat: Seat): void {
  const left = Math.max(target.x, seat.x), right = Math.min(target.x + target.w, seat.x + seat.w);
  const top = Math.max(target.y, seat.y), bottom = Math.min(target.y + target.h, seat.y + seat.h);
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    const to = (y - target.y) * target.w + x - target.x;
    const from = (y - seat.y) * seat.w + x - seat.x;
    shade[to] = Math.max(shade[to]!, seat.shade[from]!);
  }
}

/** Ground RGB loss is composed before the existing sun, pool, grade and wet wash. */
export function shadeSeats(rgba: Uint8ClampedArray, shade: Uint8Array, percent = 100): void {
  for (let i = 0; i < shade.length; i++) {
    if (!shade[i]) continue;
    const q = i * 4;
    const keep = (100 - shade[i]! * percent / 100) / 100;
    rgba[q] = rgba[q]! * keep;
    rgba[q + 1] = rgba[q + 1]! * keep;
    rgba[q + 2] = rgba[q + 2]! * keep;
  }
}
