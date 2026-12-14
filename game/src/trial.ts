/**
 * The valley a page mounts. The painted valley is the game's first place (public #919): every page mounts it, `painted=valley-v1` on its
 * own map (`base=1`: content/core/map.json is the painted valley's map, one ring round the scene) with the phone camera (`zoom=auto`) and the see-through behind tall things (`seethrough=1`, the owner's like of 12.11: DECISIONS 2026-11-12; a page's own `seethrough=0` turns it off). There is
 * no way back to the pixel valley on this page: its map lives on only as a frozen test fixture (tools/test/fixtures/pixel-valley). CI's browser
 * tests alone build with the painted ground off (`paintedOff` below), and then draw this same map in the kit's tiles.
 * `?preview` and a page naming its own land (`?debug&painted=<id>`) keep their own query whole; on any other page the page's own options win
 * over the default's (URLSearchParams.get reads the first value). game/test/painted-dark.test.ts holds the rest.
 */
export const PAINTED_DEFAULT = '?painted=valley-v1&base=1&zoom=auto&seethrough=1';

/** The query the painted mount reads: the page's own whole when it names a land, else the page's own options and then the default. */
export function paintedQuery(query: string): string {
  const own = query.replace(/^\?/, '');
  if (new URLSearchParams(own).has('painted')) return `?${own}`;
  return own ? `?${own}&${PAINTED_DEFAULT.slice(1)}` : PAINTED_DEFAULT;
}

/**
 * Whether this build draws the painted ground at all. Only CI's browser tests build with `VITE_PAINTED_GROUND=off` (ci.yml, the e2e job's build
 * step): there the Play groups prove the gameplay on the pixel ground in software GL, where the painted page runs at about one frame a second, and
 * the painted page itself is played on a GPU (`pnpm e2e:local <pr> --post`, the status "e2e on a GPU"). A deploy, the Vercel build and a preview
 * never set it (game/test/painted-ground-off.test.ts holds that), so a player always gets the painted ground.
 */
export function paintedOff(flag: string | undefined = import.meta.env.VITE_PAINTED_GROUND as string | undefined): boolean {
  return flag === 'off';
}
