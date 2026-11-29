// /api/dev/mywork (public issue 727, stage 2, PR4): see web/src/dev/claim.ts.
import type { APIRoute } from 'astro';
import { mywork } from '../../../dev/claim';
import { claimDepsFor } from '../../../dev/social-route';

export const prerender = false;

export const GET: APIRoute = (context) => mywork(context.request, claimDepsFor());
