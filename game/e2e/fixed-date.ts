/**
 * The one date of every picture, clip, counter and speed run: the middle of summer, the season the valley is drawn in. Every page a tool opens gets it (cdp.ts `Page.init`), so nothing
 * moves because the calendar did. `E2E_DATE=2026-10-15` holds another day, to look at another season.
 */
export const FIXED_DATE = '2026-07-16';

/** The script a page runs before the game loads. Throws on a date that is none. */
export function dateScript(day = process.env.E2E_DATE || FIXED_DATE): string {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T12:00:00Z`) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== day) throw new Error(`E2E_DATE is a day like ${FIXED_DATE}, not ${day}`);
  return `window.__realDate = ${ms};`;
}
