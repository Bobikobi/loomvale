// /api/dev/voice-mod (public issue 727, item 3b): see web/src/dev/feed.ts.
import type { APIRoute } from 'astro';
import { voiceMod } from '../../../dev/feed';
import { depsFor } from '../../../dev/route';

export const prerender = false;

export const POST: APIRoute = (context) => voiceMod(context.request, depsFor());
