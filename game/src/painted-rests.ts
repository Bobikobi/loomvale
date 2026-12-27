/**
 * How a painted land's pieces meet the ground (the owner 07.12, light rules L15 and L16): most stand, a fallen log lies along the ground, a half-buried stone or root
 * is sunk into it. The kind is data per piece (`game/painted/<scene>.rests.json`, written from the object library's index, where the reading made by looking at the
 * pieces is kept), and the cast pass reads it (cast.ts Rest). It names a piece by its id (painted-pieces.ts), not by the scene number that moves at every cut.
 *
 * A sunk piece also gets its ground lip (L16): the ground seems to rise a little over its lower edge. Its own picture loses its bottom 1 to 3 art px, ragged along
 * the edge and always through the dark outline drawn there, so the land's own ground shows, lit and shaded as the ground around it is (no second copy of the ground
 * is drawn); the top row of the lip keeps a thin see-through shade, the seam where the earth meets the stone, on the ground's side, so no hard outline is left.
 * An outline drawn thicker than the lip is thinned where the lip stops: its rows left above the cut turn half see-through, so the ground shows through them and
 * they are the seam.
 * Pure, so a test can hold the lip's height and the seam with no scene.
 */
import type { Rest } from './cast';
import { pieceOf, type Pieces } from './painted-pieces';

/** The land's file: the pieces (by their id, painted-pieces.ts) that lie and those that are sunk; every other piece stands. */
export interface Rests {
  format: 1;
  scene: string;
  lying: string[];
  embedded: string[];
  /** the round pieces that sit on their ground (a clipped bush, a boulder): their shade starts along their own curved foot (cast.ts ROUND) */
  round?: string[];
  /**
   * The fire ring the land's picture paints: its pieces, and where the camp's fire stands on it (the bottom centre of the fire's picture, in the scene's art px). The empty
   * ring and the fire built later are one place; the painted ring steps aside once a fire stands (it has stones of its own).
   * `whole` is for a land whose picture holds the ring with no stone missing, known by its pieces' sizes (in the order of `pieces`): there the painted ring stays for good, and
   * `fire` is where the logs and the flame stand in its hole (the foot of the logs, the scene's art px). A land with another cut of the ring leaves it unused.
   */
  hearth?: { pieces: string[]; foot: [number, number]; whole?: { sizes: [number, number][]; fire: [number, number] } };
  /** The map's props the land's picture paints itself, by id, each with the painted foot it stands on (the scene's art px): no kit sprite is drawn for one. */
  stands?: Record<string, [number, number]>;
  /**
   * The map's props, by id, that stop a body at their drawn foot on this land while their tile stays open on the tile map (a post in a way one tile wide): the 3D game's keys,
   * a hunting wolf and a hop's landing read the tile. A prop the map calls solid has its foot without a name here.
   */
  feet?: string[];
}

const ID = /^[0-9a-f]{12}$/;
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((e): e is string => typeof e === 'string' && ID.test(e)) : []);

/**
 * The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's). An entry of the three id lists that is not a piece id is left
 * out one by one: a bad entry costs its own piece, never the rest of the land's. The ring's foot and the painted props are taken as written.
 */
export function parseRests(raw: unknown, scene: string): Rests | undefined {
  const r = raw as Partial<Rests> | null;
  if (!r || r.format !== 1 || r.scene !== scene) return undefined;
  const out: Rests = { format: 1, scene, lying: ids(r.lying), embedded: ids(r.embedded) };
  if (r.round) out.round = ids(r.round);
  if (r.hearth) out.hearth = { ...r.hearth, pieces: ids(r.hearth.pieces) };
  if (r.stands) out.stands = r.stands;
  if (Array.isArray(r.feet)) out.feet = r.feet.filter((id): id is string => typeof id === 'string');
  return out;
}

/** Whether the land's picture already holds a map prop, so the game draws nothing of its own for it. */
export function paintsProp(rests: Rests | undefined, id: string | undefined): boolean {
  return id !== undefined && rests?.stands !== undefined && Object.hasOwn(rests.stands, id);
}

