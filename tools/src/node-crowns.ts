/**
 * `pnpm check` refuses a node or a find of the valley that stands half hidden or more (public #1553): the player walks up to a tree, a ruin's wall or a heap of
 * stones and never sees the mushrooms, the log or the mound there is to work.
 *
 * What is counted is the thing's own opaque pixels, drawn as the game draws it (the kit's sheet at its art height, its foot on its tile's bottom edge), and how many of them lie
 * under an opaque pixel of something drawn later: a standing piece of the plate (trees, bushes, rocks, ruins, houses, all of them), a tree of the woods, a prop of the
 * map or another standing node. A node is covered by what has its foot lower on the screen. A find (picked up by hand or dug) lies on the ground, under everything that
 * stands, whatever its foot. Under half covered passes, from half up fails (`HIDDEN_PCT`). A thing taller than a tile is judged on its lowest tile, the part a player walks up to and presses.
 * A node a reaction makes appear is held to it as well, unless its reaction can never hold where it hangs.
 * Not covered: the plate's flat walls layer, which is drawn under every find and node, a stroke of a painted piece thinner than about 2 px (its cell is under half filled),
 * and what a reaction makes appear, which hides other things only while its condition holds.
 *
 * The plate's pictures are store files CI's check does not fetch, so the shapes of its pieces are kept beside its manifest (`valley-v1.crowns.json`), in cells of `GRAIN` px and
 * named by the checksums of the files they were read from: a new plate without new shapes fails here. `pnpm painted:crowns` writes the file.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PNG } from 'pngjs';
import { appearSlots, tagAt, type Bundle } from '@game/kernel';
import type { StreamUnitMeta } from '../../game/src/painted-stream';
import { propDepth } from '../../game/src/prop-depth';
import { DIG_SPOT_SPRITE } from '../../game/src/config';
import { artHeightOf } from './kit/object-sizes';
import { CAST_SCALE, opaqueHeight } from './kit/cast-scale';
import { REPO_ROOT, type Issue } from './load';
import { drawnSize } from './occluder-gate';
import { readLayer } from './painted-plate';
import { openPaintedScene, type ManifestFile } from './painted-store';
import { readPng } from './pngcache';
import { OAK_CUT, oakDrawingAt } from '../../game/src/painted-cuts-core';
import { paintedOaks, OAK_SHEET } from './painted-oaks';
import { CELL, SCENE, footOf, goneNumbers } from './valley-overlap';

const CROWNS = `game/painted/${SCENE}.crowns.json`;
const WOODS = `game/painted/${SCENE}.woods.json`;
const WOODS_SHEET = `game/painted/${SCENE}.woods.png`;
const INDEX = 'tiles/index.json';
/** The side of a cell of a kept shape, in scene px: the smallest thing on the ground is 8 px high. */
export const GRAIN = 4;
/** From this share of its pixels covered, a thing is hidden (the manager's line, 22.12). */
export const HIDDEN_PCT = 50;
/** An item lying on the ground: a quarter of a tile, about the middle of its tile (game/src/senses.ts). */
const LYING = CELL / 4;
/** Less opaque than this and the eye sees what is behind. */
const OPAQUE = 128;

/** Something drawn, in scene px: where its picture's left top lies, its size, and which of its pixels are opaque. */
export interface Drawn { x: number; y: number; w: number; h: number; opaque: (x: number, y: number) => boolean }
/** Something that stands: its name, the row its foot stands on, and its picture. `id` when it is a node, which does not hide itself. */
export interface Cover extends Drawn { who: string; foot: number; id?: string }
/** A gatherable thing: a node on its tile, or (`lies`) a find on the ground under everything that stands. */
export interface Standing extends Drawn { id: string; tile: readonly [number, number]; foot: number; lies?: true }

/** A piece of the plate as it is kept: its name, its picture box in scene px, its foot's row, and its shape, a bit for each cell of `GRAIN` px, row by row, in base64. */
export type Piece = readonly [who: string, x: number, y: number, w: number, h: number, foot: number, shape: string];

export interface CrownsFile {
  format: 2;
  scene: string;
  /** the plate's files the shapes were read from, by checksum */
  from: Record<string, string>;
  pieces: Piece[];
}

interface PlateObject { i: number; kind: string; x0: number; y0: number; w: number; h: number; fy: number }
interface PlateIndex { units: StreamUnitMeta[]; pieces: ([number, number, number] | null)[] }
interface WoodsPiece { id: string; x: number; y: number; w: number; h: number; sx: number; sy: number; fx: number; fy: number }
interface WoodsFile { trees: WoodsPiece[]; stones?: WoodsPiece[] }

