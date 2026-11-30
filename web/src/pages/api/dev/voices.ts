// /api/dev/voices (public issue 727, item 3b): see web/src/dev/feed.ts.
import type { APIRoute } from 'astro';
import { voices } from '../../../dev/feed';
import { depsFor } from '../../../dev/route';

export const prerender = false;

export const GET: APIRoute = (context) => voices(context.request, depsFor());
