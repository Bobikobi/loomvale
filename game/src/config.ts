/** Where the project lives. Bug reports link here. */
export const REPO_URL = 'https://github.com/Bobikobi/loomvale';
/** The game's name (DECISIONS.md, 9.10). */
export const GAME_TITLE = 'Loomvale';
export const SAVE_KEY = 'openfold.save.1';
/** Set once the one-time development review was answered or skipped; cleared with the save. */
export const REVIEW_KEY = 'openfold.review.1';
/**
 * The content tag of the last world this browser showed from the game server: a server that brought the account's
 * state to newer content since then answers another tag, and the game says the valley was updated, as it does for a
 * save on the phone.
 */
export const SEEN_CONTENT_KEY = 'openfold.server-content.1';
/** Where saves lived under the working title: read while SAVE_KEY is empty, removed at the next save. */
export const LEGACY_SAVE_KEY = 'mistvale.save.1';
/** Tile size in pixels. Every tile is 16x16 and every character frame 16x24. */
export const T = 16;
/** Time to walk one tile at the steady load (`walk_step_ms`); the empty-handed walk is the light step, 364 ms since the pace pick of 2026-11-29. */
export const STEP_MS = 406;
/** Art that the kernel does not name but the client draws. */
export const DIG_SPOT_SPRITE = 'core/base-kit:props/dig_spot';
export const FOG_SPRITE = 'core/base-kit:props/fog';

/**
 * The three groups of cosmetic enrichment the renderer can draw on top of the
 * plain valley. None of them changes a rule: the kernel never sees them.
 * - detail: tile variants and edge strips, soft shadows
 * - motion: extra frames, swaying props, ambient life, footstep dust, idles. On medium and high; medium draws the
 *   ambient life at the lower counts of `ambientOf` (ambient.ts)
 * - light: the dusk ramp, glows, dappled light, the mist breathing, fades
 * and `motionFull`, the part of motion only the high preset draws: the full ambient counts, the ground's extra
 * water frames, the light layer's flame breath (the PR that made the split lists what each costs). It is never on
 * without `motion`.
 */
export interface Rich {
  detail: boolean;
  motion: boolean;
  /** The high-only part of the motion group (see above). */
  motionFull: boolean;
  light: boolean;
}

export const RICH_OFF: Rich = { detail: false, motion: false, motionFull: false, light: false };

/**
 * Reads `?rich=`: absent (or `all`) turns every group on, `none` turns every group
 * off, a comma list such as `detail,light` turns on only the named groups. `motion`
 * names the medium motion set; `full` adds the high-only part of it (and implies
 * `motion`). A reader who asked the browser for reduced motion gets no motion unless
 * the query names `motion` or `full` itself.
 */
export function parseRich(query: string | null, reducedMotion = false): Rich {
  const named = new Set(
    (query ?? 'all')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
  );
  if (named.has('none')) return { ...RICH_OFF };
  const all = named.size === 0 || named.has('all');
  const asked = named.has('motion') || named.has('full');
  const motion = (all || asked) && (!reducedMotion || asked);
  return {
    detail: all || named.has('detail'),
    motion,
    motionFull: motion && (all || named.has('full')),
    light: all || named.has('light'),
  };
}

function richFromPage(): Rich {
  if (typeof window === 'undefined') return parseRich(null);
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return parseRich(new URLSearchParams(window.location.search).get('rich'), reduced);
}

/** What this page draws. Read once at load; `?rich=none` is the plain valley. */
export const RICH: Rich = richFromPage();
