/** The pictures of a room's light side by side in one file. Each one's edge is laid once more around it and a clear texel after that, so drawn smooth it neither fades at the edge of the room nor takes from its neighbour. */
import { createHash } from 'node:crypto';
import type { Made } from './bake';

const WIDE = 1024;
const GAP = 3;

export interface Lit { w: number; h: number; frames: Record<string, readonly [number, number, number, number, number, number]>; data: Uint8Array }

export function packed(made: readonly Made[]): Lit {
  const order = [...made].sort((a, b) => b.h - a.h || b.w - a.w);
  const spots = new Map<Made, [number, number]>();
  let [x, y, row] = [GAP, GAP, 0];
  for (const m of order) {
    if (x + m.w + GAP > WIDE) [x, y, row] = [GAP, y + row + GAP, 0];
    spots.set(m, [x, y]);
    x += m.w + GAP;
    row = Math.max(row, m.h);
  }
  const h = y + row + GAP;
  const data = new Uint8Array(WIDE * h * 4);
  const frames: Lit['frames'] = {};
  for (const m of made) {
    const [fx, fy] = spots.get(m)!;
    frames[m.name] = [fx, fy, m.w, m.h, m.box[0], m.box[1]];
    const held = (n: number, most: number): number => Math.min(most - 1, Math.max(0, n));
    for (let v = -1; v <= m.h; v++) for (let u = -1; u <= m.w; u++) for (let c = 0; c < 4; c++) data[((fy + v) * WIDE + fx + u) * 4 + c] = Math.round(255 * Math.min(1, m.rgba[(held(v, m.h) * m.w + held(u, m.w)) * 4 + c]!));
  }
  return { w: WIDE, h, frames, data };
}

/** What the pictures were worked out from: every row of the sheet but their own; with `picture`, the sheet's file too. */
export function sheetMark(rows: Readonly<Record<string, unknown>>, picture?: Uint8Array): string {
  const { light: _light, formed: _formed, ...rest } = rows;
  const hash = createHash('sha256').update(JSON.stringify(rest));
  if (picture) hash.update(picture);
  return hash.digest('hex').slice(0, 16);
}
