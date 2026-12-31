/**
 * Where the line, the float and the fish are at each moment of a cast (DECISIONS.md, 2026-10-25: fishing).
 * The work loop owns the states (cast, wait, reel); this file turns a state and the time
 * spent in it into points, so the drawing stays dumb and the motion can be tested without a scene. All of it
 * is drawn in code: no sprite sheets.
 */
/** The stages of a cast the line and the float are drawn in: out, riding, drawn in. There is no bite to catch: the catch is the end of the unit. */
export type FishPhase = 'cast' | 'wait' | 'reel';

/** The cast goes out over this long. */
export const FISH_CAST_MS = 650;

export interface Pt {
  x: number;
  y: number;
}

/** The float comes back to the rod in this long once the fish is hooked. */
export const FISH_REEL_MS = 700;
/** How high the float flies over the middle of its cast, in px. */
const CAST_ARC = 18;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

export interface FloatPose extends Pt {
  /** 0 riding on the surface, 1 pulled under */
  dip: number;
}

/** The float: out along an arc, bobbing while it waits, back to the rod on the reel. */
export function floatAt(phase: FishPhase, ms: number, rod: Pt, spot: Pt): FloatPose {
  const bob = Math.sin(ms / 260) * 0.8;
  switch (phase) {
    case 'cast': {
      const k = clamp01(ms / FISH_CAST_MS);
      const e = 1 - (1 - k) * (1 - k);
      return { x: lerp(rod.x, spot.x, e), y: lerp(rod.y, spot.y, e) - CAST_ARC * Math.sin(Math.PI * k), dip: 0 };
    }
    case 'reel': {
      const k = clamp01(ms / FISH_REEL_MS);
      return { x: lerp(spot.x, rod.x, k * k), y: lerp(spot.y + 2.5, rod.y, k * k), dip: 1 - k };
    }
    case 'wait':
      return { x: spot.x, y: spot.y + bob, dip: 0 };
  }
}

/**
 * How far the middle of the line hangs below the straight run, in px. It pays out loose on the cast, springs
 * and settles once the float lands, and goes taut on the reel.
 */
export function sagAt(phase: FishPhase, ms: number): number {
  switch (phase) {
    case 'cast':
      return 4 + 6 * Math.sin(Math.PI * clamp01(ms / FISH_CAST_MS));
    case 'wait':
      return 5 + 5 * Math.exp(-ms / 300) * Math.cos(ms / 55);
    case 'reel':
      return 0.4 * Math.sin(ms / 20);
  }
}

/** The line as points: a quadratic curve from the rod tip to the float, its middle pulled down by the sag. */
export function linePoints(from: Pt, to: Pt, sag: number, n = 12): Pt[] {
  const c = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + 2 * sag };
  const out: Pt[] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const u = 1 - t;
    out.push({ x: u * u * from.x + 2 * u * t * c.x + t * t * to.x, y: u * u * from.y + 2 * u * t * c.y + t * t * to.y });
  }
  return out;
}

export interface Silhouette extends Pt {
  /** the way the fish faces, in radians */
  heading: number;
}

const SCATTER_MS = 800;
const RETURN_AT_MS = 2_700;
const CALM_MS = 5_000;

export interface FishScare {
  at: number;
  until: number;
  offset: Pt;
}

/** A splash displaces the school away from the impact, for a spot within two tiles. */
export function fishScare(spot: Pt, splash: Pt, tilePx: number, at: number): FishScare | undefined {
  const dx = spot.x - splash.x;
  const dy = spot.y - splash.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= 2 * tilePx) return;
  const reach = tilePx * 0.65;
  const offset = distance ? { x: dx / distance * reach, y: dy / distance * reach } : { x: reach, y: 0 };
  return { at, until: at + CALM_MS, offset };
}

/** The sheet a fish seen from above shows for its heading, whether it stands flipped, and the turn left over, in radians (at most an eighth of a round). */
export function fishPose(heading: number): { dir: 'left' | 'right' | 'up' | 'down'; turn: number } {
  const x = Math.cos(heading);
  const y = Math.sin(heading);
  const [dir, at] = Math.abs(x) >= Math.abs(y) ? (x < 0 ? (['left', Math.PI] as const) : (['right', 0] as const)) : y < 0 ? (['up', -Math.PI / 2] as const) : (['down', Math.PI / 2] as const);
  return { dir, turn: Math.atan2(Math.sin(heading - at), Math.cos(heading - at)) };
}

/**
 * The fish under a fishing spot: `count` fish circling slowly, each on its own loop. Once a fish has the
 * hook it leaves the loop and holds under the float.
 */
export function silhouettes(time: number, spot: Pt, count: number, seed: number, hooked?: Pt, scare?: FishScare): Silhouette[] {
  let shift = 0;
  let speed = 0;
  if (scare && time > scare.at && time < scare.until) {
    const ms = time - scare.at;
    const returning = ms >= RETURN_AT_MS;
    const duration = returning ? CALM_MS - RETURN_AT_MS : SCATTER_MS;
    const t = Math.min(1, (returning ? CALM_MS - ms : ms) / duration);
    shift = t * t * (3 - 2 * t);
    speed = 6 * t * (1 - t) / duration * (returning ? -1 : 1);
  }
  const out: Silhouette[] = [];
  for (let i = 0; i < count; i += 1) {
    if (i === 0 && hooked) {
      out.push({ x: hooked.x, y: hooked.y + 2, heading: Math.PI / 2 });
      continue;
    }
    const dir = (seed + i) % 2 === 0 ? 1 : -1;
    const period = 1700 + 300 * i;
    const a = dir * (time / period) + seed * 1.3 + i * 2.1;
    const r = 4 + 2 * i;
    const p = { x: spot.x + Math.cos(a) * r, y: spot.y + Math.sin(a) * r * 0.45 };
    let vx = -Math.sin(a) * dir;
    let vy = Math.cos(a) * 0.45 * dir;
    if (scare && shift > 0) {
      p.x += scare.offset.x * shift;
      p.y += scare.offset.y * shift;
      // The orbit's tangent and the retreat's velocity together give the way the fish faces.
      vx += scare.offset.x * speed * period / r;
      vy += scare.offset.y * speed * period / r;
    }
    out.push({ ...p, heading: Math.atan2(vy, vx) });
  }
  return out;
}
