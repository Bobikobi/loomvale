/**
 * The `footfalls` line of `pnpm clip:gate`: how many steps one cycle of a `--sheet` holds, read from its cells, against what the meta names. A step is counted per swing
 * of the legs, not per picture with a sole down: a landing drawn twice (heel, then the flat foot) is one.
 *
 * Seen from the side the legs open and close: every stretch of pictures with the feet apart is one step. Seen from the front or the back the foot that stands lower in
 * the cell leads: every change of the leading foot round the cycle is one step. A reading that depends on where the line is drawn is no reading, and the gate then has
 * only the meta's count: it never assumes two.
 */
import type { PNG } from 'pngjs';

const ALPHA = 40;
/** Side view: the heights of the lowest part read as the feet and shins, shares of the drawn height, and where between the narrowest and widest picture the feet count as apart. */
const BANDS = [0.12, 0.2, 0.3] as const;
const APART = [0.35, 0.5, 0.65] as const;
/** Side view: the legs must close to under this share of their widest, or the sheet shows no swing to count. */
const CLOSED = 0.7;
/** Luma (0 to 255) at or under which a pixel is outline, and how much lighter the leading leg must be in every contact to be called the near one (the far leg is shaded). */
const OUTLINE = 60;
const NEAR_LIGHTER = 20;

export interface Footfalls {
  /** steps in one cycle of the sheet */
  count: number;
  /** side: the pictures of each contact; front and back: the picture at which the leading foot changes */
  pictures: number[][];
  /** side view only: the lit leg is in front in every contact, so the legs do not change over in the drawing. Information, no bar. */
  note?: string;
}

interface Pixel { x: number; y: number; luma: number }

function pictures(png: PNG, size: number): Pixel[][] {
  const count = png.width / size;
  if (!Number.isInteger(count) || count < 2) return [];
  return Array.from({ length: count }, (_, n) => {
    const out: Pixel[] = [];
    for (let y = 0; y < png.height; y++) for (let x = 0; x < size; x++) {
      const i = (y * png.width + n * size + x) * 4;
      if (png.data[i + 3]! > ALPHA) out.push({ x, y, luma: 0.2126 * png.data[i]! + 0.7152 * png.data[i + 1]! + 0.0722 * png.data[i + 2]! });
    }
    return out;
  });
}

/** The stretches of `true` round the cycle, each the pictures it holds; none when it never closes. */
function stretches(apart: readonly boolean[]): number[][] {
  const n = apart.length;
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (!apart[i] || apart[(i + n - 1) % n]) continue;
    const run: number[] = [];
    for (let j = i; apart[j % n]; j++) run.push(j % n);
    out.push(run);
  }
  return out;
}

function fromSide(cells: readonly Pixel[][]): Footfalls | undefined {
  const rows = cells.flatMap((c) => c.map((p) => p.y));
  const ground = rows.reduce((a, b) => Math.max(a, b));
  const height = ground - rows.reduce((a, b) => Math.min(a, b));
  const low = (band: number): Pixel[][] => cells.map((c) => c.filter((p) => p.y > ground - band * height));
  const readings: number[][][] = [];
  for (const band of BANDS) {
    const wide = low(band).map((c) => (c.length === 0 ? 0 : Math.max(...c.map((p) => p.x)) - Math.min(...c.map((p) => p.x)) + 1));
    const [narrow, broad] = [Math.min(...wide), Math.max(...wide)];
    // an empty band is a picture with both feet in the air, not legs that closed
    if (narrow === 0 || narrow >= CLOSED * broad) return undefined;
    for (const share of APART) readings.push(stretches(wide.map((w) => w > narrow + (broad - narrow) * share)));
  }
  const count = readings[0]!.length;
  if (count < 2 || readings.some((r) => r.length !== count)) return undefined;
  const contacts = readings[4]!; // the middle band at the middle line
  const feet = low(BANDS[1]);
  const lit = contacts.flat().every((i) => {
    const c = feet[i]!.filter((p) => p.luma > OUTLINE);
    const xs = feet[i]!.map((p) => p.x);
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const mean = (side: Pixel[]): number => side.reduce((sum, p) => sum + p.luma, 0) / side.length;
    // the kit's side sheets face left: the leading leg is the one at the lower x
    const [front, back] = [c.filter((p) => p.x < mid), c.filter((p) => p.x >= mid)];
    return front.length > 0 && back.length > 0 && mean(front) - mean(back) > NEAR_LIGHTER;
  });
  return { count, pictures: contacts, ...(lit ? { note: 'the near leg leads in every contact' } : {}) };
}

function fromFront(cells: readonly Pixel[][], k: number): Footfalls | undefined {
  // the halves are cut at the figure's own middle over the whole sheet: it need not stand in the middle of its cell
  const xs = cells.flatMap((c) => c.map((p) => p.x));
  const middle = (xs.reduce((a, b) => Math.min(a, b)) + xs.reduce((a, b) => Math.max(a, b)) + 1) / 2;
  const lowest = cells.map((c) => [0, 1].map((half) => c.reduce((low, p) => ((p.x < middle) === (half === 0) ? Math.max(low, p.y) : low), -1)) as [number, number]);
  const read = (slack: number): number[][] => {
    const leads = lowest.flatMap(([l, r], i) => (Math.abs(l - r) > slack ? [{ i, left: l > r }] : []));
    return leads.filter((f, n) => f.left !== leads[(n + leads.length - 1) % leads.length]!.left).map((f) => [f.i]);
  };
  const [exact, loose] = [read(0), read(Math.max(1, Math.round(k)))];
  return exact.length >= 2 && exact.length === loose.length ? { count: exact.length, pictures: exact } : undefined;
}

/** The steps one cycle of the sheet holds, or undefined when the cells do not say. `view` is the clip's; without one the sheet is read from the side. */
export function footfalls(png: PNG, size = png.height, view?: string): Footfalls | undefined {
  const cells = pictures(png, size);
  if (cells.length === 0 || cells.some((c) => c.length === 0)) return undefined;
  return view === 'front' || view === 'back' ? fromFront(cells, png.height / 128) : fromSide(cells);
}