/** A picture's shape in cells of `GRAIN` px: a cell is filled when half of its pixels are opaque. */
export function shapeOf(w: number, h: number, opaque: (x: number, y: number) => boolean): string {
  const [cols, rows] = [Math.ceil(w / GRAIN), Math.ceil(h / GRAIN)];
  const bits = Buffer.alloc(Math.ceil((cols * rows) / 8));
  for (let i = 0; i < cols * rows; i++) {
    const [cx, cy] = [(i % cols) * GRAIN, Math.floor(i / cols) * GRAIN];
    let on = 0;
    let all = 0;
    for (let y = cy; y < Math.min(h, cy + GRAIN); y++) for (let x = cx; x < Math.min(w, cx + GRAIN); x++) { all++; if (opaque(x, y)) on++; }
    if (on * 2 >= all) bits[i >> 3]! |= 1 << (i & 7);
  }
  return bits.toString('base64');
}

export function pieceCover([who, x, y, w, h, foot, shape]: Piece): Cover {
  const bits = Buffer.from(shape, 'base64');
  const cols = Math.ceil(w / GRAIN);
  return { who, x, y, w, h, foot, opaque: (px, py) => { const i = Math.floor(py / GRAIN) * cols + Math.floor(px / GRAIN); return ((bits[i >> 3]! >> (i & 7)) & 1) === 1; } };
}

/** The percent of a thing's pixels something else is drawn over (not rounded, so the line is where it says), and what covers the most of it. A thing taller than a tile is read on its lowest tile. */
export function hiddenShare(n: Standing, covers: readonly Cover[]): { pct: number; by?: string } {
  const over = covers.filter((c) => c.id !== n.id && (n.lies || c.foot > n.foot) && c.x < n.x + n.w && c.x + c.w > n.x && c.y < n.y + n.h && c.y + c.h > n.y);
  const counts = over.map(() => 0);
  let all = 0;
  let hidden = 0;
  for (let y = Math.max(0, n.foot - CELL - n.y); y < n.h; y++) {
    for (let x = 0; x < n.w; x++) {
      if (!n.opaque(x, y)) continue;
      all++;
      let under = false;
      over.forEach((c, i) => {
        const [cx, cy] = [n.x + x - c.x, n.y + y - c.y];
        if (cx < 0 || cy < 0 || cx >= c.w || cy >= c.h || !c.opaque(cx, cy)) return;
        counts[i]!++;
        under = true;
      });
      if (under) hidden++;
    }
  }
  const most = Math.max(0, ...counts);
  return { pct: all === 0 ? 0 : (100 * hidden) / all, ...(most > 0 ? { by: over[counts.indexOf(most)]!.who } : {}) };
}

/** A kit sprite as the painted land draws it, its foot at the middle of `foot`: the sheet's first frame at its art height, or by its density. Undefined for a sprite whose picture is not in the kit. */
function kitDrawn(b: Bundle, repo: string, ref: string, [fx, fy]: readonly [number, number]): Drawn | undefined {
  const s = b.sprites[ref];
  const [kit, name] = ref.split(':') as [string, string];
  const file = join(repo, 'content', 'kit', kit.split('/')[0]!, `${name}.png`);
  if (!s || !existsSync(file)) return undefined;
  const png: PNG = readPng(file);
  const height = artHeightOf(name);
  const cols = s.cols ?? s.frames;
  const ratio = height === undefined ? (CAST_SCALE * 4) / s.density : height / opaqueHeight(png, s.w, s.h, cols, s.frames);
  const { w, h } = drawnSize(s.w, s.h, ratio);
  const at = (v: number, most: number): number => Math.min(most - 1, Math.floor(v / ratio));
  return { x: Math.round(fx - w / 2), y: Math.round(fy - h), w, h, opaque: (x, y) => png.data[(at(y, s.h) * png.width + at(x, s.w)) * 4 + 3]! >= OPAQUE };
}

