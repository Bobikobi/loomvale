/**
 * What the ground is where a drop lands, on a painted land (the owner, 21.12: the hits "do not match the ground").
 *
 * Two readings, both of the land's own pictures and data, never of the map's tile tags (a land's cells are marked meadow almost everywhere):
 *  - water, from the still water's mask (`still-field`, one texel to 4 art px), read once at load;
 *  - the rest, from a per-cell list beside the scene (`game/painted/<scene>.ground.json`: s stone, e earth, g grass, w water), a first pass read off the picture,
 *    written so a ground-material mask can take its place later: `kindAt` asks one question and does not care what answers it.
 * Pure: no Phaser, no canvas.
 */
import type { Landing } from './rain';

/** The ground of a land, a letter a cell. */
export interface GroundKinds {
  format: 1;
  scene: string;
  /** art px a cell spans */
  cell: number;
  rows: string[];
  /** boxes of one letter that cut across the cells (a bridge's deck): letter, x0, y0, x1, y1 in art px, the far edge not in it; they answer before the cells */
  patches?: Patch[];
  /** the flights of steps the picture draws */
  steps?: Steps[];
}

export type Patch = [letter: string, x0: number, y0: number, x1: number, y1: number];

/** A flight of steps seen from the front: from `x0` to `x1`, the rows [from, to) each front covers, from the top one down, in art px. What lies between two fronts is a step's top. */
export interface Steps {
  x: [number, number];
  fronts: [number, number][];
}

/** how far from a front's edges a landing stays, art px: the smallest splash reaches this far up and down (painted-rain-marks.ts SPRAY_REACH on the ground's ellipse), and a step takes no larger one (`onSteps`) */
export const FRONT_CLEAR = 2;
/** how deep the ground under the lowest front is that takes its drops, art px: a step's own top */
const FOOT = 7;

/**
 * The row a drop comes to rest on when it would end at a scene px: its own, or, on or right beside the front of a step, a row of the top below it, as deep in that top as it was in the front. Rain falls
 * from above, so nothing lands on a front.
 */
export function restOn(steps: readonly Steps[] | undefined, sx: number, sy: number): number {
  if (!steps) return sy;
  for (const s of steps) {
    if (sx < s.x[0] || sx >= s.x[1]) continue;
    for (let i = 0; i < s.fronts.length; i++) {
      const from = s.fronts[i]![0] - FRONT_CLEAR;
      const to = s.fronts[i]![1] + FRONT_CLEAR;
      if (sy < from) break;
      if (sy >= to) continue;
      const next = s.fronts[i + 1];
      const end = next ? Math.max(to, next[0] - FRONT_CLEAR) : to + FOOT;
      return to + ((sy - from) / (to - from)) * (end - to);
    }
  }
  return sy;
}

/** Whether a scene px lies on a flight of steps, its lowest front's foot included. */
export function onSteps(steps: readonly Steps[] | undefined, sx: number, sy: number): boolean {
  if (steps) for (const s of steps) if (sx >= s.x[0] && sx < s.x[1] && sy >= s.fronts[0]![0] - FOOT - FRONT_CLEAR && sy < s.fronts.at(-1)![1] + FRONT_CLEAR + FOOT) return true;
  return false;
}

/** The still water's mask: alpha per texel, `scale` art px to a texel. */
export interface WaterMask {
  w: number;
  h: number;
  scale: number;
  alpha: Uint8Array;
}

/** What each letter leaves where a drop lands. */
export const LANDING_OF: Readonly<Record<string, Landing>> = { s: 'ring', e: 'dimple', g: 'drop', w: 'ripple' };

/** The file from its parsed json, or undefined when it is not this land's file. */
export function parseGround(raw: unknown, scene: string): GroundKinds | undefined {
  const r = raw as Partial<GroundKinds> | null;
  if (!r || r.format !== 1 || r.scene !== scene || !Number.isFinite(r.cell) || (r.cell ?? 0) <= 0 || !Array.isArray(r.rows) || r.rows.length === 0) return undefined;
  if (!r.rows.every((row) => typeof row === 'string')) return undefined;
  const nums = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  if (r.patches !== undefined && !(Array.isArray(r.patches) && r.patches.every((p) => Array.isArray(p) && p[0] in LANDING_OF && nums(p.slice(1), 4)))) return undefined;
  if (r.steps !== undefined && !(Array.isArray(r.steps) && r.steps.every((s) => nums(s?.x, 2) && Array.isArray(s.fronts) && s.fronts.length > 0 && s.fronts.every((f) => nums(f, 2))))) return undefined;
  return { format: 1, scene, cell: r.cell!, rows: r.rows, ...(r.patches && { patches: r.patches }), ...(r.steps && { steps: r.steps }) };
}

/** Whether the mask holds water at a scene px (false off the mask). */
export function waterAt(mask: WaterMask, sx: number, sy: number): boolean {
  const x = Math.floor(sx / mask.scale);
  const y = Math.floor(sy / mask.scale);
  if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) return false;
  return (mask.alpha[y * mask.w + x] ?? 0) > 127;
}

/**
 * What a drop leaves at a scene px, or undefined where the land says nothing (off its cells, or no data): then the caller's own fallback answers.
 * Water comes first, from the mask when there is one; a cell the list calls water answers only where no mask is read.
 */
export function kindAt(ground: GroundKinds | undefined, water: WaterMask | undefined, sx: number, sy: number): Landing | undefined {
  if (water && waterAt(water, sx, sy)) return 'ripple';
  if (!ground) return undefined;
  if (ground.patches) for (const [letter, x0, y0, x1, y1] of ground.patches) if (sx >= x0 && sx < x1 && sy >= y0 && sy < y1) return LANDING_OF[letter];
  const c = Math.floor(sx / ground.cell);
  const r = Math.floor(sy / ground.cell);
  const ch = ground.rows[r]?.[c];
  if (ch === undefined) return undefined;
  if (ch === 'w') return water ? 'drop' : 'ripple';
  return LANDING_OF[ch] ?? 'drop';
}
