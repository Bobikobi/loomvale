/**
 * The camp fire's lean as a bend rooted in its logs. A fire answers a gust by leaning its flame (fire-answer.ts `flameLean`); turned as one stiff piece the flame's
 * foot lifts off the wood and leaves a wedge between the two. So the flame part of the frame (rows above the log line, effects.ts CAMPFIRE_SPLIT) is cut into level
 * bands, and each band is moved sideways by a whole number of the flame's own art pixels: the band at the log line does not move at all, and the shift grows with the
 * height a little faster than linear, so the tips lean most and the body curves. The tip's reach is the old turn's: displayed height x sin(lean).
 */
export interface FlameBands {
  /** the rows of the frame above the log line that bend, and the extra rows of the lowest band drawn under the logs */
  row: number;
  seam: number;
  /** how many level bands the flame part is cut into; `row` is a whole number of them */
  bands: number;
}

/** The frame rows [from, to) of band `i` (0 is the top band; the last one is the lowest and takes the seam rows). */
export function bandRows(split: FlameBands, i: number): [number, number] {
  const per = split.row / split.bands;
  return [i * per, (i + 1) * per + (i === split.bands - 1 ? split.seam : 0)];
}

/**
 * The sideways shift of every band, in world px, top band first, into `out`. `rise` is the displayed height of the flame part above the log line, `unit` one of the
 * flame's art pixels across (the shift is a whole number of them), `power` how much faster than linear the shift grows with the height (1 is a straight lean).
 * A band at height d (displayed, above the log line) moves d x sin(lean) x (d / (REACH x rise)) ^ (power - 1): at the height a flame's tip usually stands (REACH of the
 * part's rise) that is the old turn's reach, lower down it moves less, so the body curves. The lowest band, the one on the logs, is never moved.
 */
export function bendShifts(out: number[], bands: number, lean: number, rise: number, unit: number, power: number): number[] {
  out.length = bands;
  const turn = Math.sin(lean);
  for (let i = 0; i < bands; i++) {
    const d = ((bands - i - 0.5) / bands) * rise;
    const shift = i === bands - 1 || unit <= 0 ? 0 : d * turn * Math.pow(d / (TIP_REACH * rise), power - 1);
    out[i] = unit > 0 ? Math.round(shift / unit) * unit + 0 : 0;
  }
  return out;
}

/** The share of the flame part's rise a flame's tip usually reaches (the sheet's loop: its lit body is about 0.7 of the rows above the log line). */
const TIP_REACH = 0.7;

/** Cut the bare flame back on either side of the ash, with a steeper lip on the right. Bake on the sheet's own pixel grid. */
export function shapeColdFlame(rgba: Uint8ClampedArray, w: number, h: number, row: number, pivot: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba);
  for (let x = 0; x < w; x++) {
    const side = x + 0.5 - pivot;
    const edge = row - Math.floor(Math.abs(side) * (side < 0 ? 0.61 : 0.74));
    for (let y = edge; y < h; y++) out[(y * w + x) * 4 + 3] = 0;
  }
  return out;
}

/** The flame of a frame mirrored about its pivot, one art pixel over so it stands on the middle of its fire; from `row` down the wood stays as drawn. */
export function mirrorFlame(rgba: Uint8ClampedArray, w: number, h: number, row: number, pivot: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(rgba);
  for (let y = 0; y < Math.min(row, h); y++) {
    for (let x = 0; x < w; x++) {
      const from = 2 * pivot - x;
      const at = (y * w + x) * 4;
      if (from < 0 || from >= w) out.fill(0, at, at + 4);
      else out.set(rgba.subarray((y * w + from) * 4, (y * w + from) * 4 + 4), at);
    }
  }
  return out;
}
