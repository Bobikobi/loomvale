// What the developers' area routes share: build the dependencies from the host and call the handler.
import type { Deps } from './auth';
import { upstashDevStore } from './store';

export const depsFor = (): Deps => ({ store: upstashDevStore(), env: process.env, fetch, now: Date.now() });
export const notFound = (): Response => new Response(null, { status: 404 });
