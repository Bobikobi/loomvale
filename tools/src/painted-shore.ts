/**
 * The walker's edge along the painted water (`pnpm painted:shore`): the outline of the still water as it is drawn, as closed foot lines of `game/painted/<scene>.blocks.json`.
 *
 * The river's tiles are squares of 64 art px and the drawn bank runs through them, and her soles are drawn 44 px under the point the tiles stop, so by the tiles alone she stood
 * up to 56 px out in the water. The lines are the walker's alone: the kernel's tiles, the fishing and the drinking stay as they are.
 *
 * Read from the field's alpha in `game/test/fixtures/valley-shore-alpha.json`: runs of the exporter's still-water field, the night water's (sha 7e4f58c8, a little wider than the one
 * before it, so it holds on both). Bring a new field's runs there and run this again when the field changes: `game/test/painted-shore.test.ts` fails until the lines agree with it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { BlockLine, BlocksFile } from '../../game/src/painted-blocks';
import { REPO_ROOT } from './load';

/** The field's alpha: per row, runs of dry and wet texels in turn, dry first. */
export interface WaterAlpha {
  w: number;
  h: number;
  rows: number[][];
}

/** Scene px a texel. */
export const TEXEL = 4;
/** The round feet of the shore: half as many as a fence's, and laid this much inside the water's edge, so that their rim is the edge itself. */
export const SHORE_RADIUS = 8;
/** How far in the outline lies, texels: the radius. */
const INSET = SHORE_RADIUS / TEXEL;
/** What the outline may lose when it is thinned, scene px. */
const THIN = 3;
/** A pool shorter round than this is a gleam between two stones (scene px). */
const LEAST = 100;

type Point = [number, number];

export const isShore = (line: Pick<BlockLine, 'kind'>): boolean => line.kind === 'water';

/** The mask with every dry patch smaller than a tile that water closes in filled: reeds, a log, a stone. Nobody stands there, and left dry it cut the water beside it too thin for a line. */
export function filled(wet: Uint8Array, w: number, h: number): Uint8Array {
  const out = wet.slice();
  const seen = wet.slice();
  for (let k = 0; k < seen.length; k++) {
    if (seen[k]) continue;
    seen[k] = 1;
    const patch = [k];
    let rim = false;
    for (let i = 0; i < patch.length; i++) {
      const at = patch[i]!;
      const x = at % w;
      if (x === 0 || x === w - 1 || at < w || at >= w * (h - 1)) rim = true;
      for (const n of [x > 0 ? at - 1 : -1, x + 1 < w ? at + 1 : -1, at - w, at + w]) {
        if (n < 0 || n >= seen.length || seen[n]) continue;
        seen[n] = 1;
        patch.push(n);
      }
    }
    if (!rim && patch.length < (64 / TEXEL) ** 2) for (const at of patch) out[at] = 1;
  }
  return out;
}

export function wetMask(alpha: WaterAlpha): Uint8Array {
  const wet = new Uint8Array(alpha.w * alpha.h);
  alpha.rows.forEach((runs, y) => {
    let x = 0;
    runs.forEach((n, i) => {
      if (i % 2) wet.fill(1, y * alpha.w + x, y * alpha.w + x + n);
      x += n;
    });
  });
  return wet;
}

/** Douglas-Peucker on an open run of points. */
function thin(pts: readonly Point[], by: number): Point[] {
  if (pts.length < 3) return [...pts];
  const [a, b] = [pts[0]!, pts[pts.length - 1]!];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let k = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const p = pts[i]!;
    const off = len === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len;
    if (off > far) {
      far = off;
      k = i;
    }
  }
  if (far <= by) return [a, b];
  return [...thin(pts.slice(0, k + 1), by).slice(0, -1), ...thin(pts.slice(k), by)];
}

