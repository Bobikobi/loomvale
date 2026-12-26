/**
 * The life of an engraved light: where its glint is and how strong, at a moment. It is pure (no Phaser), so the mark on the ground
 * (target-ring.ts) and the carved frame of a window (ui/window-motion.ts) move as one family.
 */

/** The fastest the glint goes round, as the time of one turn. */
export const TURN_MS = 3600;

export interface RingLight {
  /** where the glint is, 0..1 of a turn */
  turn: number;
  /** the glint's strength over the rest of the ring, 0..1 */
  glint: number;
  /** how much of its light the glow keeps at this moment, 0..1 */
  glow: number;
  /** the same for the cut lines */
  line: number;
}

/** The light with motion off: the glint toward the viewer, everything at full. */
export const STILL_LIGHT: RingLight = { turn: 0.25, glint: 1, glow: 1, line: 1 };

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** A smooth walk between seeded values, one new value every `every` ms: 0..1, and it never comes round again. */
function drift(ms: number, every: number, seed: number): number {
  const i = Math.floor(ms / every);
  const f = ms / every - i;
  const ease = f * f * (3 - 2 * f);
  return hash(i + seed * 131.7) * (1 - ease) + hash(i + 1 + seed * 131.7) * ease;
}

/** The light of a ring at `ms`. The glint's speed is between a tenth of the fastest and the fastest (`TURN_MS`), by two waves whose periods do not meet. */
export function lightAt(ms: number, seed: number, lift = 0): RingLight {
  // the way gone is the speed summed over time: a wave's share of it is its own integral
  const way = (period: number, phase: number): number => (-Math.cos((2 * Math.PI * ms) / period + phase) * period) / (2 * Math.PI);
  const gone = (0.55 * ms + 0.27 * way(7300, 6.28 * hash(seed)) + 0.18 * way(4100, 6.28 * hash(seed + 0.5))) / TURN_MS;
  return {
    turn: (((gone + hash(seed + 0.25)) % 1) + 1) % 1,
    glint: 0.4 + 0.6 * drift(ms, 1900, seed + 1),
    // by day the breath is shallower, so the ring does not sink back into the bright ground
    glow: 1 - (0.34 - 0.18 * lift) * drift(ms, 2300, seed + 2),
    line: 1 - 0.09 * drift(ms, 170, seed + 3),
  };
}
