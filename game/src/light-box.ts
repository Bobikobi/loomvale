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
 * The box that holds every point with `reach` round it, cut to a picture of `w` x `h` texels; undefined when none of it lies in the picture (or there is no point).
 * The points are whole texels, so the box is too.
 */
export function boxRound(points: readonly (readonly [number, number])[], reach: number, w: number, h: number): TexelBox | undefined {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x - reach);
    y0 = Math.min(y0, y - reach);
    x1 = Math.max(x1, x + reach);
    y1 = Math.max(y1, y + reach);
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(w, x1);
  y1 = Math.min(h, y1);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}
