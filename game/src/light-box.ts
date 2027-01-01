/**
 * The night's light pictures cover the view, and light lies in a small part of them. These are the boxes that part lies in, in the picture's own texels, so a picture is made ready
 * and drawn there alone (speed, public #1397). `hold=wholelights` makes and draws them whole again, the old way, for a measure and a picture compare.
 */
export interface TexelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The box that holds every point with `reach` round it (one for all, or each point's own), cut to a picture of `w` x `h` texels; undefined when none of it lies in the picture (or there is no
 * point). The points and the reaches are whole texels, so the box is too.
 */
export function boxRound(points: readonly (readonly [number, number])[], reach: number | readonly number[], w: number, h: number): TexelBox | undefined {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [i, [x, y]] of points.entries()) {
    const r = typeof reach === 'number' ? reach : reach[i]!;
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(w, x1);
  y1 = Math.min(h, y1);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}

/**
 * Half the side of the part of a night light's box that is laid: its own radius `R` and how far its flame leans it aside, with 2 texels to spare (the smooth read between two texels takes one),
 * and never more than the box has. The boxes are all of one side, made for the light that reaches farthest; past its own radius a light's box is empty, and laying that lights nothing.
 */
export function laidHalf(R: number, lean: number, size: number): number {
  return Math.min(size / 2, R + Math.abs(lean) + 2);
}

/** The box of the texels that hold light (any colour but black) in the `w` x `h` corner of a picture `stride` texels wide; undefined when none does. It reads from each side inwards, so a lit picture costs little. */
export function litBox(px: Uint32Array, stride: number, w: number, h: number): TexelBox | undefined {
  const lit = (x: number, y: number): boolean => (px[y * stride + x]! & 0xffffff) !== 0;
  const row = (y: number): boolean => {
    for (let x = 0; x < w; x++) if (lit(x, y)) return true;
    return false;
  };
  let y0 = 0;
  while (y0 < h && !row(y0)) y0++;
  if (y0 === h) return undefined;
  let y1 = h;
  while (!row(y1 - 1)) y1--;
  const col = (x: number): boolean => {
    for (let y = y0; y < y1; y++) if (lit(x, y)) return true;
    return false;
  };
  let x0 = 0;
  while (!col(x0)) x0++;
  let x1 = w;
  while (!col(x1 - 1)) x1--;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The part of `b` that lies in `cut`; undefined when none does. */
export function boxWithin(b: TexelBox, cut: TexelBox): TexelBox | undefined {
  const x = Math.max(b.x, cut.x);
  const y = Math.max(b.y, cut.y);
  const w = Math.min(b.x + b.w, cut.x + cut.w) - x;
  const h = Math.min(b.y + b.h, cut.y + cut.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

/** The smallest box that holds both. */
export function boxOfBoth(a: TexelBox | undefined, b: TexelBox): TexelBox {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
