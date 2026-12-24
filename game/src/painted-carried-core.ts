/**
 * The large stone a figure lifts and carries, in the colours the same stone has on the ground of a painted land (public #1671), pure (no Phaser, no browser). The kit draws that stone inside the
 * figure's own sheets (`chars/<race>_lift_*`, `chars/<race>_carry_*`) in two greys, its ink and three near-black shades; each grey, and the ink, is drawn in the mean colour the land gave that same grey on the stone that lies on the ground,
 * so the stone keeps its colour from the ground to the hands and back. A figure's clothes are drawn in the same two greys, so the data names where the stone is (`painted-carried.json`: for each
 * sheet, for each frame, boxes in the frame's pixels as [left, top, right, bottom], right and bottom not in the box; one entry alone stands for every frame). The skeleton
 * wears no clothes and the human's hold no stone colour: their box is the whole frame. A sheet with no entry is left as it is. Alpha, the figure and its own outline are never touched.
 */
export type Box = readonly [number, number, number, number];
export type CarriedZones = Readonly<Record<string, readonly (readonly Box[])[]>>;

/** The kit's two greys of the stone in the clips, and its ink (0xRRGGBB): the ground's picture of the stone holds all three. */
const GREYS = [0x8f94a8, 0x5d6177] as const;
/** The ground stone's other colours: the human's clips hold the ground's own picture of the stone, so all of them are in it. In the lift and carry sheets nothing but the stone wears one. */
const SHADES: readonly number[] = [0xc6cad6, 0x9aa7b0, 0x6f7d8c, 0x4a5668, 0x3a3554, 0x333b4c, 0x172a52];
const INK = 0x1b1a2e;
/** The near-blacks the clips draw the stone's outline and its shaded underside in: all take the colour of the ground stone's ink. */
const DARKS: readonly number[] = [INK, 0x1f1210, 0x2a1810, 0x3d2618];
/** How many pixels of ink round the stone are its outline. */
const INK_REACH = 3;

/**
 * The human's stone at her head or over it: the row its underside ends above, for each frame (0 while it is still lower on the body). Its right and lower rim is drawn there in the dark greys of her
 * clothes, so only the dark pixels joined to the stone above that row are the stone's; they take the darkest of the ground stone's tones. Read off the sheets by painted-carried.test.ts's hashes.
 */
export const OVERHEAD: Readonly<Record<string, readonly number[]>> = {
  human_lift_front: [0, 0, 0, 0, 0, 0, 125, 125, 125],
  human_lift_left: [0, 0, 0, 0, 0, 135, 121, 117, 118],
  human_lift_back: [0, 0, 0, 0, 0, 135, 121, 118, 118],
  human_carry_front: [117, 118, 117, 119, 117, 118, 118, 118, 118],
  human_carry_left: [118, 118, 119, 119, 117, 118, 119, 118, 119],
  human_carry_back: [118, 119, 118, 117, 117, 117, 118, 118, 118],
};
/** A pixel with no channel at this or above is dark enough for that rim, and the rim is at most this wide. */
const RIM_DARK = 100;
const RIM_REACH = 8;

const light = (c: number): number => (c >> 16) + ((c >> 8) & 255) + (c & 255);
const rgb = (d: Uint8ClampedArray, i: number): number => (d[i * 4]! << 16) | (d[i * 4 + 1]! << 8) | d[i * 4 + 2]!;

