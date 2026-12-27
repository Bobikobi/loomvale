/**
 * A TRIAL for stills, never landed (track #132): two other edges for a kit picture, made on the packed copy and never on the kit's file.
 * The line is the ink `#1b1a2e` of the decision of 23.10: the ink pixels of a frame reached from its edge, at most DEEP pixels in (a counter's or a hearth's line is three).
 * `none` gives every one of them the colour of the nearest pixel that is not line; `own` does the same and then darkens the edge pixels alone, one pixel of the thing's own dark.
 */
import { edgePixels, isInk, type Raster } from './ink';

export type InkLine = 'own' | 'none';
/** how far in from the edge the line is followed: ink deeper than this is the drawing's own dark */
const DEEP = 3;
/** the own-colour edge: the neighbour's colour at this share */
const OWN_SHARE = 0.5;

export function inkLine(r: Raster, frameW: number, frameH: number, how: InkLine): number {
  const edge = new Set(edgePixels(r, frameW, frameH).filter((p) => isInk(r, p)));
  const line = new Set(edge);
  const around = (p: number): number[] => {
    const x = p % r.width;
    const y = Math.floor(p / r.width);
    const out: number[] = [];
    if (x % frameW > 0) out.push(p - 1);
    if (x % frameW < frameW - 1) out.push(p + 1);
    if (y % frameH > 0) out.push(p - r.width);
    if (y % frameH < frameH - 1) out.push(p + r.width);
    return out.filter((q) => r.data[q * 4 + 3] === 255);
  };
  let front = [...edge];
  for (let d = 1; d < DEEP; d++) {
    const next: number[] = [];
    for (const p of front) for (const q of around(p)) if (!line.has(q) && isInk(r, q)) (line.add(q), next.push(q));
    front = next;
  }
  // the colour goes outward from what is not line, one ring at a time, each pixel taking the mean of its coloured neighbours
  const left = new Set(line);
  while (left.size > 0) {
    const ring: [number, number[]][] = [];
    for (const p of left) {
      const from = around(p).filter((q) => !left.has(q));
      if (from.length === 0) continue;
      ring.push([p, [0, 1, 2].map((c) => Math.round(from.reduce((s, q) => s + r.data[q * 4 + c]!, 0) / from.length))]);
    }
    if (ring.length === 0) break; // a part that is ink all through stays as it is
    for (const [p, rgb] of ring) {
      for (let c = 0; c < 3; c++) r.data[p * 4 + c] = rgb[c]!;
      left.delete(p);
    }
  }
  if (how === 'own') for (const p of edge) if (!left.has(p)) for (let c = 0; c < 3; c++) r.data[p * 4 + c] = Math.round(r.data[p * 4 + c]! * OWN_SHARE);
  return line.size - left.size;
}
