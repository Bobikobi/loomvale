/**
 * Where grass cuts a body's legs, the shades that lie on the ground under it lie on the row where the legs go into the grass, not on the sole nobody sees: the ring, the day's patch and cast
 * shadow, the night's shadow and contact, under every light alike. The blades lie under the shades, so a shade left at the hidden sole is seen below the last pixel of the legs and the body
 * reads as floating. The number is art px up from the sole; it moves the shades and nothing else (a body's own place in the night's pool never holds it, or the body would be lit again).
 */

/** The rows of a body's feet that grass hides, art px: the mean over the feet's columns (a column no grass cuts counts 0), so a walk over a patch's rim changes it little by little. `tips` from column `x0`; `cap`: the row no cut goes above. */
export function hiddenRows(edge: { x0: number; tips: ArrayLike<number>; cap?: number }, body: { ax: number; ay: number; hw: number }): number {
  const from = Math.floor(body.ax - body.hw);
  const to = Math.max(from + 1, Math.ceil(body.ax + body.hw));
  let sum = 0;
  for (let x = from; x < to; x++) {
    const tip = edge.tips[x - edge.x0];
    if (tip === undefined || !Number.isFinite(tip)) continue;
    sum += Math.max(0, body.ay - Math.max(tip, edge.cap ?? -Infinity));
  }
  return sum / (to - from);
}

/** What one body's rise is worked out from: `at` names the place, the sheet and the grass `want` was read for; `off`: it is on its way to `want`. */
export interface Rise {
  now: number;
  want: number;
  at: string;
  off: boolean;
}

/** Art px of difference a shade that lies still takes without moving: a field's teeth change the cut by one row at almost every step, and a shade that followed each would tremble under a walk. */
export const RISE_SLACK = 1.5;

/** One frame toward `want`, a whole art px at most: a shade that lies still sets off for more than the slack, and goes on until it is within half a px. In the open it always comes down to the sole. */
export function stepRise(r: Rise): void {
  const d = r.want - r.now;
  r.off = Math.abs(d) > (r.off || r.want === 0 ? 0.5 : RISE_SLACK);
  if (r.off) r.now += Math.sign(d);
}

/** A body's rise this frame. `read` (the cut's own rows) is asked only when `at` changed: a body that stands keeps its number, whatever its frame or the wind does. */
export function riseOf(had: Rise | undefined, at: string, read: () => number): Rise {
  const r = had ?? { now: 0, want: 0, at: '', off: false };
  if (r.at !== at) {
    r.at = at;
    r.want = read();
  }
  stepRise(r);
  return r;
}
