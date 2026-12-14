/**
 * The planted-foot advance (track #1309): her walk drawn in place and seen from the front or back slides over the ground by construction, so the drawn body waits
 * while a foot is planted and catches up in the handover, and the foot stays where it landed. Display only: the body's place, the kernel and the average speed
 * are not touched. Everything is read from the sheet's pixels (foot-track.ts), so any walk sheet plugs in. Pure.
 */
import { feetDown, soleRows } from './foot-track';

/** One cell's feet as its pixels give them: which are down, and where each sole sits (sheet px; x is the mean of the lowest three rows, y the lowest row). */
export interface FootCell {
  down: 'L' | 'R' | 'both' | 'none';
  L: readonly [number, number];
  R: readonly [number, number];
}

/** Reads every cell's feet. Same reader and halves as `soleRows`; the sole's x is the mean x of the drawn pixels in the lowest three rows of its half. */
export function footCells(opaque: (cell: number, x: number, y: number) => boolean, cells: number, w: number, h: number): FootCell[] {
  const soles = soleRows(opaque, cells, w, h);
  const down = feetDown(soles);
  const mid = Math.floor(w / 2);
  const at = (c: number, half: 0 | 1): [number, number] => {
    const y = half === 0 ? soles[c]!.left : soles[c]!.right;
    if (y < 0) return [half === 0 ? w / 4 : (3 * w) / 4, 0];
    let sum = 0;
    let n = 0;
    for (let yy = Math.max(0, y - 2); yy <= y; yy++) {
      for (let x = half === 0 ? 0 : mid; x < (half === 0 ? mid : w); x++) {
        if (opaque(c, x, yy)) {
          sum += x;
          n++;
        }
      }
    }
    return [n > 0 ? sum / n : w / 2, y];
  };
  return down.map((d, c) => ({ down: d, L: at(c, 0), R: at(c, 1) }));
}

/** A plant: one foot down alone over the cells `from` up to (not including) `to` (cell numbers; `to` may pass the sheet's end and wrap). */
export interface Plant {
  foot: 'L' | 'R';
  from: number;
  to: number;
}

/** The plants of a looping sheet: the maximal runs of cells in which the same foot is down alone. Cells with both feet down or none are the handover between plants. */
export function plantsOf(cells: readonly FootCell[]): Plant[] {
  const n = cells.length;
  const alone = (c: number): 'L' | 'R' | undefined => (cells[((c % n) + n) % n]!.down === 'L' ? 'L' : cells[((c % n) + n) % n]!.down === 'R' ? 'R' : undefined);
  const out: Plant[] = [];
  // start at a cell that begins a run (the one before it is another kind), so a run that wraps the sheet's end is one plant
  const start = [...Array(n).keys()].find((c) => alone(c) !== undefined && alone(c - 1) !== alone(c));
  if (start === undefined) return alone(0) === undefined ? [] : [{ foot: alone(0)!, from: 0, to: n }];
  let c = start;
  while (c < start + n) {
    const f = alone(c);
    if (f === undefined) {
      c++;
      continue;
    }
    let e = c;
    while (e < start + n && alone(e) === f) e++;
    out.push({ foot: f, from: c % n, to: (c % n) + (e - c) });
    c = e;
  }
  return out;
}

/** Samples of the offset table per cell (a fine step, linear between). */
const RES = 16;
/** The width, in cells, of the moving average that rounds the corners of the slope (no snap in the drawn speed). */
const ROUND_CELLS = 0.25;
/** The most the drawn body may move in a frame, as a multiple of the walk's own step (the manager's bar (b): twice, 14.12). */
export const CATCH_UP_CAP = 2;

/**
 * The drawn body's offset from the body over one walk cycle, a closed curve: `at(u)` for the phase `u` in cells. While a foot is planted alone the drawn body holds
 * still on the ground (its slope is minus the body's walk, plus what the drawn sole itself moves in the frame, scaled by `anchor`); in the cells with no foot down alone it
 * catches up with a constant slope that closes the curve. The catch-up is held to `cap` times the walk's own step (the drawn speed is `cellPx` a cell times the cap at the
 * most), and the anchor is the largest share of the full hold that fits under it: a sheet with few free cells is held less, not jerked. The slope is rounded by a moving average,
 * so the drawn speed has no snap. The curve is zero on the middle of the handover cells (the contact poses where a stop ends), and is zero everywhere with no free cell.
 */
export interface PlantTrack {
  /** the share of the full hold kept, 0 to 1 (1: the planted sole stays where it landed) */
  anchor: number;
  /** the offset, art px, at the phase `u` in cells (periodic) */
  at(u: number): [number, number];
}

