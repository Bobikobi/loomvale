import type { FogData } from './look';

/**
 * The measuring levers of the painted land's lit fog (public #1307, the valley's mist), off by default: a page that sets none draws what it drew before they existed, and a player never sets them.
 * They sit in the `hold=` list of painted.ts beside the others, comma-separated, each with its value after `=`:
 * - `fogrow=<minute>`: the fog's numbers (bottom, top) of the land's light table AT THAT MINUTE (0 to 1439, between two rows as the hour does), held at every hour; the hour's light and colour stay the hour's.
 *   `hold=fogrow=1170` at 10:00 is the valley's own 19:30 fog on the morning's light.
 * - `fogset=<bottom>:<top>`: the numbers themselves, each 0 to 1 (the shader multiplies them by FOG_FORM.gain and caps the density at FOG_FORM.cap, so a bottom of 0.046 or more sits at the cap).
 *   `fogset` wins over `fogrow` when both are given.
 * - `fogclear=<tiles>`: the radius of the circle round her that the fog leaves clear, 0 to 30 tiles (as built: FOG_CLEAR.clear, 3; the ring that thickens it to the fog stays FOG_CLEAR.ring).
 * `hold=noburn` (painted.ts) is the other lever the stills use: the high sun's burning off of the fog.
 */
export interface FogLevers {
  row?: number;
  set?: FogData;
  clear?: number;
}

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const ROW = /^fogrow=(\d{1,4})$/;
const SET = new RegExp(`^fogset=${NUM}:${NUM}$`);
const CLEAR = new RegExp(`^fogclear=${NUM}$`);

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The fog levers a `hold` set carries; a malformed one is ignored (the page keeps the fog as built), the last of a kind wins. */
export function fogLeversOf(hold: ReadonlySet<string>): FogLevers {
  const out: FogLevers = {};
  for (const token of hold) {
    const row = ROW.exec(token);
    if (row) out.row = clamp(Number(row[1]), 0, 1439);
    const set = SET.exec(token);
    if (set) out.set = { bottom: clamp(Number(set[1]), 0, 1), top: clamp(Number(set[2]), 0, 1) };
    const clear = CLEAR.exec(token);
    if (clear) out.clear = clamp(Number(clear[1]), 0, 30);
  }
  return out;
}

/** The numbers the fog is laid with: a lever's, else the hour's own (`atRow`: the table's fog at a minute, asked only when `fogrow` is set). */
export function fogNumbers(levers: FogLevers, hour: FogData | undefined, atRow: (minute: number) => FogData | undefined): FogData | undefined {
  if (levers.set) return levers.set;
  if (levers.row !== undefined) return atRow(levers.row) ?? hour;
  return hour;
}
