// POST /api/dev/signout (public issue 727, stage 2): see web/src/dev/auth.ts.
import type { APIRoute } from 'astro';
import { signout } from '../../../dev/auth';
import { depsFor } from '../../../dev/route';

export const prerender = false;

export const POST: APIRoute = (context) => signout(context.request, depsFor());
