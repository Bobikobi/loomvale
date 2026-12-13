/**
 * Which picture each object of a painted land is. An object's number `i` in scene.json is its place in a list sorted by foot, so it moves at every cut of the
 * land; its picture does not. The land's file (`game/painted/<scene>.pieces.json`, written by the land's exporter, one id for every number) names each object by a
 * 12-hex id of its picture, the key every later per-object fact hangs on. It draws nothing by itself: it answers "which piece is number i", and the painted lamps (painted-emitters.ts), the panes (painted-openings.ts) and the rests (painted-rests.ts) are found through it.
 * Pure, so a test can hold the file's shape with no scene.
 */

/** The land's file: scene number (as a string key) to the 12-hex id of that object's picture. */
export interface Pieces {
  format: 1;
  scene: string;
  pieces: Record<string, string>;
}

const ID = /^[0-9a-f]{12}$/;

/** The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's when `scene` is given, a list instead of a map, an id that is not 12 hex, a key that is not a number). */
export function parsePieces(raw: unknown, scene?: string): Pieces | undefined {
  const p = raw as Partial<Pieces> | null;
  if (!p || p.format !== 1 || typeof p.scene !== 'string' || (scene !== undefined && p.scene !== scene)) return undefined;
  if (!p.pieces || typeof p.pieces !== 'object' || Array.isArray(p.pieces)) return undefined;
  for (const [k, v] of Object.entries(p.pieces)) if (!/^\d+$/.test(k) || typeof v !== 'string' || !ID.test(v)) return undefined;
  return p as Pieces;
}

/** The id of scene object `i`, or undefined when the land has no file or does not name it. */
export function pieceOf(pieces: Pieces | undefined, i: number): string | undefined {
  return pieces?.pieces[String(i)];
}
