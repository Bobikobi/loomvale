/**
 * Behind stone (the owner's pick, 2026-12-22, hub card window-stone-1222), and behind a house, a hut or a stall (decisions/2026-12-23-behind-a-house-from-the-waist.md), the see-through
 * window ends at the waist: head and chest are seen as behind anything else, then the thing comes back in one smooth step and is whole just above the sole, so the body stands behind it
 * and not on its stones or its goods.
 * Heights are shares of the drawn body, 0 at the sole and 1 at the top of the head, so they hold for every race and size. painted.ts bakes the result into the window's own picture
 * (seeTexture): nothing here is read per frame. Pure, no Phaser.
 */
import { type Pieces, pieceOf } from './painted-pieces';

export const WAIST_WINDOW = {
  /** the piece kinds (scene.json `kind`) it holds for: stone, and what people built to live in or sell from; a crown, a bush, a low fence or a wood's tree keeps the whole window */
  kinds: new Set(['arch', 'pillar', 'ruin', 'rock', 'house', 'hut', 'stall']) as ReadonlySet<string>,
  /** from here up the window is as behind anything else */
  waist: 0.58,
  /** from here down the thing is whole */
  whole: 0.08,
} as const;

/** The sorts of window: round the whole body, down to the waist, or round the whole body and the swing of an axe (see-chop.ts). */
export type WindowSort = 'body' | 'waist' | 'chop';

/** The window a piece of this kind opens; a thing with no kind (a wood's tree) opens the whole one, and so does a "rock" whose picture is no stone. */
export function windowSort(kind: string | undefined, notStone = false): WindowSort {
  return kind !== undefined && !notStone && WAIST_WINDOW.kinds.has(kind) ? 'waist' : 'body';
}

/** A land's file of the "rock" pieces that are no stone (`game/painted/<scene>.notstone.json`): picture id to the word for what it is. A bridge until the land's own kinds are right. */
export interface NotStone {
  format: 1;
  scene: string;
  pieces: Record<string, string>;
}

/** The scene numbers of the pieces the file names; none when it is missing or not this land's. */
export function notStoneOf(raw: unknown, pieces: Pieces | undefined, scene: string): ReadonlySet<number> {
  const f = raw as Partial<NotStone> | null | undefined;
  const out = new Set<number>();
  if (!f || f.format !== 1 || f.scene !== scene || !f.pieces || typeof f.pieces !== 'object') return out;
  for (const i of Object.keys(pieces?.pieces ?? {})) if (Object.hasOwn(f.pieces, pieceOf(pieces, Number(i))!)) out.add(Number(i));
  return out;
}

/** How much of the window is left at height `up` of the drawn body: 1 from the waist up, 0 where the thing is whole and under the sole, one smooth step between. */
export function windowLeft(sort: WindowSort, up: number): number {
  if (sort !== 'waist') return 1;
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
  return sort !== 'waist' ? half : Math.min(half, (0.5 - WAIST_WINDOW.whole) * body);
}
