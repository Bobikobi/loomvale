/**
 * What hangs over a painted land's still water: a bridge's deck and arch, a jetty's planks. They are painted into the ground and joined to the banks, so the baked field (waterfield.ts waterFieldOf)
 * takes them for a shore, and the foam, the wet band and the shallows ran along the inside of the arch. The land says which drawn things hang (`game/painted/<scene>.overhangs.json`), and here
 * the baked pictures are put right once, as they load: the distance to the shore and the depth are worked out again round each as if the water went on under it. Which texels are water is not touched.
 * Pure array code, no Phaser.
 */
import { blurDepth, depthByte, distanceTo, rampOfRadius } from './waterfield';

export interface Overhangs {
  format: 1;
  scene: string;
  /** each: the outline of its dry texels, scene px; what stands in the water (a foot, a post) is outside it */
  hangs: { id: string; pts: [number, number][] }[];
}

/** The land's overhangs, none when the file is missing, not this land's, or an outline is no outline. */
export function overhangsOf(raw: unknown, scene: string): Overhangs['hangs'] {
  const f = raw as Partial<Overhangs> | null | undefined;
  if (!f || f.format !== 1 || f.scene !== scene || !Array.isArray(f.hangs)) return [];
  return f.hangs.filter((h) => Array.isArray(h?.pts) && h.pts.length > 2 && h.pts.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])));
}

/** texels round an overhang that are looked at first, and at most: the field's distances end at 63.75, so past twice that no shore can matter */
const ROUND = { first: 32, most: 128 } as const;
/** texels the depth's blur carries a change */
const BLUR = 6;

const inside = (pts: readonly (readonly [number, number])[], x: number, y: number): boolean => {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};

/**
 * Puts the baked field and ramp (RGBA, `w` x `h` texels of `art` scene px) right under one overhang, in place. The field's red becomes the distance to the nearest shore that is one; its blue stays the
 * distance to the nearest dry texel, which the smooth outline needs. The ramp's red takes the difference the open water makes, and its blue, which nothing used, is 255 where a texel's nearest shore was the
 * overhang: there the shader ends the water on the drawn stone and not on a bank. Returns the water texels it changed.
 */
export function openUnder(field: Uint8ClampedArray, ramp: Uint8ClampedArray, w: number, h: number, pts: readonly (readonly [number, number])[], art: number, round: number = ROUND.first): number {
  const xs = pts.map((p) => p[0] / art);
  const ys = pts.map((p) => p[1] / art);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - round);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - round);
  const ww = Math.min(w, Math.ceil(Math.max(...xs)) + round) - x0;
  const hh = Math.min(h, Math.ceil(Math.max(...ys)) + round) - y0;
  if (ww <= 0 || hh <= 0) return 0;
  const water = new Uint8Array(ww * hh);
  const shore = new Uint8Array(ww * hh);
  const under = new Uint8Array(ww * hh);
  const open = new Uint8Array(ww * hh);
  let hung = 0;
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < ww; x++) {
      const i = y * ww + x;
      const k = ((y0 + y) * w + x0 + x) * 4;
      if (field[k + 3]! >= 128) {
        water[i] = 1;
        continue;
      }
      const hang = inside(pts, (x0 + x + 0.5) * art, (y0 + y + 0.5) * art);
      if (hang) hung++;
      under[i] = hang ? 1 : 0;
      open[i] = hang ? 0 : 1;
      shore[i] = !hang && field[k] === 0 ? 1 : 0;
    }
  }
  if (!hung) return 0;
  const d = distanceTo(shore, ww, hh);
  const dHang = distanceTo(under, ww, hh);
  // only a texel whose shore was the overhang changes. One that lies nearer the window's edge than its new shore could have a nearer one outside: then a wider window is looked at
  const mine = (i: number, k: number): boolean => water[i] === 1 && Math.round(dHang[i]! * 4) <= field[k]! && field[k]! < 255 && Math.round(d[i]! * 4) > field[k]!;
  if (round < ROUND.most) {
    for (let i = 0; i < water.length; i++) {
      const x = i % ww;
      const y = (i - x) / ww;
      if (!mine(i, ((y0 + y) * w + x0 + x) * 4)) continue;
      const edge = Math.min(x0 > 0 ? x : Infinity, y0 > 0 ? y : Infinity, x0 + ww < w ? ww - 1 - x : Infinity, y0 + hh < h ? hh - 1 - y : Infinity);
      if (edge < Math.min(64, d[i]!)) return openUnder(field, ramp, w, h, pts, art, round * 2);
    }
  }
  let changed = 0;
  let bx0 = ww;
  let by0 = hh;
  let bx1 = -1;
  let by1 = -1;
  for (let i = 0; i < water.length; i++) {
    const x = i % ww;
    const y = (i - x) / ww;
    const k = ((y0 + y) * w + x0 + x) * 4;
    if (!mine(i, k)) continue;
    field[k] = Math.min(255, Math.round(d[i]! * 4));
    ramp[k + 2] = 255;
    changed++;
    bx0 = Math.min(bx0, x);
    by0 = Math.min(by0, y);
    bx1 = Math.max(bx1, x);
    by1 = Math.max(by1, y);
  }
  if (!changed) return 0;
  // the depth, before and after, over the changed part and what its blur reaches: the difference goes on the stored value, so what was agreed on there stays
  bx0 = Math.max(0, bx0 - 2 * BLUR);
  by0 = Math.max(0, by0 - 2 * BLUR);
  const cw = Math.min(ww, bx1 + 2 * BLUR + 1) - bx0;
  const ch = Math.min(hh, by1 + 2 * BLUR + 1) - by0;
  const cut = (dist: Float32Array, wet: Uint8Array): [Float32Array, Uint8Array] => {
    const raw = new Float32Array(cw * ch);
    const m = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = (by0 + y) * ww + bx0 + x;
        m[y * cw + x] = wet[i]!;
        raw[y * cw + x] = wet[i] ? Math.min(dist[i]!, 63) : 0;
      }
    }
    return [raw, m];
  };
  const dOpen = distanceTo(open, ww, hh);
  const was = blurDepth(...cut(dOpen.map((v, i) => Math.min(v, dHang[i]!)), water), cw, ch);
  const now = blurDepth(...cut(dOpen, water), cw, ch);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const c = y * cw + x;
      if (!water[(by0 + y) * ww + bx0 + x] || now[c] === was[c]) continue;
      const k = ((y0 + by0 + y) * w + x0 + bx0 + x) * 4;
      // the body's strength (green, 0.5 + G / 255) gives its radius back, and that its reach (rampPixels)
      const { reach } = rampOfRadius((ramp[k + 1]! / 255) * 50);
      ramp[k] = Math.min(255, Math.max(0, ramp[k]! + depthByte(now[c]!, reach) - depthByte(was[c]!, reach)));
    }
  }
  return changed;
}
