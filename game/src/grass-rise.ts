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

/** One frame toward `want`: a whole art px at most, and none for a difference of half a px or less, so a rim does not make a shade flicker. */
export function stepRise(now: number, want: number): number {
  return Math.abs(want - now) > 0.5 ? now + Math.sign(want - now) : now;
}

/** What one body's rise is worked out from: `at` names the place, the sheet and the grass `want` was read for. */
export interface Rise {
  now: number;
  want: number;
  at: string;
}

/** A body's rise this frame. `read` (the cut's own rows) is asked only when `at` changed: a body that stands keeps its number, whatever its frame or the wind does. */
export function riseOf(had: Rise | undefined, at: string, read: () => number): Rise {
  const r = had ?? { now: 0, want: 0, at: '' };
  if (r.at !== at) {
    r.at = at;
    r.want = read();
  }
  r.now = stepRise(r.now, r.want);
  return r;
}
