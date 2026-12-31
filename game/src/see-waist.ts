/**
 * Behind stone (the owner's pick, 2026-12-22, hub card window-stone-1222), and behind a house, a hut or a stall (decisions/2026-12-23-behind-a-house-from-the-waist.md), the see-through
 * window ends at the waist: head and chest are seen as behind anything else, then the thing comes back in one smooth step and is whole just above the sole, so the body stands behind it
 * and not on its stones or its goods.
 * Behind leaves (a crown, a bush, a snag, a wood's tree) it ends at the waist too, and it also keeps a third of the leaves over the head and chest and opens and closes twice as
 * slowly: with the whole body shown at once over a crown, the figure read as standing on the tree (the owner's recording of 24.12).
 * Heights are shares of the drawn body, 0 at the sole and 1 at the top of the head, so they hold for every race and size. painted.ts bakes the result into the window's own picture
 * (seeTexture): nothing here is read per frame. Pure, no Phaser.
 */
import { type Pieces, pieceOf } from './painted-pieces';

export const WAIST_WINDOW = {
  /** the piece kinds (scene.json `kind`) it holds for: stone, and what people built to live in or sell from; leaves have a sort of their own (LEAVES_WINDOW), a low fence or a sign keeps the whole window */
  kinds: new Set(['arch', 'pillar', 'ruin', 'rock', 'house', 'hut', 'stall']) as ReadonlySet<string>,
  /** from here up the window is as behind anything else */
  waist: 0.58,
  /** from here down the thing is whole */
  whole: 0.08,
} as const;

/** The window behind leaves: down to the waist as behind stone, taking `fade` of the leaves where it is deepest (the rest stay over the head and chest), `ms` to open and as long to close. */
export const LEAVES_WINDOW = {
  kinds: new Set(['oak', 'pine', 'bush', 'snag']) as ReadonlySet<string>,
  fade: 0.67,
  ms: 300,
} as const;

/** The sorts of window: round the whole body, down to the waist, or behind leaves. */
export type WindowSort = 'body' | 'waist' | 'leaves';

/**
 * The window a piece of this kind opens. A thing with no kind is a wood's tree: leaves. A "rock" whose picture is no stone (`notStone`, the land's word for it) is leaves when
 * the word is a bush, and opens the whole window otherwise (a lamp post, a log, a stump).
 */
export function windowSort(kind: string | undefined, notStone?: string): WindowSort {
  if (notStone !== undefined) return LEAVES_WINDOW.kinds.has(notStone) ? 'leaves' : 'body';
  if (kind === undefined || LEAVES_WINDOW.kinds.has(kind)) return 'leaves';
  return WAIST_WINDOW.kinds.has(kind) ? 'waist' : 'body';
}

/** The share of a thing the window takes where it is deepest: `usual` for every sort but leaves. */
export function windowFade(sort: WindowSort, usual: number): number {
  return sort === 'leaves' ? LEAVES_WINDOW.fade : usual;
}

/** How long the window takes to open, and to close, ms: `usual` for every sort but leaves. */
export function windowMs(sort: WindowSort, usual: number): number {
  return sort === 'leaves' ? LEAVES_WINDOW.ms : usual;
}

/** A land's file of the "rock" pieces that are no stone (`game/painted/<scene>.notstone.json`): picture id to the word for what it is. A bridge until the land's own kinds are right. */
export interface NotStone {
  format: 1;
  scene: string;
  pieces: Record<string, string>;
}

/** The pieces the file names, by scene number, each with its word; none when the file is missing or not this land's. */
export function notStoneOf(raw: unknown, pieces: Pieces | undefined, scene: string): ReadonlyMap<number, string> {
  const f = raw as Partial<NotStone> | null | undefined;
  const out = new Map<number, string>();
  if (!f || f.format !== 1 || f.scene !== scene || !f.pieces || typeof f.pieces !== 'object') return out;
  for (const i of Object.keys(pieces?.pieces ?? {})) {
    const id = pieceOf(pieces, Number(i))!;
    if (Object.hasOwn(f.pieces, id)) out.set(Number(i), f.pieces[id]!);
  }
  return out;
}

/** How much of the window is left at height `up` of the drawn body: 1 from the waist up, 0 where the thing is whole and under the sole, one smooth step between. */
export function windowLeft(sort: WindowSort, up: number): number {
  if (sort === 'body') return 1;
  const u = Math.min(1, Math.max(0, (up - WAIST_WINDOW.whole) / (WAIST_WINDOW.waist - WAIST_WINDOW.whole)));
  return u * u * (3 - 2 * u);
}

/** The height (share of the body) of row `y` of the window's picture, `rows` tall, its middle on the middle of a body `body` art px tall. */
export function rowHeight(y: number, rows: number, body: number): number {
  return 0.5 - (y + 0.5 - rows / 2) / body;
}

/**
 * How far under the body's middle the window still thins anything, art px: to where the thing is whole, or to the picture's own end (`half`). A thing wholly lower needs no mask.
 */
export function windowReach(sort: WindowSort, body: number, half: number): number {
  return sort === 'body' ? half : Math.min(half, (0.5 - WAIST_WINDOW.whole) * body);
}
