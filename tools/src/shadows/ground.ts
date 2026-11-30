/**
 * Ground shadow as its own class (public #1071, round 3): dark lying on the ground that is the same at 10:00 and at 16:00, whoever owns it. The piece measures in measure.ts look for a
 * shadow beside a piece's foot; a painted shadow on the grass, the path or the stone that lies further off, or under no piece the scene knows, never reached them.
 *
 * A ground pixel (not under any piece, at either hour) is dark when its light is under `share` of the lit ground round it, the lit ground being the `pct` percentile of the ground's light in a
 * (2 * reach + 1) square, read on a grid every `tile` pixels and interpolated: a window that wide is not filled by a shadow of a few hundred pixels, which the 121 pixel window of the baked-shadow
 * test is. Dark at both hours, opened by `openRadius` (a thin line is texture, and a wall strip's thin neck splits from the wood it touches), the connected regions are the patches.
 * A patch is a shadow, and no change of material (sand to water, dirt to grass), when its colour is its surround's colour made darker: the red and green kept in step (`rgSpread`) and the blue
 * not falling under them (`blueLow`) nor rising far over (`blueHigh`).
 */
import { components, dilate, erode, type Gray, type Rgba } from './image';

export const GROUND = {
  tile: 64,
  reach: 128,
  pct: 0.75,
  share: 0.8,
  openRadius: 8,
  /** how far round a patch its surround is read, pixels */
  ring: 14,
  rgSpread: 0.12,
  blueLow: 0.08,
  blueHigh: 0.3,
  /** patches under this many pixels are not kept */
  keepMin: 400,
  /** pixels worn off a crown's edge before the canopy is read */
  canopyEdge: 6,
} as const;

export interface Patch {
  idx: number[];
  /** the patch's mean colour over its surround's, per channel, averaged over the two hours */
  ratio: [number, number, number];
  /** a shadow (its colour is its surround's made darker) and no change of material */
  shadow: boolean;
  x: number;
  y: number;
}

/** The light of the lit ground round every pixel: a percentile of the uncovered pixels of a wide window, on a grid, interpolated. */
function litRef(L: Float32Array, skip: Uint8Array, w: number, h: number): Float32Array {
  const { tile, reach, pct } = GROUND;
  const gw = Math.ceil(w / tile) + 1;
  const gh = Math.ceil(h / tile) + 1;
  const g = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const vals: number[] = [];
      for (let y = Math.max(0, gy * tile - reach); y < Math.min(h, gy * tile + reach); y += 4) {
        for (let x = Math.max(0, gx * tile - reach); x < Math.min(w, gx * tile + reach); x += 4) if (!skip[y * w + x]) vals.push(L[y * w + x]!);
      }
      vals.sort((a, b) => a - b);
      g[gy * gw + gx] = vals.length ? vals[Math.floor(vals.length * pct)]! : 255;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / tile;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = x / tile;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      out[y * w + x] = (g[y0 * gw + x0]! * (1 - tx) + g[y0 * gw + x0 + 1]! * tx) * (1 - ty) + (g[(y0 + 1) * gw + x0]! * (1 - tx) + g[(y0 + 1) * gw + x0 + 1]! * tx) * ty;
    }
  }
  return out;
}

/** The ground shadows of a view: dark ground at both hours, in patches, each told a shadow or a change of material. `colours` are the plate frames at the two hours (without them every patch reads as a shadow). */
export function groundPatches(args: { w: number; h: number; lumas: readonly [Gray, Gray]; colours?: readonly [Rgba, Rgba]; covered: Uint8Array }): Patch[] {
  const { w, h, lumas, colours, covered } = args;
  return patchesIn(w, h, lumas, colours, dilate(covered, w, h, 3));
}

/**
 * The canopy's own dark: the same read inside the crowns (the pixels of the tree pieces, their edge worn off by `canopyEdge`), against the lit crown round it. A forest's shadow is mostly
 * one crown over the next and the ground at the trunks' feet, which the ground read skips as covered; this is the best the check does there, and it is not validated: a crown's own dark
 * leaves read as shade too.
 */
export function canopyPatches(args: { w: number; h: number; lumas: readonly [Gray, Gray]; colours?: readonly [Rgba, Rgba]; trees: Uint8Array }): Patch[] {
  const { w, h, lumas, colours, trees } = args;
  const inner = erode(trees, w, h, GROUND.canopyEdge);
  const skip = new Uint8Array(w * h);
  for (let i = 0; i < skip.length; i++) skip[i] = inner[i] ? 0 : 1;
  return patchesIn(w, h, lumas, colours, skip);
}

function patchesIn(w: number, h: number, lumas: readonly [Gray, Gray], colours: readonly [Rgba, Rgba] | undefined, skip: Uint8Array): Patch[] {
  const both = new Uint8Array(w * h).fill(1);
  for (const l of lumas) {
    const ref = litRef(l.data, skip, w, h);
    for (let i = 0; i < both.length; i++) if (skip[i] || l.data[i]! >= GROUND.share * ref[i]!) both[i] = 0;
  }
  const opened = dilate(erode(both, w, h, GROUND.openRadius), w, h, GROUND.openRadius);
  const cc = components(opened, w, h);
  const members = new Map<number, number[]>();
  for (let i = 0; i < opened.length; i++) {
    const l = cc.labels[i]!;
    if (l && cc.sizes[l]! >= GROUND.keepMin) (members.get(l) ?? members.set(l, []).get(l)!).push(i);
  }
  const out: Patch[] = [];
  for (const idx of members.values()) {
    const inside = new Uint8Array(w * h);
    let cx = 0;
    let cy = 0;
    for (const i of idx) {
      inside[i] = 1;
      cx += i % w;
      cy += Math.floor(i / w);
    }
    let ratio: [number, number, number] = [1, 1, 1];
    let shadow = true;
    if (colours) {
      const ring = dilate(inside, w, h, GROUND.ring);
      const sums = colours.map((img) => {
        const si = [0, 0, 0];
        const so = [0, 0, 0];
        let no = 0;
        for (let i = 0; i < inside.length; i++) {
          if (inside[i]) for (let c = 0; c < 3; c++) si[c]! += img.data[i * 4 + c]!;
          else if (ring[i] && !skip[i]) {
            for (let c = 0; c < 3; c++) so[c]! += img.data[i * 4 + c]!;
            no++;
          }
        }
        return no ? si.map((v, c) => v / idx.length / (so[c]! / no)) : [1, 1, 1];
      });
      ratio = [0, 1, 2].map((c) => (sums[0]![c]! + sums[1]![c]!) / 2) as [number, number, number];
      shadow = Math.abs(ratio[0] - ratio[1]) <= GROUND.rgSpread && ratio[2] >= ratio[1] - GROUND.blueLow && ratio[2] <= ratio[1] + GROUND.blueHigh;
    }
    out.push({ idx, ratio, shadow, x: Math.round(cx / idx.length), y: Math.round(cy / idx.length) });
  }
  return out;
}
