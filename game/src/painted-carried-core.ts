/**
 * The large stone a figure lifts and carries, in the colours the same stone has on the ground of a painted land (public #1671), pure (no Phaser, no browser). The kit draws that stone inside the
 * figure's own sheets (`chars/<race>_lift_*`, `chars/<race>_carry_*`) in two greys, its ink and three near-black shades; each grey, and the ink, is drawn in the mean colour the land gave that same grey on the stone that lies on the ground,
 * so the stone keeps its colour from the ground to the hands and back. A figure's clothes are drawn in the same two greys, so the data names where the stone is (`painted-carried.json`: for each
 * sheet, for each frame, boxes in the frame's pixels as [left, top, right, bottom], right and bottom not in the box; one entry alone stands for every frame). The skeleton
 * wears no clothes: its box is the whole frame. A sheet with no entry is left as it is. Alpha, the figure and its own outline are never touched.
 */
export type Box = readonly [number, number, number, number];
export type CarriedZones = Readonly<Record<string, readonly (readonly Box[])[]>>;

/** The kit's two greys of the stone in the clips, and its ink (0xRRGGBB): the ground's picture of the stone holds all three. */
const GREYS = [0x8f94a8, 0x5d6177] as const;
const INK = 0x1b1a2e;
/** The near-blacks the clips draw the stone's outline and its shaded underside in: all take the colour of the ground stone's ink. */
const DARKS: readonly number[] = [INK, 0x1f1210, 0x2a1810, 0x3d2618];
/** How many pixels of ink round the stone are its outline. */
const INK_REACH = 3;

const rgb = (d: Uint8ClampedArray, i: number): number => (d[i * 4]! << 16) | (d[i * 4 + 1]! << 8) | d[i * 4 + 2]!;

/** What the land made of the stone's own colours: the mean of the ground stone's pixels that the kit drew in each (`from` the kit's picture, `to` the land's), or undefined when one is not there. The ground's picture wears a
 * thin edge of its own colour in place of the ink (tools/src/kit/own-edge.ts), so the ink's tone is then read off its edge: the opaque pixels beside a clear one or the picture's border. `w` is its width. */
export function carriedTones(from: Uint8ClampedArray, to: Uint8ClampedArray, w: number): Map<number, number> | undefined {
  const out = new Map<number, number>();
  const clear = (i: number): boolean => i < 0 || i >= from.length / 4 || from[i * 4 + 3]! < 128;
  const onEdge = (i: number): boolean => i % w === 0 || i % w === w - 1 || clear(i - 1) || clear(i + 1) || clear(i - w) || clear(i + w);
  let inked = false;
  for (let i = 0; i < from.length / 4 && !inked; i++) inked = !clear(i) && onEdge(i) && rgb(from, i) === INK;
  for (const c of [...GREYS, INK]) {
    const sum = [0, 0, 0];
    let n = 0;
    const byEdge = c === INK && !inked;
    for (let i = 0; i < from.length / 4; i++) {
      if (clear(i) || (byEdge ? !onEdge(i) : rgb(from, i) !== c)) continue;
      for (let k = 0; k < 3; k++) sum[k]! += to[i * 4 + k]!;
      n++;
    }
    if (n === 0) return undefined;
    out.set(c, sum.reduce((v, s) => (v << 8) | Math.round(s / n), 0));
  }
  return out;
}

/** Which verb's sheet of a figure holds the stone, by its key ("core/base-kit:chars/human_lift_front" -> "human_lift_front"), or undefined for any other. */
export function carriedSheetOf(key: string): string | undefined {
  return /:chars\/(\w+_(?:lift|carry)_(?:front|back|left))$/.exec(key)?.[1];
}

/** The sheet with its stone in `tones`, a new array. `frameW` is one frame's width; the frames lie in one row. */
export function dressCarried(data: Uint8ClampedArray, w: number, h: number, frameW: number, frames: readonly (readonly Box[])[], tones: ReadonlyMap<number, number>): Uint8ClampedArray {
  const out = data.slice();
  const stone = new Uint8Array(w * h);
  const opaque = (i: number): boolean => data[i * 4 + 3]! >= 128;
  const inZone = (x: number, y: number): boolean => {
    const f = Math.floor(x / frameW);
    const u = x - f * frameW;
    return (frames.length === 1 ? frames[0]! : frames[f] ?? []).some(([l, t, r, b]) => u >= l && u < r && y >= t && y < b);
  };
  let edge: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const blue = data[i * 4 + 2]!; // the quick look: nearly every pixel of a sheet is empty or another colour
    if ((blue !== (GREYS[0] & 255) && blue !== (GREYS[1] & 255)) || !opaque(i) || !(GREYS as readonly number[]).includes(rgb(data, i)) || !inZone(i % w, Math.floor(i / w))) continue;
    stone[i] = 1;
    edge.push(i);
  }
  const all = [...edge];
  /** the four pixels beside one, inside its own frame */
  const beside = (i: number): number[] => {
    const u = (i % w) % frameW;
    return [u > 0 ? i - 1 : -1, u < frameW - 1 ? i + 1 : -1, i - w, i + w].filter((q) => q >= 0 && q < w * h);
  };
  const isBody = (i: number): boolean => opaque(i) && !stone[i] && !DARKS.includes(rgb(data, i));
  for (let step = 0; step < INK_REACH; step++) {
    const next: number[] = [];
    for (const i of edge) {
      for (const q of beside(i)) {
        // the line between the stone and a hand is the hand's too: it stays ink
        if (stone[q] || !opaque(q) || !DARKS.includes(rgb(data, q)) || beside(q).some(isBody)) continue;
        stone[q] = 1;
        next.push(q);
        all.push(q);
      }
    }
    edge = next;
  }
  for (const i of all) {
    const c = tones.get(rgb(data, i)) ?? tones.get(INK);
    if (c === undefined) continue;
    out[i * 4] = c >> 16;
    out[i * 4 + 1] = (c >> 8) & 255;
    out[i * 4 + 2] = c & 255;
  }
  return out;
}