/** The outer outlines of the water, a foot's radius in from its edge (the land's rim is no edge), the largest first. */
export function shoreOutlines(alpha: WaterAlpha): Point[][] {
  const { w, h } = alpha;
  const wet = filled(wetMask(alpha), w, h);
  const at = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || wet[y * w + x] === 1;
  const deep = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let all = true;
      for (let dx = -INSET; all && dx <= INSET; dx++) for (let dy = Math.abs(dx) - INSET; all && dy <= INSET - Math.abs(dx); dy++) all = at(x + dx, y + dy);
      if (all) deep[y * w + x] = 1;
    }
  }
  const inner = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && deep[y * w + x] === 1;
  // the unit edges round every deep texel, the water on the right hand
  const next = new Map<number, Point[]>();
  const key = (x: number, y: number): number => y * (w + 1) + x;
  const edge = (ax: number, ay: number, bx: number, by: number): void => {
    const k = key(ax, ay);
    next.set(k, [...(next.get(k) ?? []), [bx, by]]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inner(x, y)) continue;
      if (!inner(x, y - 1)) edge(x, y, x + 1, y);
      if (!inner(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!inner(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
      if (!inner(x - 1, y)) edge(x, y + 1, x, y);
    }
  }
  const out: { area: number; pts: Point[] }[] = [];
  while (next.size) {
    const first = next.keys().next().value!;
    const pts: Point[] = [[first % (w + 1), Math.floor(first / (w + 1))]];
    let area = 0;
    for (let k = first; ;) {
      const ways = next.get(k)!;
      const to = ways.pop()!;
      if (!ways.length) next.delete(k);
      const from = pts[pts.length - 1]!;
      area += from[0] * to[1] - to[0] * from[1];
      k = key(...to);
      if (k === first) break;
      pts.push(to);
    }
    // a negative turn is a dry stone in the middle of the water: nobody stands there. Ground of a tile's size would need a line of its own, since inside a closed line is shut
    if (-area / 2 >= (64 / TEXEL) ** 2) throw new Error(`painted:shore: dry ground of ${-area / 2} texels lies inside the water near ${pts[0]!.map((v) => v * TEXEL).join(',')}: the closed line round it would shut it`);
    if (area > 0 && pts.length * TEXEL >= LEAST) out.push({ area, pts });
  }
  return out.sort((a, b) => b.area - a.area).map(({ pts }) => {
    const half = pts.length >> 1;
    const px = (p: Point): Point => [p[0] * TEXEL, p[1] * TEXEL];
    return [...thin(pts.slice(0, half + 1).map(px), THIN).slice(0, -1), ...thin([...pts.slice(half), pts[0]!].map(px), THIN).slice(0, -1)];
  });
}

export function shoreLines(alpha: WaterAlpha): BlockLine[] {
  return shoreOutlines(alpha).map((pts, i) => ({
    id: `water-${i + 1}`,
    kind: 'water',
    height: 0,
    closed: true,
    r: SHORE_RADIUS,
    why: 'The drawn water\'s edge, made by `pnpm painted:shore` from the still water\'s field. Never edited by hand.',
    pts,
  }));
}

/** The file with the shore's lines made again and every hand-drawn line as it was. */
export function withShore(file: BlocksFile, alpha: WaterAlpha): BlocksFile {
  return { ...file, lines: [...file.lines.filter((l) => !isShore(l)), ...shoreLines(alpha)] };
}

/** The file's own layout: a field a line, the points of a line on one. */
export function printBlocks(file: BlocksFile): string {
  const pts = (p: readonly (readonly number[])[]): string => `[${p.map((q) => `[${q.join(', ')}]`).join(', ')}]`;
  const field = (k: string, v: unknown): string => `"${k}": ${k === 'pts' ? pts(v as number[][]) : JSON.stringify(v)}`;
  const { lines, ...head } = file;
  const top = Object.entries(head).map(([k, v]) => `  ${field(k, v)},\n`).join('');
  const body = lines.map((l) => `    {\n${Object.entries(l).map(([k, v]) => `      ${field(k, v)}`).join(',\n')}\n    }`).join(',\n');
  return `{\n${top}  "lines": [\n${body}\n  ]\n}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = join(REPO_ROOT, 'game', 'painted', 'valley-v1.blocks.json');
  const alpha = JSON.parse(readFileSync(process.argv[2] ?? join(REPO_ROOT, 'game', 'test', 'fixtures', 'valley-shore-alpha.json'), 'utf8')) as WaterAlpha;
  const made = withShore(JSON.parse(readFileSync(path, 'utf8')) as BlocksFile, alpha);
  writeFileSync(path, printBlocks(made));
  console.log(`painted:shore: ${made.lines.filter(isShore).map((l) => `${l.id} ${l.pts.length} points`).join(', ')}`);
}
