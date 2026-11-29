// What the developers' area routes share: build the dependencies from the host and call the handler.
import type { Deps } from './auth';
import devArea from '../../../.github/dev-area.json';
import { upstashDevStore } from './store';

/** The GitHub logins of the team, lower case, from the file the feed reads for "Development team". */
export const TEAM_HANDLES: readonly string[] = devArea.team_handles.map((h) => h.toLowerCase());

export const depsFor = (): Deps => ({ store: upstashDevStore(), env: process.env, fetch, now: Date.now(), team: TEAM_HANDLES });
export const notFound = (): Response => new Response(null, { status: 404 });
