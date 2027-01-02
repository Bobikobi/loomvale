/**
 * "No twin in sight" (docs/STANDARDS.md): one recognisable thing never stands twice within a screen's diagonal at the game's zoom. An error.
 *
 * A TWIN is the same drawing with the same facing, twice within `TWIN_DIAGONAL` tiles, over what the map and its nodes place on the painted valley. A node
 * with more than one drawing (`sprite_more`) counts by the one each place wears (nodedrawing.ts `drawingAt`), and is named, measured and turned by its first.
 * Today's pairs wait in `WAITING_FILE`, by drawing and both places, each with the reason it waits: `move: x,y -> x,y` (one of the two can go to that
 * free tile) or `second drawing: <why>`. `pnpm check` fails on a pair that is not listed, and on a listed pair that is gone; the list is a registered
 * ratchet (decisions/ratchets.ts), so no key is ever added to it. A thing moved to a tile where it is still a twin is therefore refused too.
 * A key names the node's first drawing, so a second drawing only takes pairs off the list: the pairs it leaves keep the names they had.
 * The keys (and the tiles of a `move:`) are counted from where the map's first ground begins (kernel `gridOrigin`), so a map shifted whole (`moved`) keeps its list as
 * it is: on the valley of frame 3 a key's 19,6 is tile 19,11, and the message names the tile. A map redrawn (`remap`) needs the list written again and the ratchet's
 * base with it, in one change the owner agrees to.
 *
 * The measure of a LANDMARK (what counts): everything placed, except
 *   - what is under `SMALL_M` (0.5 m, a person's knee) in life by its row in kit/object-sizes.ts: herbs, small flowers, mushrooms, twigs, pebbles.
 *     A stump and a fallen log are 0.5 m and count. A drawing with no row counts, so a new cart is held from its first day;
 *   - the plants made of blades (`BLADES`: tall grass and reeds), whatever their height: they grow as a stand, and one is not told from the next;
 *   - what is no drawn object: a predator (a creature), a mark with no ink (kit/scale.ts INKLESS), a prop the land's own picture paints (rests.json).
 *
 * Not covered, said so the silence is not read as clean: the trees painted in the plate or set again from it (valley-v1.woods.json), one base drawing
 * beside its `_b` or `_c`, a mirrored copy (it is another picture by this count), and the looks a node passes through (all oaks felled are all stumps:
 * the same places, so the same pairs).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gridOrigin, type Bundle } from '@game/kernel';
import { drawingAt, familyOf } from '../../game/src/nodedrawing';
import { mirroredAt, TUFTS } from '../../game/src/plantlook';
import { SMALL_M, sizeOf } from './kit/object-sizes';
import { INKLESS } from './kit/scale';
import type { Issue } from './load';
import { OAK_CUT, oakDrawingAt } from '../../game/src/painted-cuts-core';
import { paintedOaks } from './painted-oaks';

/** The screen in tiles at the game's zoom: 1920 x 1080 at 64 art px a tile and three screen px an art px. */
export const FRAME_TILES = { w: 1920 / (64 * 3), h: 1080 / (64 * 3) } as const;
/** The frame's diagonal, in tiles (11.47, as counted in #1152). */
export const TWIN_DIAGONAL = 11.5;

export const WAITING_FILE = 'tools/src/twins-waiting.json';
const RESTS_FILE = 'game/painted/valley-v1.rests.json';

/** Plants made of blades: they grow as a stand, so none of them is a landmark at any height. */
export const BLADES: readonly string[] = [...TUFTS, 'reeds'];

/** A thing on the map: its sprite ref (`core/base-kit:props/tree_oak`; for a further drawing, its node's first one) and its tile, counted from `gridOrigin`. */
export interface Placed {
  ref: string;
  /** the picture it wears there; `ref` when absent */
  drawing?: string;
  flip?: boolean;
  source?: true;
  x: number;
  y: number;
  /** the content file that places it; the map's own when absent */
  file?: string;
}