/** How much a piece of the picture shows: a painted fire ring gives way to the fire built on it. */
export function hearthAlpha(rests: Rests | undefined, pieces: Pieces | undefined, i: number, built: boolean): 0 | 1 {
  const id = pieceOf(pieces, i);
  return built && id !== undefined && rests?.hearth?.pieces.includes(id) ? 0 : 1;
}

/** The ids the file names that no object of this land carries (all of them with no pieces file): such a piece stands, and a piece of the fire ring stays drawn. */
export function lostRests(rests: Rests | undefined, pieces: Pieces | undefined): string[] {
  if (!rests) return [];
  const here = new Set(Object.values(pieces?.pieces ?? {}));
  // one entry a piece: a ring piece is named in the sunk list too
  return [...new Set([...rests.lying, ...rests.embedded, ...(rests.round ?? []), ...(rests.hearth?.pieces ?? [])])].filter((id) => !here.has(id));
}

/** Where the built fire stands on the painted ring, in the scene's art px: only when every piece of the ring is found, so it can step aside; else the fire keeps its tile. */
export function hearthSpot(rests: Rests | undefined, pieces: Pieces | undefined): [number, number] | undefined {
  const ring = rests?.hearth;
  const here = new Set(Object.values(pieces?.pieces ?? {}));
  return ring && ring.pieces.length > 0 && ring.pieces.every((id) => here.has(id)) ? ring.foot : undefined;
}

/** Where the logs and the flame stand inside the painted ring, in the scene's art px, and the foot row of the ring's furthest piece (the logs lie under all of them, so the front stones cover the logs' foot): only on a land that holds the ring whole (every piece found, each at the size the file names). */
export function ringFireSpot(rests: Rests | undefined, pieces: Pieces | undefined, objects: readonly { i: number; w: number; h: number; fy: number }[]): { at: [number, number]; behind: number } | undefined {
  const ring = rests?.hearth;
  if (!ring?.whole || !hearthSpot(rests, pieces)) return undefined;
  const { sizes, fire } = ring.whole;
  const found = ring.pieces.map((id, k) => objects.find((o) => pieceOf(pieces, o.i) === id && o.w === sizes[k]?.[0] && o.h === sizes[k]?.[1])?.fy);
  return found.every((fy) => fy !== undefined) ? { at: fire, behind: Math.min(...found) } : undefined;
}

/**
 * The lip: its least and greatest height in art px, how many columns its height takes to change, the least rows a column must show to take a lip, how dark a pixel
 * is (a share of the piece's median lightness) to count as the outline the lip must cover, the seam's shade (its alpha, black) on the lip's top row, and how
 * many rows of a thicker outline are thinned above the cut and to what alpha.
 */
export const LIP = { min: 1, max: 3, every: 4, keep: 3, dark: 0.6, seam: 0.3, thinRows: 2, thin: 0.5 } as const;

/** The kind of scene object `i`, from the land's file through its pieces file; standing when the land has neither or the file does not name it. */
export function restOf(rests: Rests | undefined, pieces: Pieces | undefined, i: number): Rest {
  const id = pieceOf(pieces, i);
  if (!rests || id === undefined) return 'standing';
  if (rests.embedded.includes(id)) return 'embedded';
  if (rests.lying.includes(id)) return 'lying';
  if (rests.round?.includes(id)) return 'round';
  return 'standing';
}

/** The scene numbers of the land's sunk pieces, in the order the file names their ids: what the ground lip is cut on. */
export function sunkPieces(rests: Rests | undefined, pieces: Pieces | undefined): number[] {
  if (!rests || !pieces) return [];
  const numbers = new Map<string, number[]>();
  for (const [i, id] of Object.entries(pieces.pieces)) numbers.set(id, [...(numbers.get(id) ?? []), Number(i)]);
  return rests.embedded.flatMap((id) => numbers.get(id) ?? []);
}

