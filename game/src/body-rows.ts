import rows from './generated/stand-rows.json';

/** The first and the last row a body draws in the first frame of a standing sheet from the front, by the sheet's ref: measured by `pnpm bundle` (tools/src/kit/cast-scale.ts), so a sheet drawn at another size needs no number here. */
export const STAND_ROWS = rows as unknown as Readonly<Record<string, readonly [number, number]>>;

/** How many rows of its frame a body fills on the sheets the page's windows were laid out for (the walk sheets, the elf's and the skeleton's). */
export const TALL_ROWS = 96;
/** The row under the soles on those sheets. */
const TALL_SOLE = 118;
/** The sizes the page shows a figure at, CSS px a frame px before the body's own share: a race card, a phone's gear window, and the gear window on a small and a large screen. */
const STEPS = { card: 1, phone: 1.25, small: 2, large: 3 } as const;
/** How near a whole number of CSS px to a sheet px a size is laid on it, so the drawing keeps even pixels. */
const WHOLE = 0.08;

/**
 * The CSS properties that show a figure drawn small in its frame as tall as the other bodies, its soles on their row: for each size a scale (`--body-card`) and a shift in shares of
 * the frame (`--body-card-y`), read by style.css and kit.css. Empty for a sheet that already fills its frame. `px` is the CSS px a sheet px has before the scale; `h` the frame's height.
 */
export function bodyVars(ref: string, h: number, px: number): string {
  const drawn = STAND_ROWS[ref];
  if (!drawn) return '';
  const grow = TALL_ROWS / (drawn[1] - drawn[0] + 1);
  if (Math.abs(grow - 1) < 0.05) return '';
  return Object.entries(STEPS).map(([name, step]) => {
    const want = step * grow * px;
    const whole = Math.max(1, Math.round(want));
    const scale = (Math.abs(want - whole) / want < WHOLE ? whole : want) / px;
    const shift = ((TALL_SOLE - h / 2) * step - (drawn[1] + 1 - h / 2) * scale) / h;
    return `--body-${name}:${scale.toFixed(4)};--body-${name}-y:${(shift * 100).toFixed(2)}%`;
  }).join(';');
}