/** What the land made of the stone's own colours: the mean of the ground stone's pixels that the kit drew in each (`from` the kit's picture, `to` the land's), or undefined when a grey or the ink is not there. */
export function carriedTones(from: Uint8ClampedArray, to: Uint8ClampedArray): Map<number, number> | undefined {
  const out = new Map<number, number>();
  const missing: number[] = [];
  for (const c of [...GREYS, INK, ...SHADES]) {
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < from.length / 4; i++) {
      if (from[i * 4 + 3]! < 128 || rgb(from, i) !== c) continue;
      for (let k = 0; k < 3; k++) sum[k]! += to[i * 4 + k]!;
      n++;
    }
    if (n === 0) {
      if (SHADES.includes(c)) {
        missing.push(c);
        continue;
      }
      return undefined;
    }
    out.set(c, sum.reduce((v, s) => (v << 8) | Math.round(s / n), 0));
  }
  // a shade the ground's picture does not hold takes the tone of the nearest in light that it does hold, so none stays the kit's blue
  const held = [...out.keys()];
  for (const c of missing) out.set(c, out.get(held.reduce((a, b) => (Math.abs(light(b) - light(c)) < Math.abs(light(a) - light(c)) ? b : a)))!);
  return out;
}

/** Which verb's sheet of a figure holds the stone, by its key ("core/base-kit:chars/human_lift_front" -> "human_lift_front"), or undefined for any other. */
export function carriedSheetOf(key: string): string | undefined {
  return /:chars\/(\w+_(?:lift|carry)_(?:front|back|left))$/.exec(key)?.[1];
}

/** The sheet with its stone in `tones`, a new array. `frameW` is one frame's width; the frames lie in one row. `overhead`: the sheet's row of OVERHEAD, when it has one. */
export function dressCarried(data: Uint8ClampedArray, w: number, h: number, frameW: number, frames: readonly (readonly Box[])[], tones: ReadonlyMap<number, number>, overhead?: readonly number[]): Uint8ClampedArray {
  const out = data.slice();
  const stone = new Uint8Array(w * h);
  const faces = new Set([...tones.keys(), ...GREYS].filter((c) => c !== INK));
  const blues = new Set([...faces].map((c) => c & 255));
  const opaque = (i: number): boolean => data[i * 4 + 3]! >= 128;
  const inZone = (x: number, y: number): boolean => {
    const f = Math.floor(x / frameW);
    const u = x - f * frameW;
    return (frames.length === 1 ? frames[0]! : frames[f] ?? []).some(([l, t, r, b]) => u >= l && u < r && y >= t && y < b);
  };
  let edge: number[] = [];
  for (let i = 0; i < w * h; i++) {
    // the quick look at the blue: nearly every pixel of a sheet is empty or another colour
    if (!blues.has(data[i * 4 + 2]!) || !opaque(i) || !faces.has(rgb(data, i)) || !inZone(i % w, Math.floor(i / w))) continue;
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
  const rim: number[] = [];
  if (overhead) {
    const dark = (i: number): boolean => Math.max(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!) < RIM_DARK;
    // the line round a hand or her hair is theirs: it stays ink
    const isHers = (i: number): boolean => opaque(i) && !stone[i] && data[i * 4]! > 110 && data[i * 4]! > data[i * 4 + 2]! + 30;
    edge = [...all];
    for (let step = 0; step < RIM_REACH; step++) {
      const next: number[] = [];
      for (const i of edge) {
        for (const q of beside(i)) {
          if (stone[q] || !opaque(q) || !dark(q) || Math.floor(q / w) >= (overhead[Math.floor((q % w) / frameW)] ?? 0) || beside(q).some(isHers)) continue;
          stone[q] = 1;
          next.push(q);
          rim.push(q);
        }
      }
      edge = next;
    }
  }
  const darkest = Math.min(...[...tones.values()].map((c) => light(c) * 0x1000000 + c)) % 0x1000000;
  for (const i of rim) {
    out[i * 4] = darkest >> 16;
    out[i * 4 + 1] = (darkest >> 8) & 255;
    out[i * 4 + 2] = darkest & 255;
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

/** A lift or carry sheet by its name, with its own boxes and its own row of OVERHEAD: what the game draws. */
export function dressSheet(name: string, data: Uint8ClampedArray, w: number, h: number, frameW: number, zones: CarriedZones, tones: ReadonlyMap<number, number>): Uint8ClampedArray {
  return dressCarried(data, w, h, frameW, zones[name]!, tones, OVERHEAD[name]);
}
