// GET /api/dev/me (public issue 727, stage 2): see web/src/dev/auth.ts.
import type { APIRoute } from 'astro';
import { me } from '../../../dev/auth';
import { depsFor } from '../../../dev/route';

export const prerender = false;

export const GET: APIRoute = (context) => me(context.request, depsFor());
