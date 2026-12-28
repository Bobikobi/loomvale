/**
 * The thin edge of the things that lie and stand on the ground (the owner's pick of 28.12, record hub:object-lines-1227:edge): one pixel in a darker shade of the thing's own colour,
 * in place of the kit's ink line `#1b1a2e`. Made by `pnpm bundle` on the copies in `game/public/kit`, for every kit; the kit's own files keep their ink, and nothing is done at play time.
 *
 * The line is the ink reached from a frame's edge, at most DEEP pixels in (a counter's or a hearth's line is three); ink deeper than that is the drawing's own dark and stays. Every
 * line pixel takes the colour of what lies inside it, then the edge pixels alone are darkened to OWN_SHARE. The silhouette, the alpha and the size never change.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { edgePixels, isInk, type Raster } from './ink';

/** how far in from the edge the ink line is followed */
export const DEEP = 3;
/** the edge pixel's colour is the colour inside it at this share: the picture the owner picked was made with it */
export const OWN_SHARE = 0.5;

/** What keeps its drawn edge though it lies among the props: an animal, a flame, a thing of the air (people and animals are not in the pick; the manager's ruling of 28.12).
 * A flame or a thing of the air is known by its name in any kit (`mira_flame_a`). Another kit's animal asks for no outline in its spec entry (`"outline": false`): it then has no ink line to thin, and the check passes it by. */
const LEFT_OUT = /^props\/(shop_cat|hazard_wolf|(\w+_)?(flame|air|fog)(_\w+)?)$/;

/** Whether a kit sprite (`props/oak_cut`, `items/axe`) wears the thin edge: a prop or an item at the rich density, no clip, not left out. */
export function wearsOwnEdge(name: string, s: { density?: number; clip?: unknown }): boolean {
  return /^(props|items)\//.test(name) && s.density === 4 && s.clip === undefined && !LEFT_OUT.test(name);
}

/** The opaque pixels beside `p`, inside its own frame. */
export function besideIn(r: Raster, p: number, frameW: number, frameH: number): number[] {
  const x = p % r.width;
  const y = Math.floor(p / r.width);
  const out: number[] = [];
  if (x % frameW > 0) out.push(p - 1);
  if (x % frameW < frameW - 1) out.push(p + 1);
  if (y % frameH > 0) out.push(p - r.width);
  if (y % frameH < frameH - 1) out.push(p + r.width);
  return out.filter((q) => r.data[q * 4 + 3] === 255);
}

/** Gives the picture its thin edge, in place. Returns how many line pixels changed. */
export function ownEdge(r: Raster, frameW: number, frameH: number): number {
  const edge = edgePixels(r, frameW, frameH).filter((p) => isInk(r, p));
  const line = new Set(edge);
  let front = edge;
  for (let d = 1; d < DEEP; d++) {
    const next: number[] = [];
    for (const p of front)
      for (const q of besideIn(r, p, frameW, frameH))
        if (!line.has(q) && isInk(r, q)) {
          line.add(q);
          next.push(q);
        }
    front = next;
  }
  // the colour goes outward from what is not ink, ring by ring through the ink, each pixel taking the mean of its coloured neighbours; ink deeper than the line passes it on and stays ink itself,
  // so a post drawn in solid ink (the jar shelf's) gets a coloured rim and no edge darker than the ink
  const colour = new Map<number, number[]>();
  const left = new Set(line);
  const seen = new Set(line);
  for (const p of seen) for (const q of besideIn(r, p, frameW, frameH)) if (isInk(r, q)) seen.add(q); // the whole of the ink the line belongs to
  const wave = new Set(seen);
  while (left.size > 0) {
    const ring: [number, number[]][] = [];
    for (const p of wave) {
      const from = besideIn(r, p, frameW, frameH).filter((q) => !seen.has(q) || colour.has(q));
      if (from.length > 0) ring.push([p, [0, 1, 2].map((c) => Math.round(from.reduce((t, q) => t + (colour.get(q)?.[c] ?? r.data[q * 4 + c]!), 0) / from.length))]);
    }
    if (ring.length === 0) break; // a part that is ink all through stays as it is
    for (const [p, rgb] of ring) {
      colour.set(p, rgb);
      wave.delete(p);
      left.delete(p);
    }
  }
  for (const p of line) if (!left.has(p)) for (let c = 0; c < 3; c++) r.data[p * 4 + c] = colour.get(p)![c]!;
  for (const p of edge) if (!left.has(p)) for (let c = 0; c < 3; c++) r.data[p * 4 + c] = Math.round(r.data[p * 4 + c]! * OWN_SHARE);
  return line.size - left.size;
}

