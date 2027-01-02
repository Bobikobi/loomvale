/**
 * Which pieces of a painted land hold one crown between them. The land is not cut a tree to a piece: a crown in a dense wood is often cut down a straight line, one half in the piece with the
 * trunk and the other in a piece of its own. The sun's gold runs from side to side of a crown's box (game/src/painted-crown-light.ts), so the two halves need one box, or the gold starts anew
 * at the cut and a hard edge stands in the middle of the crown.
 *
 *   pnpm painted:crown-joins
 *
 * It writes `game/painted/<scene>.crown-joins.json`. Run it when the land is cut anew (painted-crown-light.test.ts then fails on the sums). A cut is told by its shape: leaves of two
 * pieces that touch along one straight line of `CUT` px or more, which no drawn outline does. The longest cuts are joined first, and a join is left out when the whole would grow wider than `WIDE`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crownBox, type CrownRect } from '../../game/src/painted-crown-light';
import { pieceOf, type Pieces } from '../../game/src/painted-pieces';
import { LEAFY } from '../../game/src/painted-wind';
import { REPO_ROOT } from './load';
import { platePieces } from './node-crowns';
import { openPaintedScene, type ManifestFile } from './painted-store';

const SCENE = 'valley-v1';
/** The shortest straight line of touching leaves that counts as a cut, in art px. */
export const CUT = 12;
/** The widest box a joined crown may have, in art px (five tiles): past it the gold of a whole wood would lie on its one end. */
export const WIDE = 320;
const OPAQUE = 128;

/** A leafy piece: its place in the scene and which of its own pixels are opaque. */
export interface Leafy { i: number; kind: string; x0: number; y0: number; w: number; h: number; solid(x: number, y: number): boolean }

/** The longest straight line along which two pieces touch, px. */
export function cutBetween(a: Leafy, b: Leafy): number {
  const x0 = Math.max(a.x0, b.x0) - 1;
  const y0 = Math.max(a.y0, b.y0) - 1;
  const x1 = Math.min(a.x0 + a.w, b.x0 + b.w) + 1;
  const y1 = Math.min(a.y0 + a.h, b.y0 + b.h) + 1;
  if (x1 - x0 < 2 || y1 - y0 < 2) return 0;
  const on = (o: Leafy, x: number, y: number): boolean => x >= o.x0 && y >= o.y0 && x < o.x0 + o.w && y < o.y0 + o.h && o.solid(x - o.x0, y - o.y0);
  const cols = new Map<string, number>();
  let best = 0;
  const add = (key: string): void => { const n = (cols.get(key) ?? 0) + 1; cols.set(key, n); best = Math.max(best, n); };
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const [pa, pb] = [on(a, x, y), on(b, x, y)];
    if (!pa && !pb) continue;
    if (pa && on(b, x + 1, y)) add(`ab${x}`);
    if (pb && on(a, x + 1, y)) add(`ba${x}`);
    if (pa && on(b, x, y + 1)) add(`a/b${y}`);
    if (pb && on(a, x, y + 1)) add(`b/a${y}`);
  }
  return best;
}

/** The pieces that hold one crown between them, by number, the longest cuts first. */
export function joinCrowns(pieces: readonly Leafy[], cut = CUT, wide = WIDE): number[][] {
  const cuts: { n: number; a: number; b: number }[] = [];
  pieces.forEach((a, k) => pieces.slice(k + 1).forEach((b, j) => {
    const n = cutBetween(a, b);
    if (n >= cut) cuts.push({ n, a: k, b: k + 1 + j });
  }));
  cuts.sort((p, q) => q.n - p.n || p.a - q.a || p.b - q.b);
  const group = pieces.map((_, k) => [k]);
  const edge = (box: CrownRect): number => box.x + box.w;
  for (const { a, b } of cuts) {
    if (group[a] === group[b]) continue;
    const all = [...group[a]!, ...group[b]!];
    const boxes = all.map((k) => crownBox(pieces[k]!));
    if (Math.max(...boxes.map(edge)) - Math.min(...boxes.map((r) => r.x)) > wide) continue;
    for (const k of all) group[k] = all;
  }
  return [...new Set(group)].filter((g) => g.length > 1).map((g) => g.map((k) => pieces[k]!.i).sort((p, q) => p - q)).sort((p, q) => p[0]! - q[0]!);
}

async function write(): Promise<string> {
  const painted = join(REPO_ROOT, 'game/painted');
  const ids = JSON.parse(readFileSync(join(painted, `${SCENE}.pieces.json`), 'utf8')) as Pieces;
  const { pieces } = await platePieces(openPaintedScene(SCENE));
  const leafy = pieces.filter(({ o }) => LEAFY.has(o.kind) && !(o as { masspart?: boolean }).masspart).map(({ o, rgba }): Leafy => {
    const bits = new Uint8Array(o.w * o.h);
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) bits[y * o.w + x] = rgba(x, y)[3]! >= OPAQUE ? 1 : 0;
    return { i: o.i, kind: o.kind, x0: o.x0, y0: o.y0, w: o.w, h: o.h, solid: (x, y) => bits[y * o.w + x] === 1 };
  });
  const joins = joinCrowns(leafy).map((g) => g.map((i) => pieceOf(ids, i)!));
  const { files } = JSON.parse(readFileSync(join(painted, `${SCENE}.json`), 'utf8')) as { files: ManifestFile[] };
  const head = { format: 1, scene: SCENE, from: files.find((f) => f.path === 'scene.json')!.sha256 };
  writeFileSync(join(painted, `${SCENE}.crown-joins.json`), `${JSON.stringify(head, null, 1).slice(0, -2)},\n "joins": [\n${joins.map((g) => `  ${JSON.stringify(g)}`).join(',\n')}\n ]\n}\n`);
  return `${joins.length} crowns in ${joins.flat().length} of ${leafy.length} leafy pieces`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await write());
