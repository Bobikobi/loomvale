/**
 * A kit tree's seat on stone (lane fixer, tree-roots-on-stone): which rows of the sprite are the root flare, read from the sprite's own alpha.
 * The seat (painted-blades.ts seat()) draws its dark fade only along the edge of these rows, so the crown's underside gets no line. Pure: no Phaser.
 */

/** Whether a kit piece takes this seat, by its node family's key (nodedrawing.ts `familyOf`): the grown oak and the dead tree. */
export const seatsOnStone = (family: string): boolean => /props\/(tree_oak|dead_tree)$/.test(family);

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

/**
 * Whether a patch of the painting's ground is paving: pale and low in colour. In front of the roots of the valley's three kit oaks on flagstones it reads brightness 164 to 201 with 36 to 45 percent
 * saturation; in front of those on grass and dirt 65 to 85 percent.
 */
export function isStone(rgb: readonly [number, number, number]): boolean {
  const max = Math.max(...rgb);
  return max > 150 && (max - Math.min(...rgb)) / max < 0.5;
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