/** Every node of the map that can be gathered and every find, the nodes a reaction makes appear too. Fishing spots lie on the water and are not drawn as a thing. One whose picture cannot be read is named in `unread`. */
export function standingNodes(b: Bundle, repo = REPO_ROOT, unread: string[] = []): Standing[] {
  const out: Standing[] = [];
  const oaks = paintedOaks(b, repo);
  const oakSheet = oaks ? readPng(join(repo, OAK_SHEET)) : undefined;
  const add = (id: string, x: number, y: number, ref: string, lies?: true): void => {
    const foot = footOf(x, y);
    const oak = ref === `core/base-kit:${OAK_CUT}` && oaks ? oakDrawingAt(oaks.drawings, x, y) : undefined;
    const p = oak && oaks?.data.pieces[oak.cut];
    if (oak && p && oakSheet) {
      const flip = oak.flip;
      out.push({ id, tile: [x, y], foot: foot[1], x: foot[0] - (flip ? p.w - p.fx : p.fx), y: foot[1] - p.h,
        w: p.w, h: p.h, opaque: (x, y) => oakSheet.data[((p.sy + y) * oakSheet.width + p.sx + (flip ? p.w - 1 - x : x)) * 4 + 3]! >= OPAQUE });
      return;
    }
    const drawn = kitDrawn(b, repo, ref, foot);
    if (drawn) out.push({ id, tile: [x, y], foot: foot[1], ...drawn, ...(lies ? { lies } : {}) });
    else unread.push(`${id} (${ref})`);
  };
  for (const [id, n] of Object.entries(b.instances)) {
    const r = n.kind === 'resource' ? b.resources[n.source] : undefined;
    // a tree of the painting is one of the plate's own pieces, among the covers already: the kit's oak is not drawn there, and a stump stands only while that piece is gone; one drawn again as a cut (trees.json `redrawn`) stands as the kit's own do
    if (r && !r.place.water && (!r.painted || (oaks && oakDrawingAt(oaks.drawings, n.x, n.y)))) add(id, n.x, n.y, r.sprite);
    const t = n.kind === 'treasure' ? b.treasures[n.source] : undefined;
    if (!t) continue;
    // a dug find is a mound at the tile's foot, one picked up by hand lies about the middle of its tile (game/src/scenes/world.ts, buildNodes)
    if (t.tool) add(id, n.x, n.y, DIG_SPOT_SPRITE, true);
    else {
      const [fx, foot] = footOf(n.x, n.y);
      out.push({ id, tile: [n.x, n.y], foot, x: fx - LYING / 2, y: foot - (CELL + LYING) / 2, w: LYING, h: LYING, opaque: () => true, lies: true });
    }
  }
  for (const a of appearSlots(b).values()) {
    const on = a.reaction.when.on_tag;
    if (on !== undefined && tagAt(b.map, a.parent.x, a.parent.y) !== on) continue;
    add(a.id, a.x, a.y, a.def.sprite);
  }
  return out;
}

/** What stands over the plate: the woods, the map's props that stand up (a beast walks, so a hazard is none) and the standing nodes themselves. A prop whose picture cannot be read is named in `unread`. */
export function setCovers(b: Bundle, repo = REPO_ROOT, unread: string[] = []): Cover[] {
  const out: Cover[] = [];
  const sheet = readPng(join(repo, WOODS_SHEET));
  const { trees, stones = [] } = JSON.parse(readFileSync(join(repo, WOODS), 'utf8')) as WoodsFile;
  for (const t of [...trees, ...stones]) {
    out.push({ who: `woods ${stones.includes(t) ? 'stones' : 'tree'} ${t.id}`, foot: t.y, x: Math.round(t.x - t.fx), y: Math.round(t.y - t.fy), w: t.w, h: t.h, opaque: (x, y) => sheet.data[((t.sy + y) * sheet.width + t.sx + x) * 4 + 3]! >= OPAQUE });
  }
  for (const p of b.map.props) {
    const name = p.sprite.split('/').pop()!;
    if (p.hazard || propDepth(name, p.solid, 1, 0) === 0) continue;
    const foot = footOf(p.x, p.y, p.w, p.h);
    const drawn = kitDrawn(b, repo, p.sprite, foot);
    const who = `prop ${p.id ?? name} (${p.x},${p.y})`;
    if (drawn) out.push({ who, foot: foot[1], ...drawn });
    else unread.push(`${who} (${p.sprite})`);
  }
  for (const n of standingNodes(b, repo)) if (!n.lies && b.instances[n.id]) out.push({ who: `node ${n.id}`, ...n });
  return out;
}

/** The kept shapes of the pieces that still stand. */
export function standingPieces(pieces: readonly Piece[], repo = REPO_ROOT): Piece[] {
  const gone = goneNumbers(repo);
  return pieces.filter(([who]) => !gone.has(Number(who.split('#')[1])));
}

/** What stands in the way of every node and find, the most hidden first. */
export function hiddenNodes(b: Bundle, pieces: readonly Piece[], repo = REPO_ROOT, unread: string[] = []): { id: string; tile: readonly [number, number]; pct: number; by?: string }[] {
  const covers = [...pieces.map(pieceCover), ...setCovers(b, repo, unread)];
  return standingNodes(b, repo, unread).map((n) => ({ id: n.id, tile: n.tile, ...hiddenShare(n, covers) })).sort((a, z) => z.pct - a.pct);
}

