import { pieceOf, type Pieces } from './painted-pieces';

/**
 * The doors, gates, arches and windows a painted land's pieces draw, as data per piece (`game/painted/<scene>.openings.json`, written from the object library's index by the land
 * line's `objlib openings export-public`). Keyed by the piece's id (painted-pieces.ts), not by the scene number that moves at every cut; every number is in the piece's own pixels from
 * its top-left corner. Pure, so a test can hold the file's shape and the glass panes it gives with no scene.
 */

export type OpeningKind = 'door' | 'gate' | 'arch' | 'cave' | 'hatch' | 'stairhead' | 'window';

/** One opening of a piece. */
export interface Opening {
  kind: OpeningKind;
  /** [x0, y0, x1, y1] of the opening (a window: its glass), x1 and y1 past the last pixel */
  box: [number, number, number, number];
  /** the doorstep, the use point where a figure stands to open it, in px from the piece's foot; null for a window */
  step: [number, number] | null;
  /** the way the opening faces: s, n, e, w or up */
  face: 's' | 'n' | 'e' | 'w' | 'up';
  /** a door shut (a leaf shows) or open (a dark opening) */
  state: 'open' | 'closed';
  /**
   * A window only: its place in the land's list of reflective glass (0, 1, 2 ...). The sheen takes each pane's side and offset from its place in the list, and in scene-number
   * order two pairs of one frame peak together, so the order is data. A window with none is drawn lit by its picture and throws no sheen.
   */
  pane?: number;
}

/** The land's file: piece id to its openings. */
export interface Openings {
  format: 1;
  scene: string;
  openings: Record<string, Opening[]>;
}

const KINDS = new Set<string>(['door', 'gate', 'arch', 'cave', 'hatch', 'stairhead', 'window']);
const FACES = new Set<string>(['s', 'n', 'e', 'w', 'up']);
const ID = /^[0-9a-f]{12}$/;
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const ints = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every(int);

function opening(o: unknown): Opening | undefined {
  const e = o as Partial<Opening> | null;
  if (!e || !KINDS.has(e.kind as string) || !ints(e.box, 4) || !FACES.has(e.face as string) || (e.state !== 'open' && e.state !== 'closed')) return undefined;
  const [x0, y0, x1, y1] = e.box as number[];
  if (x0! < 0 || y0! < 0 || x1! <= x0! || y1! <= y0!) return undefined;
  if (e.step !== null && !ints(e.step, 2)) return undefined;
  if (e.pane !== undefined && !(int(e.pane) && e.pane >= 0 && e.kind === 'window')) return undefined;
  return e as Opening;
}

/**
 * The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's when `scene` is given, no table of pieces). A piece id that is not 12 hex
 * and an opening of a shape this reader does not know (a `pane` on anything but a window included) are left out one by one: a bad row costs its own pane or door, never the rest of the
 * land's. A place in the pane list taken twice keeps its first window (in the file's order) and drops the later ones, so two panes never tie on a place and the order stays the file's.
 */
export function parseOpenings(raw: unknown, scene?: string): Openings | undefined {
  const p = raw as Partial<Openings> | null;
  if (!p || p.format !== 1 || typeof p.scene !== 'string' || (scene !== undefined && p.scene !== scene)) return undefined;
  if (!p.openings || typeof p.openings !== 'object' || Array.isArray(p.openings)) return undefined;
  const out: Record<string, Opening[]> = {};
  const taken = new Set<number>();
  for (const [id, list] of Object.entries(p.openings)) {
    if (!ID.test(id) || !Array.isArray(list)) continue;
    const ok = (list as unknown[]).map(opening).filter((o): o is Opening => {
      if (o === undefined) return false;
      if (o.pane === undefined) return true;
      if (taken.has(o.pane)) return false;
      taken.add(o.pane);
      return true;
    });
    if (ok.length) out[id] = ok;
  }
  return { format: 1, scene: p.scene, openings: out };
}

/**
 * The land's reflective glass panes: [x, y, w, h] in scene px for every window that has a place in the pane list, from each placed piece's corner, in the order of that list (ties
 * in scene-number order). A land with no file, or no pieces file (which names the pieces), has none.
 */
export function shinePanes(openings: Openings | undefined, pieces: Pieces | undefined, objects: readonly { i: number; x0: number; y0: number }[]): [number, number, number, number][] {
  if (!openings || !pieces) return [];
  const found: { pane: number; i: number; rect: [number, number, number, number] }[] = [];
  for (const o of objects) {
    const id = pieceOf(pieces, o.i);
    for (const e of (id && openings.openings[id]) || []) {
      if (e.kind === 'window' && e.pane !== undefined) found.push({ pane: e.pane, i: o.i, rect: [o.x0 + e.box[0], o.y0 + e.box[1], e.box[2] - e.box[0], e.box[3] - e.box[1]] });
    }
  }
  return found.sort((a, b) => a.pane - b.pane || a.i - b.i).map((f) => f.rect);
}