/** The bars of the edge, read off the picture the owner picked (28.12): no ink on the edge, one art pixel wide, and the edge at .43 (noon) and .50 (night) of the light inside it, with
 * .21 and .20 of its pixels under .40. Today's ink line has .55 of them there in the middle picture of the kit; the thin edge at most .13. */
export const EDGE_BARS = { ink: 0.05, second: 0.05, share: 0.4, under: 0.25 } as const;

export interface EdgeMeasure {
  /** the share of the edge pixels that are ink */
  ink: number;
  /** the share of the second row of pixels, just inside the edge, that are ink: over the bar the line is thick */
  second: number;
  /** the light of an edge pixel as a share of the light just inside it, the median: under the bar the line is dark */
  share: number;
  /** the part of the edge pixels that stand under `EDGE_BARS.share`: over the bar a stretch of the line is dark though the middle of it is not */
  under: number;
}

const light = (r: Raster, p: number): number => 0.2126 * r.data[p * 4]! + 0.7152 * r.data[p * 4 + 1]! + 0.0722 * r.data[p * 4 + 2]!;

/** Measures a picture's edge; undefined for a picture with no opaque pixel, or none inside its edge. */
export function measureEdge(r: Raster, frameW: number, frameH: number): EdgeMeasure | undefined {
  const edge = edgePixels(r, frameW, frameH);
  const outer = new Set(edge);
  const second = new Set<number>();
  const shares: number[] = [];
  for (const p of edge) {
    const inside = besideIn(r, p, frameW, frameH).filter((q) => !outer.has(q));
    if (inside.length === 0) continue;
    for (const q of inside) second.add(q);
    shares.push(light(r, p) / Math.max(1, inside.reduce((t, q) => t + light(r, q), 0) / inside.length));
  }
  if (shares.length === 0) return undefined;
  shares.sort((a, b) => a - b);
  const inkOf = (ps: Iterable<number>, n: number): number => [...ps].filter((p) => isInk(r, p)).length / n;
  return { ink: inkOf(edge, edge.length), second: inkOf(second, second.size), share: shares[shares.length >> 1]!, under: shares.filter((v) => v < EDGE_BARS.share).length / shares.length };
}

/** What is wrong with a finished edge, in words, or undefined when it is thin and of the thing's own colour. */
export function edgeProblem(m: EdgeMeasure): string | undefined {
  const pct = (v: number): string => `${(v * 100).toFixed(0)}%`;
  if (m.ink > EDGE_BARS.ink) return `${pct(m.ink)} of its edge is still the dark ink line, at most ${pct(EDGE_BARS.ink)} may be`;
  if (m.second > EDGE_BARS.second) return `its line is thick: ${pct(m.second)} of the pixels just inside the edge are ink, at most ${pct(EDGE_BARS.second)} may be`;
  if (m.share < EDGE_BARS.share) return `its line is dark: the edge has ${pct(m.share)} of the light just inside it, at least ${pct(EDGE_BARS.share)} is needed`;
  if (m.under > EDGE_BARS.under) return `its line is dark in part: ${pct(m.under)} of the edge has under ${pct(EDGE_BARS.share)} of the light just inside it, at most ${pct(EDGE_BARS.under)} may`;
  return undefined;
}

/** `pnpm bundle`'s step: the copies under `publicDir` that wear the thin edge get it. `sprites` is the bundle's table (`<kit id>:<name>`). */
export function edgeCopies(sprites: Record<string, { url: string; w: number; h: number; density?: number; clip?: unknown }>, publicDir: string): { pictures: number; pixels: number } {
  const done = new Set<string>();
  let pictures = 0;
  let pixels = 0;
  for (const [ref, s] of Object.entries(sprites)) {
    if (done.has(s.url) || !wearsOwnEdge(ref.slice(ref.indexOf(':') + 1), s)) continue;
    done.add(s.url);
    const path = join(publicDir, s.url);
    const png = PNG.sync.read(readFileSync(path));
    const n = ownEdge(png, s.w, s.h);
    if (n === 0) continue;
    writeFileSync(path, PNG.sync.write(png));
    pictures++;
    pixels += n;
  }
  return { pictures, pixels };
}