export function nodeCrownIssues(b: Bundle, repo = REPO_ROOT): Issue[] {
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(repo, file), 'utf8')) as T;
  // a repository with no painted valley (a test's) has nothing to stand behind
  if (!existsSync(join(repo, 'game', 'painted', `${SCENE}.json`))) return [];
  for (const file of [CROWNS, WOODS, WOODS_SHEET]) {
    if (!existsSync(join(repo, file))) return [{ file, where: 'file', level: 'error', message: 'is missing, and the check of hidden nodes reads it ("pnpm painted:crowns" writes the shapes)' }];
  }
  const kept = read<CrownsFile>(CROWNS);
  const now = new Map(read<{ files: ManifestFile[] }>(`game/painted/${SCENE}.json`).files.map((f) => [f.path, f.sha256]));
  const stale = Object.entries(kept.from).find(([path, sha]) => now.get(path) !== sha);
  if (stale) return [{ file: CROWNS, where: 'from', level: 'error', message: `the shapes were read from another ${stale[0]} than the manifest names: run "pnpm painted:crowns"` }];
  const unread: string[] = [];
  const shares = hiddenNodes(b, standingPieces(kept.pieces, repo), repo, unread);
  return [
    ...unread.map((who): Issue => ({ file: 'content/core/map.json', where: 'node.crown', level: 'error', message: `${who} has no picture in the kit, so what hides it, or what it hides, cannot be told` })),
    ...shares.filter((n) => n.pct >= HIDDEN_PCT).map((n): Issue => ({
      file: 'content/core/map.json', where: `node.crown:${n.id}`, level: 'error',
      message: `${n.id} (tile ${n.tile.join(',')}) is ${Math.round(n.pct)}% hidden in the valley, most of it behind ${n.by}: move it to a tile where more than half of it shows`,
    })),
  ];
}

/** The standing pieces of the plate with their pictures: `rgba` gives the four bytes of a piece's own pixel. */
export async function platePieces(read: ReturnType<typeof openPaintedScene>): Promise<{ index: PlateIndex; pieces: { who: string; o: PlateObject; rgba(x: number, y: number): Uint8Array }[] }> {
  const json = async <T>(path: string): Promise<T> => JSON.parse(Buffer.from(await read(path)).toString()) as T;
  const { objects } = await json<{ objects: PlateObject[] }>('scene.json');
  const index = await json<PlateIndex>(INDEX);
  const layers = index.units.map((u) => u.layers.find((l) => l.name === 'objects'));
  const sheets: (PNG | undefined)[] = [];
  for (const l of layers) sheets.push(l && await readLayer(read, l));
  const pieces = objects.flatMap((o, i) => {
    const at = index.pieces[i];
    if (!at) return [];
    const sheet = sheets[at[0]];
    if (!sheet) throw new Error(`${o.kind} #${o.i} names unit ${at[0]}, which has no objects picture`);
    return [{ who: `${o.kind} #${o.i}`, o, rgba: (x: number, y: number) => { const k = ((at[2] + y) * sheet.width + at[1] + x) * 4; return sheet.data.subarray(k, k + 4); } }];
  });
  return { index, pieces };
}

/** Writes the shapes of the plate the manifest names; its files come from beside the page, the cache or the store. */
export async function writeCrowns(repo = REPO_ROOT): Promise<number> {
  const { index, pieces: drawn } = await platePieces(openPaintedScene(SCENE));
  const layers = index.units.map((u) => u.layers.find((l) => l.name === 'objects'));
  const pieces = drawn.map(({ who, o, rgba }): Piece => [who, o.x0, o.y0, o.w, o.h, o.fy, shapeOf(o.w, o.h, (x, y) => rgba(x, y)[3]! >= OPAQUE)]);
  const sums = new Map((JSON.parse(readFileSync(join(repo, 'game', 'painted', `${SCENE}.json`), 'utf8')) as { files: ManifestFile[] }).files.map((f) => [f.path, f.sha256]));
  const from = Object.fromEntries(['scene.json', INDEX, ...layers.flatMap((l) => (l ? [l.file] : []))].map((path) => [path, sums.get(path)!]));
  const head = { format: 2, scene: SCENE, from };
  writeFileSync(join(repo, CROWNS), `${JSON.stringify(head, null, 1).slice(0, -2)},\n "pieces": [\n${pieces.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n ]\n}\n`);
  return pieces.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`${CROWNS}: ${await writeCrowns()} standing pieces`);
}
