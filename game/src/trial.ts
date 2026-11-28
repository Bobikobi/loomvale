/**
 * Whether the page asks for the painted ground (painted.ts): only `?preview`, or `?debug&painted=<id>`. Nothing else reaches it, so a player's page never downloads the painted code
 * or fetches a picture of it (main.ts `mountTrial`; game/test/painted-dark.test.ts holds the rest of the way in).
 */
export function paintedWanted(query: string): boolean {
  const q = new URLSearchParams(query);
  return q.has('preview') || (q.has('debug') && q.has('painted'));
}

/**
 * Whether this build draws the painted ground at all. Only CI's browser tests build with `VITE_PAINTED_GROUND=off` (ci.yml, the e2e job's build
 * step): there the Play groups prove the gameplay on the pixel ground in software GL, where the painted page runs at about one frame a second, and
 * the painted page itself is played on a GPU (`pnpm e2e:local <pr> --post`, the status "e2e on a GPU"). A deploy, the Vercel build and a preview
 * never set it (game/test/painted-ground-off.test.ts holds that), so a player always gets the painted ground once it is the first place.
 */
export function paintedOff(flag: string | undefined = import.meta.env.VITE_PAINTED_GROUND as string | undefined): boolean {
  return flag === 'off';
}
