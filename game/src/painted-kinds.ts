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
  return { format: 1, scene, cell: r.cell!, rows: r.rows };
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
  const c = Math.floor(sx / ground.cell);
  const r = Math.floor(sy / ground.cell);
  const ch = ground.rows[r]?.[c];
  if (ch === undefined) return undefined;
  if (ch === 'w') return water ? 'drop' : 'ripple';
  return LANDING_OF[ch] ?? 'drop';
}