/** A small seeded hash in 0..1, so a piece's lip is the same at every load. */
function hash01(seed: number, n: number): number {
  let h = (seed * 374761393 + n * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * The lip's height per column of a piece `w` wide: from LIP.min to LIP.max, eased between control points every LIP.every columns, so the ground's line rises and
 * falls along the edge without stepping each pixel. `run[c]` is how many rows the column shows; a column too thin for a lip (under LIP.keep rows) takes none,
 * and none takes more than a third of its rows.
 */
export function lipHeights(run: ArrayLike<number>, seed: number): Int8Array {
  const w = run.length;
  const out = new Int8Array(w);
  const span = LIP.max - LIP.min;
  for (let c = 0; c < w; c++) {
    const k = Math.floor(c / LIP.every);
    const t = (c % LIP.every) / LIP.every;
    const a = hash01(seed, k);
    const b = hash01(seed, k + 1);
    // a smooth step between the two points, so the line bends rather than kinks
    const s = t * t * (3 - 2 * t);
    const v = LIP.min + span * (a + (b - a) * s);
    const r = run[c] ?? 0;
    out[c] = r < LIP.keep ? 0 : Math.max(0, Math.min(Math.round(v), Math.floor(r / 3)));
  }
  return out;
}

/** A pixel's lightness for the outline test (0..255, the usual luma weights). */
function luma(rgba: ArrayLike<number>, at: number): number {
  return 0.299 * rgba[at]! + 0.587 * rgba[at + 1]! + 0.114 * rgba[at + 2]!;
}

/**
 * Cuts the lip into a piece's pixels in place (RGBA, `w` x `h`): in each column the bottom `lip` solid rows turn to the ground, at least the dark outline drawn at
 * the column's bottom (up to LIP.max), and the top row of the lip keeps the seam, a black at LIP.seam alpha the ground shows through. Returns the heights it cut,
 * per column. `normal` (the piece's normal map, the same size) is cut with it, the seam's pixel facing up.
 */
export function cutLip(rgba: Uint8ClampedArray, w: number, h: number, seed: number, normal?: Uint8ClampedArray): Int8Array {
  const bottom = new Int32Array(w).fill(-1);
  const top = new Int32Array(w).fill(-1);
  const light: number[] = [];
  for (let c = 0; c < w; c++) {
    for (let y = 0; y < h; y++) {
      const at = (y * w + c) * 4;
      if ((rgba[at + 3] ?? 0) < 128) continue;
      if (top[c]! < 0) top[c] = y;
      bottom[c] = y;
      light.push(luma(rgba, at));
    }
  }
  light.sort((a, b) => a - b);
  const dark = (light[light.length >> 1] ?? 0) * LIP.dark;
  const run = new Int32Array(w);
  for (let c = 0; c < w; c++) run[c] = bottom[c]! < 0 ? 0 : bottom[c]! - top[c]! + 1;
  const lip = lipHeights(run, seed);
  for (let c = 0; c < w; c++) {
    if (lip[c]! <= 0) continue;
    const b = bottom[c]!;
    // the outline at the column's bottom: the dark solid pixels from the bottom up
    let o = 0;
    while (o < LIP.max + LIP.thinRows && b - o >= 0 && (rgba[((b - o) * w + c) * 4 + 3] ?? 0) >= 128 && luma(rgba, ((b - o) * w + c) * 4) < dark) o++;
    const n = Math.min(Math.max(lip[c]!, o), LIP.max, Math.floor(run[c]! / 3));
    lip[c] = n;
    // dark rows right above the cut (a thick outline going on, or a shaded underside the cut bared under a lighter rim) turn half see-through and are the seam,
    // so the lip's own top row takes no black
    let thick = false;
    for (let y = b - n; y > b - n - LIP.thinRows && y >= 0; y--) {
      const at = (y * w + c) * 4;
      if ((rgba[at + 3] ?? 0) < 128 || luma(rgba, at) >= dark) break;
      thick = true;
      rgba[at + 3] = Math.round(rgba[at + 3]! * LIP.thin);
      if (normal) normal[at + 3] = Math.round(normal[at + 3]! * LIP.thin);
    }
    for (let y = b; y > b - n && y >= 0; y--) {
      const at = (y * w + c) * 4;
      const seam = !thick && y === b - n + 1;
      rgba[at] = 0;
      rgba[at + 1] = 0;
      rgba[at + 2] = 0;
      rgba[at + 3] = seam ? Math.round(255 * LIP.seam) : 0;
      if (normal) {
        normal[at] = 128;
        normal[at + 1] = 128;
        normal[at + 2] = 255;
        normal[at + 3] = rgba[at + 3]!;
      }
    }
  }
  return lip;
}
