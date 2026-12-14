import { pieceOf, type Pieces } from './painted-pieces';

/**
 * The lights a painted land's pieces draw, as data per piece (`game/painted/<scene>.emitters.json`, written from the object library's index by the land line's
 * `objlib emitters export-public`). It is keyed by the piece's id (painted-pieces.ts), not by the scene number that moves at every cut. Every number is in the piece's
 * own pixels, from its top-left corner. Pure, so a test can hold the file's shape and the lamp list it gives with no scene.
 */

/** One light a piece draws. */
export interface Emitter {
  /** which light table row it feeds */
  row: 'lamp' | 'torch' | 'brazier' | 'fire';
  /** [x, y, w, h] of the lit glass or flame */
  box: [number, number, number, number];
  /** [x, y] the light's own point on the lit glass, as the land's lamp list typed it (not always the centre of `box`) */
  at: [number, number];
  /** the pool's row: the post's foot as the land's lamp list always typed it (not the piece's lowest row, `foot_piece`: the two differ by 0 to 5 px on the valley's lamps) */
  foot: number;
  /** the piece's own lowest row: read only, no reader yet */
  foot_piece: number;
  drawn: 'lit' | 'dark';
}

/** The land's file: piece id to its emitters. */
export interface Emitters {
  format: 1;
  scene: string;
  emitters: Record<string, Emitter[]>;
  /**
   * The piece ids in the order the land lists its lights, when the file gives one (the index keeps each light's place on its emitter): the sheen takes each light's side and
   * offset from its place in the list, and in scene-number order two pairs of one frame peak together. Not the key order of `emitters`, which is sorted by id.
   */
  order?: string[];
}

const ROWS = new Set(['lamp', 'torch', 'brazier', 'fire']);
const ID = /^[0-9a-f]{12}$/;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const pair = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every(whole);

/** The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's when `scene` is given, an id that is not 12 hex, a light of a shape this reader does not know). */
export function parseEmitters(raw: unknown, scene?: string): Emitters | undefined {
  const p = raw as Partial<Emitters> | null;
  if (!p || p.format !== 1 || typeof p.scene !== 'string' || (scene !== undefined && p.scene !== scene)) return undefined;
  if (!p.emitters || typeof p.emitters !== 'object' || Array.isArray(p.emitters)) return undefined;
  for (const [id, list] of Object.entries(p.emitters)) {
    if (!ID.test(id) || !Array.isArray(list)) return undefined;
    for (const e of list as Partial<Emitter>[]) {
      if (!e || !ROWS.has(e.row as string) || !pair(e.box, 4) || !pair(e.at, 2) || !whole(e.foot) || !whole(e.foot_piece) || (e.drawn !== 'lit' && e.drawn !== 'dark')) return undefined;
    }
  }
  // `order` is a hint the engine sorts by: a stale or malformed one is trimmed to the file's own pieces (no repeat), never a reason to refuse the lights (the shipped file's order is held whole by a test)
  const known = Array.isArray(p.order) ? p.order.filter((id, at, all) => typeof id === 'string' && Array.isArray(p.emitters![id]) && all.indexOf(id) === at) : undefined;
  return (known ? { ...p, order: known } : { ...p, order: undefined }) as Emitters;
}

/**
 * The land's lamp list: [x, y of the lit glass, the pool's row] in scene px for every lit lamp, from each placed piece's corner: the pieces the file's `order` names first,
 * in its order, then the rest in scene-number order. A land with no file (or no pieces file, which names the pieces) has none. The same triples the land's shine file's `lamps` held
 * until the index took them over.
 */
export function lampHeads(emitters: Emitters | undefined, pieces: Pieces | undefined, objects: readonly { i: number; x0: number; y0: number }[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  if (!emitters || !pieces) return out;
  const order = emitters.order ?? [];
  const rank = (i: number): number => {
    const at = order.indexOf(pieceOf(pieces, i) ?? '');
    return at < 0 ? order.length : at;
  };
  for (const o of [...objects].sort((a, b) => rank(a.i) - rank(b.i) || a.i - b.i)) {
    const id = pieceOf(pieces, o.i);
    for (const e of (id && emitters.emitters[id]) || []) if (e.row === 'lamp' && e.drawn === 'lit') out.push([o.x0 + e.at[0], o.y0 + e.at[1], o.y0 + e.foot]);
  }
  return out;
}

/** Scene piece `i` draws a light of its own (the file gives its picture an emitter): a lamp's post, which its own light lights bounded (pool-casters.ts readyLights). */
export function drawsLight(emitters: Emitters | undefined, pieces: Pieces | undefined, i: number): boolean {
  const id = pieceOf(pieces, i);
  return id !== undefined && (emitters?.emitters[id]?.length ?? 0) > 0;
}
