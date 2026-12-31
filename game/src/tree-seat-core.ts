/**
 * A kit tree's seat on stone (lane fixer, tree-roots-on-stone): which rows of the sprite are the root flare, read from the sprite's own alpha.
 * The seat (painted-blades.ts seat()) draws its dark fade only along the edge of these rows, so the crown's underside gets no line. Pure: no Phaser.
 */

/** Whether a kit piece takes this seat, by its node family's key (nodedrawing.ts `familyOf`): the grown oak, its stump and the dead tree. */
export const seatsOnStone = (family: string): boolean => /props\/(tree_oak|oak_stump|dead_tree)$/.test(family);

/** Whether a kit piece takes the seat's shade on grass and earth too, its roots unfaded (the owner 24.12: the oaks float): the grown oak, and its stump on the same roots. */
export const seatsOnEarth = (family: string): boolean => /props\/(tree_oak|oak_stump)$/.test(family);

/** Whether a kit piece is a tree on spread roots, whose night shadow starts from an oval foot (painted-wind.ts ROOTED for the painting's own). */
export const rootedKit = (family: string): boolean => /props\/(tree_oak|dead_tree|young_tree)$/.test(family);

/** the rows searched upward from the lowest drawn row for the flare's widest row */
export const FLARE_SEARCH = 25;

/** The root flare of a tree drawing: from its widest row among the lowest FLARE_SEARCH drawn rows down to the lowest drawn row. Null when nothing is drawn. `alpha` is w x h, a px counts when > 0. */
export function rootBand(alpha: ArrayLike<number>, w: number, h: number): { top: number; bottom: number } | null {
  let bottom = -1;
  const width: number[] = [];
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) if ((alpha[y * w + x] ?? 0) > 0) n++;
    width.push(n);
    if (n > 0) bottom = y;
  }
  if (bottom < 0) return null;
  let top = bottom;
  for (let y = bottom; y >= Math.max(0, bottom - FLARE_SEARCH); y--) if ((width[y] ?? 0) > (width[top] ?? 0)) top = y;
  return { top, bottom };
}

/** The alpha kept by a column's lowest drawn px, the one over it and the one over that: the root's own pixels fading into the ground it stands on. */
export const BASE_FADE = [0.1, 0.3, 0.6] as const;

/** Whether one px of the painting's ground is paving: pale, low in colour, and not the heather's pink. */
export function isPaving(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  return max > 120 && (max - Math.min(r, g, b)) / max < 0.5 && g > 0.72 * r;
}

/** the least share of paving in front of the roots that seats a tree: the valley's oaks on paving read 0.70 to 0.94, every other kit tree 0.36 or less */
export const PAVED = 0.5;

/** half the window's height and width, art px */
export const SEAT_WINDOW = { up: 8, side: 14 } as const;

/**
 * The share of paving in the 29 x 17 art px whose middle is (fx, fy), read every second px of a ground plate (RGBA, w x h). A share and not the mean colour: a little moss between the slabs
 * turns the mean green and leaves the paving where it is. Undefined while any of it is still the flat grey of a unit that has not come: the caller
 * keeps an answer for good, so it takes only a whole one.
 */
export function pavingShare(px: ArrayLike<number>, w: number, h: number, fx: number, fy: number): number | undefined {
  const { up, side } = SEAT_WINDOW;
  let paved = 0, n = 0;
  for (let y = Math.max(0, fy - up); y <= Math.min(h - 1, fy + up); y += 2) {
    for (let x = Math.max(0, fx - side); x <= Math.min(w - 1, fx + side); x += 2) {
      const i = (y * w + x) * 4;
      const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
      if (r === 128 && g === 128 && b === 128) return undefined;
      n++;
      if (isPaving(r, g, b)) paved++;
    }
  }
  return n === 0 ? undefined : paved / n;
}

/**
 * The drawing with its base faded: in every column whose lowest drawn px lies in the root band, the lowest three drawn px keep BASE_FADE of their alpha. Colours are untouched and no px is added.
 * Returns the new RGBA and the indices of the faded px (the seat's shade lies under them too).
 */
export function fadeBase(rgba: ArrayLike<number>, w: number, h: number, band: { top: number; bottom: number }): { data: Uint8ClampedArray<ArrayBuffer>; faded: number[] } {
  const data = new Uint8ClampedArray(w * h * 4);
  data.set(rgba);
  const faded: number[] = [];
  for (let x = 0; x < w; x++) {
    let y = band.bottom;
    while (y >= band.top && !data[(y * w + x) * 4 + 3]) y--;
    if (y < band.top) continue;
    BASE_FADE.forEach((k, n) => {
      const i = (y - n) * w + x;
      if (y - n < 0 || !data[i * 4 + 3]) return;
      data[i * 4 + 3] = Math.round(data[i * 4 + 3]! * k);
      faded.push(i);
    });
  }
  return { data, faded };
}