export interface Twin {
  /** the pair's name in the list: `<ref> x,y | x,y`, the western place first */
  key: string;
  ref: string;
  a: [number, number];
  b: [number, number];
  tiles: number;
  /** the file to change: an extension's before the core's, so a creator reads the line under their own folder */
  file?: string;
  /** whether the feet of both fit one 1920 x 1080 frame */
  oneFrame: boolean;
}

const pathOf = (ref: string): string => ref.slice(ref.indexOf(':') + 1);
const nameOf = (ref: string): string => ref.slice(ref.lastIndexOf('/') + 1);

/** Whether a player tells this thing from its neighbours and would know a second one (the measure in the header). */
export function isLandmark(ref: string): boolean {
  const path = pathOf(ref);
  if (INKLESS.includes(path) || BLADES.includes(nameOf(ref))) return false;
  const size = sizeOf(path);
  return size === undefined || size.m >= SMALL_M;
}

/** The landmarks the map and its nodes place; `painted` holds the ids of the props the land's own picture paints, which the game does not draw. */
export function placedLandmarks(b: Bundle, painted: ReadonlySet<string> = new Set(), origin: Readonly<Record<string, string>> = {}, oaks?: ReturnType<typeof paintedOaks>): Placed[] {
  const out: Placed[] = [];
  const [ox, oy] = gridOrigin(b.map);
  const oak = `core/base-kit:${OAK_CUT}`;
  for (const p of oaks?.data.pieces ?? []) {
    if (p.kind !== OAK_CUT) continue;
    for (const s of oaks!.sources(p)) out.push({ ref: oak, drawing: p.id, x: s.x - ox, y: s.y - oy, flip: false, source: true });
  }
  const add = (ref: string | undefined, x: number, y: number, file?: string): void => {
    if (ref === undefined) return;
    const first = familyOf(b, ref);
    const cut = oaks && first === oak ? oakDrawingAt(oaks.drawings, x, y) : undefined;
    if (oaks && cut) {
      out.push({ ref: oak, drawing: oaks.data.pieces[cut.cut]!.id, x: x - ox, y: y - oy, flip: cut.flip, file });
      return;
    }
    if (isLandmark(first)) out.push({ ref: first, drawing: ref, x: x - ox, y: y - oy, file });
  };
  for (const p of b.map.props) {
    if (p.hazard?.kind === 'predator' || (p.id !== undefined && painted.has(p.id))) continue;
    if (oaks && p.sprite && familyOf(b, p.sprite) === oak) add(p.sprite, Math.floor(p.x + p.w / 2), p.y + p.h - 1);
    else add(p.sprite, p.x, p.y);
  }
  for (const [id, i] of Object.entries(b.instances)) {
    // the painting draws its own trees, each its own picture: the kit's oak is not seen there
    if (i.kind === 'resource' && b.resources[i.source]?.painted) continue;
    add(drawingAt(b, id), i.x, i.y, origin[i.source]);
  }
  return out;
}

/** Every pair of twins, in the order of their names. */
export function twinsOf(things: readonly Placed[]): Twin[] {
  const sorted = [...things].sort((p, q) => (p.ref < q.ref ? -1 : p.ref > q.ref ? 1 : p.x - q.x || p.y - q.y));
  const out: Twin[] = [];
  for (const [i, p] of sorted.entries()) {
    for (const q of sorted.slice(i + 1)) {
      if (p.ref !== q.ref) break;
      if (p.source && q.source) continue;
      if ((p.drawing ?? p.ref) !== (q.drawing ?? q.ref)) continue;
      const name = nameOf(p.ref);
      const [dx, dy] = [Math.abs(p.x - q.x), Math.abs(p.y - q.y)];
      const tiles = Math.hypot(dx, dy);
      if (tiles > TWIN_DIAGONAL || (p.flip ?? mirroredAt(name, p.x, p.y)) !== (q.flip ?? mirroredAt(name, q.x, q.y))) continue;
      out.push({
        key: `${p.ref} ${p.x},${p.y} | ${q.x},${q.y}`,
        ref: p.ref,
        a: [p.x, p.y],
        b: [q.x, q.y],
        tiles,
        file: [p.file, q.file].find((f) => f?.includes('/extensions/')) ?? p.file ?? q.file,
        oneFrame: dx <= FRAME_TILES.w && dy <= FRAME_TILES.h,
      });
    }
  }
  return out;
}

