/**
 * The check's picture for the owner (`pnpm shadows:check --mark`): a frame at 10:00 and at 16:00 side by side, the biggest wrong or missing shadows ringed on both:
 * magenta round dark that stays (a painted shadow left on the ground, or dark no piece owns), cyan round a shadow that does not move between the hours, yellow round dark the sun
 * does not put there (off its direction). At most `BARS.rings` rings a class (ground, small pieces, trees) a spot, none under the class's cut-off.
 */
import { PNG } from 'pngjs';
import { BARS, type Gap } from './measure';
import { dilate, erode } from './image';

export type Rgb = readonly [number, number, number];
export const MAGENTA: Rgb = [255, 0, 255];
export const CYAN: Rgb = [0, 255, 255];
export const YELLOW: Rgb = [255, 230, 0];

export interface Layer {
  mask: Uint8Array;
  rgb: Rgb;
}

/** The ring round a mask: its edge pixels, three pixels thick, so it reads on a full frame at any size. */
export function outline(mask: Uint8Array, w: number, h: number): Uint8Array {
  const inner = erode(mask, w, h, 1);
  const edge = new Uint8Array(w * h);
  for (let i = 0; i < edge.length; i++) edge[i] = mask[i] && !inner[i] ? 1 : 0;
  return dilate(edge, w, h, 1);
}

const CUT = { ground: BARS.ringMin, small: BARS.smallMin, tree: BARS.treeMin } as const;

/** The gaps worth a ring: in each class (ground, small pieces, trees) the biggest first, none under that class's cut-off, at most `rings` of the class. */
export function ringsOf(gaps: readonly Gap[]): Gap[] {
  return (['ground', 'small', 'tree'] as const).flatMap((c) => gaps.filter((g) => g.cls === c && g.area >= CUT[c]).sort((a, b) => b.area - a.area).slice(0, BARS.rings));
}

/** The three layers of rings for a set of gaps (a ring for each colour's pixels, merged where they touch). */
export function layersOf(gaps: readonly Gap[], w: number, h: number): Layer[] {
  const make = (pick: (g: Gap) => number[]): Uint8Array => {
    const m = new Uint8Array(w * h);
    for (const g of gaps) for (const i of pick(g)) m[i] = 1;
    return m;
  };
  return [
    { mask: outline(make((g) => g.still), w, h), rgb: CYAN },
    { mask: outline(make((g) => g.stray), w, h), rgb: YELLOW },
    { mask: outline(make((g) => g.stay), w, h), rgb: MAGENTA },
  ];
}

/** A copy of a frame with the rings drawn on it (the rings are already outlines). */
export function ringed(src: PNG, layers: readonly Layer[]): PNG {
  const copy = new PNG({ width: src.width, height: src.height });
  copy.data = Buffer.from(src.data);
  for (const { mask, rgb } of layers) {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      copy.data[i * 4] = rgb[0];
      copy.data[i * 4 + 1] = rgb[1];
      copy.data[i * 4 + 2] = rgb[2];
      copy.data[i * 4 + 3] = 255;
    }
  }
  return copy;
}

/** Two frames of one size, side by side (the earlier hour left), each with the rings drawn on it. */
export function markedPair(left: PNG, right: PNG, layers: readonly Layer[]): PNG {
  const w = left.width;
  const h = left.height;
  const out = new PNG({ width: w * 2, height: h });
  [left, right].forEach((src, k) => PNG.bitblt(ringed(src, layers), out, 0, 0, w, h, k * w, 0));
  return out;
}
