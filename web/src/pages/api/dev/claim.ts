// /api/dev/claim (public issue 727, stage 2, PR4): see web/src/dev/claim.ts.
import type { APIRoute } from 'astro';
import { claim } from '../../../dev/claim';
import { claimDepsFor } from '../../../dev/social-route';

export const prerender = false;

export const POST: APIRoute = (context) => claim(context.request, claimDepsFor());