const REASON = /^(?:move: \d+,\d+ -> \d+,\d+(?:; \d+,\d+ -> \d+,\d+)*|second drawing: \S.*)$/;

/** The rule: a pair not in the list fails, a listed pair that is gone fails, and every line says why it waits. `origin`: the map's `gridOrigin`, for the tiles the message names. */
export function checkTwins(things: readonly Placed[], waiting: Readonly<Record<string, string>>, file = 'content/core/map.json', [ox, oy]: readonly [number, number] = [0, 0]): Issue[] {
  const issues: Issue[] = [];
  const pairs = twinsOf(things);
  const now = new Set(pairs.map((t) => t.key));
  for (const t of pairs) {
    if (Object.hasOwn(waiting, t.key)) continue;
    issues.push({
      file: t.file ?? file,
      where: `map.twins:${t.key}`,
      level: 'error',
      message: `No twin in sight (STANDARDS): ${t.ref} stands at ${t.a[0] + ox},${t.a[1] + oy} and at ${t.b[0] + ox},${t.b[1] + oy}, ${t.tiles.toFixed(1)} tiles apart, ${t.oneFrame ? 'both in one 1920 x 1080 frame' : "within a screen's diagonal"}. Keep copies of one drawing more than ${TWIN_DIAGONAL} tiles apart, or place another drawing; ${WAITING_FILE} takes no new line`,
    });
  }
  for (const [key, reason] of Object.entries(waiting)) {
    if (!now.has(key)) issues.push({ file: WAITING_FILE, where: key, level: 'error', message: 'this pair no longer stands on the map: take its line off the list, which only shrinks' });
    else if (!REASON.test(reason)) issues.push({ file: WAITING_FILE, where: key, level: 'error', message: `"${reason}" does not say why the pair waits: write "move: x,y -> x,y" or "second drawing: <why>"` });
  }
  return issues;
}

/** The list as the repo holds it; empty when the file is not there, so every pair then fails by name. */
export function readWaiting(repo: string): Record<string, string> {
  const path = join(repo, WAITING_FILE);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  } catch (err) {
    throw new Error(`${WAITING_FILE} cannot be read (a merge conflict left in it?): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
}

/** The ids of the props the painted valley's own picture holds. */
export function paintedProps(repo: string): Set<string> {
  const path = join(repo, RESTS_FILE);
  if (!existsSync(path)) return new Set();
  return new Set(Object.keys((JSON.parse(readFileSync(path, 'utf8')) as { stands?: Record<string, unknown> }).stands ?? {}));
}

/** The check's own entry, over the repo's list and the painted land's file. */
export function twinIssues(b: Bundle, origin: Readonly<Record<string, string>>, repo: string): Issue[] {
  return checkTwins(placedLandmarks(b, paintedProps(repo), origin, paintedOaks(b, repo)), readWaiting(repo), origin[b.map.id], gridOrigin(b.map));
}

/** One info line for `pnpm check`: how many pairs still wait, and on what. */
export function twinLine(waiting: Readonly<Record<string, string>>): string {
  const reasons = Object.values(waiting);
  const moves = reasons.filter((r) => r.startsWith('move:')).length;
  return `twins: ${reasons.length} pairs wait on ${WAITING_FILE}: ${moves} for a move, ${reasons.length - moves} for a second drawing`;
}