export function plantTrack(cells: readonly FootCell[], plants: readonly Plant[], cellPx: number, heading: readonly [number, number], k: number, flip: boolean, cap = CATCH_UP_CAP): PlantTrack {
  const n = cells.length;
  const len = n * RES;
  const zero: PlantTrack = { anchor: 0, at: () => [0, 0] };
  if (n === 0 || plants.length === 0) return zero;
  const sx = flip ? -1 : 1;
  // the planted slope of each sample (art px per cell) and which samples are planted
  const hold = new Float64Array(len * 2);
  const planted = new Uint8Array(len);
  for (const p of plants) {
    const first = p.from * RES;
    const last = p.to * RES;
    for (let j = first; j < last; j++) {
      const i = j % len;
      const u = (j + 0.5) / RES;
      const x = Math.min(p.to - 0.5, Math.max(p.from + 0.5, u)) - 0.5;
      const inside = u > p.from + 0.5 && u < p.to - 0.5;
      const c0 = Math.floor(x);
      const a = cells[((c0 % n) + n) % n]![p.foot];
      const b = cells[(((c0 + 1) % n) + n) % n]![p.foot];
      const dx = inside ? b[0] - a[0] : 0;
      const dy = inside ? b[1] - a[1] : 0;
      planted[i] = 1;
      hold[2 * i] = -(cellPx * heading[0] + k * sx * dx);
      hold[2 * i + 1] = -(cellPx * heading[1] + k * dy);
    }
  }
  const freeSamples = planted.reduce((a, v) => a + (v ? 0 : 1), 0);
  if (freeSamples === 0) return zero;
  // what the full hold falls behind over the cycle, and how fast the free samples must then gain
  const sum = [0, 0];
  for (let i = 0; i < len; i++) {
    sum[0]! += hold[2 * i]! / RES;
    sum[1]! += hold[2 * i + 1]! / RES;
  }
  const free = freeSamples / RES;
  // the catch-up vector at the full hold (art px per cell of walking), and the largest share of it that keeps the drawn step, the walk's own plus the catch-up, under the cap
  const g: [number, number] = [-sum[0]! / free, -sum[1]! / free];
  const gg = g[0] * g[0] + g[1] * g[1];
  const hg = cellPx * (heading[0] * g[0] + heading[1] * g[1]);
  const root = gg > 0 ? (-hg + Math.sqrt(hg * hg + gg * cellPx * cellPx * (cap * cap - 1))) / gg : 0;
  const anchor = Math.min(1, Math.max(0, root));
  const slope = new Float64Array(len * 2);
  for (let i = 0; i < len; i++) {
    if (planted[i]) {
      slope[2 * i] = anchor * hold[2 * i]!;
      slope[2 * i + 1] = anchor * hold[2 * i + 1]!;
    } else {
      slope[2 * i] = (-anchor * sum[0]!) / free;
      slope[2 * i + 1] = (-anchor * sum[1]!) / free;
    }
  }
  // round the corners: a periodic moving average (it keeps the sum, so the curve still closes, and never makes the slope larger)
  const w = Math.max(1, Math.round(ROUND_CELLS * RES));
  const soft = new Float64Array(len * 2);
  for (let i = 0; i < len; i++) {
    for (let d = 0; d < 2; d++) {
      let acc = 0;
      for (let t = 0; t < w; t++) acc += slope[2 * ((((i + t - Math.floor(w / 2)) % len) + len) % len) + d]!;
      soft[2 * i + d] = acc / w;
    }
  }
  // integrate, at the sample edges: value[i] is the offset at u = i / RES
  const val = new Float64Array((len + 1) * 2);
  for (let i = 0; i < len; i++) {
    val[2 * (i + 1)] = val[2 * i]! + soft[2 * i]! / RES;
    val[2 * (i + 1) + 1] = val[2 * i + 1]! + soft[2 * i + 1]! / RES;
  }
  // zero on the handover cells' middles: the mean of the curve at the middle of each free run
  const mids: number[] = [];
  for (let c = 0; c < n; c++) {
    const a = cells[c]!.down;
    if ((a === 'both' || a === 'none') && !plants.some((p) => ((c - p.from + n) % n) < p.to - p.from)) mids.push(c + 0.5);
  }
  const at0 = (u: number): [number, number] => {
    const x = (((u % n) + n) % n) * RES;
    const i = Math.min(len - 1, Math.floor(x));
    const t = x - i;
    return [val[2 * i]! + (val[2 * (i + 1)]! - val[2 * i]!) * t, val[2 * i + 1]! + (val[2 * (i + 1) + 1]! - val[2 * i + 1]!) * t];
  };
  const ref: [number, number] = [0, 0];
  if (mids.length > 0) {
    for (const m of mids) {
      const v = at0(m);
      ref[0] += v[0] / mids.length;
      ref[1] += v[1] / mids.length;
    }
  }
  return {
    anchor,
    at: (u) => {
      const v = at0(u);
      return [v[0] - ref[0], v[1] - ref[1]];
    },
  };
}
