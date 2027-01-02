/** When the night bell strikes, and how long its beat is seen. One stroke an hour named here, the same moment for every player at that hour; nobody says who rings it. */

/** The hours of the night's strokes. A longer night adds its own here; none falls on the first birds (05:30). */
export const BELL_HOURS: readonly number[] = [20, 0, 4];

/** The two old lanterns whose flames dip as it strikes (map prop ids). */
export const BELL_LANTERNS: readonly string[] = ['core/town-lantern', 'core/hill-lantern'];

/** Whether a lamp whose post stands at (`x`, `y`), in tiles, is one of the two; a land may paint a lantern a little off its tile. */
export function atOldLantern(props: readonly { id?: string | undefined; x: number; y: number }[], x: number, y: number): boolean {
  return props.some((p) => p.id !== undefined && BELL_LANTERNS.includes(p.id) && Math.hypot(x - p.x - 0.5, y - p.y - 1) < 1.5);
}

/** Ticks between two looks past which the time between was not lived: a night slept through, a loaded save. */
const LOOK_GAP_MS = 1_000;

/** The dip, in ms: down to its lowest, held there, and back. The lamp keeps this share of its light at the lowest. */
const DIP = { down: 300, hold: 500, back: 1_400, left: 0.5 } as const;

/** Watches the game's clock, four looks a second, for an hour of the bell. */
export class NightBell {
  private last: number | undefined;

  /** True on the look that passes one of the hours; a clock that jumped over an hour rings nothing. */
  strikes(tick: number, dayMs: number): boolean {
    const last = this.last;
    this.last = tick;
    if (last === undefined || tick <= last || tick - last > LOOK_GAP_MS) return false;
    // tick 0 is noon
    const passed = (at: number, hour: number): number => Math.floor((at + dayMs / 2 - (hour * dayMs) / 24) / dayMs);
    return BELL_HOURS.some((hour) => passed(tick, hour) > passed(last, hour));
  }
}

/** How far the flames are down, 0 to 1, `ms` after the stroke. */
export function bellDip(ms: number): number {
  if (ms < 0) return 0;
  if (ms < DIP.down) return ms / DIP.down;
  const back = ms - DIP.down - DIP.hold;
  return back <= 0 ? 1 : Math.max(0, 1 - back / DIP.back);
}

/** The share of its light a lamp keeps at a dip, in tenths: each step draws its pool and its glow again. */
export const dippedLight = (dip: number): number => Math.round((1 - (1 - DIP.left) * dip) * 10) / 10;
