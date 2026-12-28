/**
 * The work behind water-overhang.ts, done once on the land and never in the game: the distance to the shore and the depth are worked out again round each thing that hangs over the still water,
 * as if the water went on under it. `pnpm painted:overhangs` writes what differs into the land's own file; in the game the same work took 150 ms and more in one go.
 * Which texels are water is not touched. Pure array code.
 */
import { blurDepth, depthByte, distanceTo, rampOfRadius } from './waterfield';
import type { Outline, Overhangs, Reopened } from './water-overhang';

/** texels round an overhang that are looked at first, and at most: the field's distances end at 63.75, so past twice that no shore can matter */
const ROUND = { first: 64, most: 128 } as const;
/** texels the depth's blur carries a change */
const BLUR = 6;

const inside = (pts: Outline, x: number, y: number): boolean => {
  let odd = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};

/**
 * The dry texels of a window that the field's channel `c` (0 the shore, 1 what stands in the water) was measured from. A dry texel's own colour cannot be asked: a canvas gives none where the alpha is 0.
 * The water beside it can: a texel it touches is never further from its class than from it, so one whose neighbour reads further is of the other class. Only texels that touch water are named.
 */
function edgeOf(c: 0 | 1, field: Uint8ClampedArray, w: number, box: { x0: number; y0: number; ww: number; hh: number }, water: Uint8Array): Uint8Array {
  const { x0, y0, ww, hh } = box;
  const out = new Uint8Array(ww * hh);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < ww; x++) {
      if (water[y * ww + x]) continue;
      let wet = false;
      let other = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= ww || yy >= hh || !water[yy * ww + xx]) continue;
          wet = true;
          if (field[((y0 + yy) * w + x0 + xx) * 4 + c]! > (dx && dy ? 6 : 4)) other = true; // a side is 1 texel off, a corner 1.41, in quarters
        }
      }
      out[y * ww + x] = wet && !other ? 1 : 0;
    }
  }
  return out;
}

/**
 * Puts the baked field and ramp (RGBA, `w` x `h` texels of `art` scene px) right under one overhang, in place; `all` are the land's outlines, none of which is a shore. The field's red becomes the distance
 * to the nearest shore that is one, its green the distance to the nearest thing that stands in the water; its blue stays the distance to the nearest dry texel, which the smooth outline needs. The ramp's red
 * takes the difference the open water makes, and its blue, which nothing used, is 255 where a texel's nearest dry one was the overhang: there the shader ends the water on the drawn stone and not on a
 * bank. Returns the water texels it changed.
 */
export function openUnder(field: Uint8ClampedArray, ramp: Uint8ClampedArray, w: number, h: number, pts: Outline, all: readonly Outline[], art: number, round: number = ROUND.first): number {
  const xs = pts.map((p) => p[0] / art);
  const ys = pts.map((p) => p[1] / art);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - round);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - round);
  const ww = Math.min(w, Math.ceil(Math.max(...xs)) + round) - x0;
  const hh = Math.min(h, Math.ceil(Math.max(...ys)) + round) - y0;
  if (ww <= 0 || hh <= 0) return 0;
  const at = (i: number): number => ((y0 + ((i / ww) | 0)) * w + x0 + (i % ww)) * 4;
  const water = new Uint8Array(ww * hh);
  const under = new Uint8Array(ww * hh);
  const open = new Uint8Array(ww * hh);
  let hung = 0;
  for (let i = 0; i < water.length; i++) {
    if (field[at(i) + 3]! >= 128) {
      water[i] = 1;
      continue;
    }
    const x = (x0 + (i % ww) + 0.5) * art;
    const y = (y0 + ((i / ww) | 0) + 0.5) * art;
    if (all.some((o) => inside(o, x, y))) under[i] = 1;
    else open[i] = 1;
    hung += under[i]!;
  }
  if (!hung) return 0;
  // the shore's distance, then the standing things': only a texel whose nearest of the class was an overhang changes
  const next: { c: 0 | 1; i: number; v: number }[] = [];
  for (const c of [0, 1] as const) {
    const edge = edgeOf(c, field, w, { x0, y0, ww, hh }, water);
    const hang = edge.map((v, i) => v & under[i]!);
    if (!hang.includes(1)) continue;
    const dHang = distanceTo(hang, ww, hh);
    const d = distanceTo(edge.map((v, i) => v & open[i]!), ww, hh);
    for (let i = 0; i < water.length; i++) {
      const old = field[at(i) + c]!;
      if (!water[i] || old === 255 || Math.round(dHang[i]! * 4) > old || Math.round(d[i]! * 4) <= old) continue;
      // one that lies nearer the window's edge than its new shore could have a nearer one outside: then a wider window is looked at
      const x = i % ww;
      const y = (i / ww) | 0;
      const edgeAt = Math.min(x0 > 0 ? x : Infinity, y0 > 0 ? y : Infinity, x0 + ww < w ? ww - 1 - x : Infinity, y0 + hh < h ? hh - 1 - y : Infinity);
      if (round < ROUND.most && edgeAt < Math.min(64, d[i]!)) return openUnder(field, ramp, w, h, pts, all, art, round * 2);
      next.push({ c, i, v: Math.min(255, Math.round(d[i]! * 4)) });
    }
  }
  if (!next.length) return 0;
  const changed = new Set<number>();
  let bx0 = ww;
  let by0 = hh;
  let bx1 = -1;
  let by1 = -1;
  for (const { c, i, v } of next) {
    field[at(i) + c] = v;
    changed.add(i);
    bx0 = Math.min(bx0, i % ww);
    by0 = Math.min(by0, (i / ww) | 0);
    bx1 = Math.max(bx1, i % ww);
    by1 = Math.max(by1, (i / ww) | 0);
  }
  for (const i of changed) if (Math.min(field[at(i)]!, field[at(i) + 1]!) > field[at(i) + 2]!) ramp[at(i) + 2] = 255;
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
  const dUnder = distanceTo(under, ww, hh);
  const was = blurDepth(...cut(dOpen.map((v, i) => Math.min(v, dUnder[i]!)), water), cw, ch);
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
  return changed.size;
}

/** What `openUnder` changes for all the land's overhangs together, as the file keeps it. */
export function reopenedOf(field: Uint8ClampedArray, ramp: Uint8ClampedArray, w: number, h: number, hangs: Overhangs['hangs'], art: number): Reopened {
  // as a canvas would hand them over: no colour where the alpha is 0
  const canvas = (p: Uint8ClampedArray): Uint8ClampedArray => p.map((v, i) => (p[i - (i % 4) + 3] ? v : 0));
  const f = canvas(field);
  const r = canvas(ramp);
  const f0 = f.slice();
  const r0 = r.slice();
  const all = hangs.map((o) => o.pts);
  for (const o of all) openUnder(f, r, w, h, o, all, art);
  const out: Reopened = { w, h, skip: [], shore: [], things: [], depth: [], hung: [] };
  let last = 0;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    if (f[k] === f0[k] && f[k + 1] === f0[k + 1] && r[k] === r0[k] && r[k + 2] === r0[k + 2]) continue;
    out.skip.push(i - last);
    last = i;
    out.shore.push(f[k]!);
    out.things.push(f[k + 1]!);
    out.depth.push(r[k]!);
    out.hung.push(r[k + 2] ? 1 : 0);
  }
  return out;
}
