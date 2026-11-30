// /api/dev/claims (public issue 727, stage 2, PR4): see web/src/dev/claim.ts.
import type { APIRoute } from 'astro';
import { claims } from '../../../dev/claim';
import { claimDepsFor } from '../../../dev/social-route';

export const prerender = false;

export const GET: APIRoute = (context) => claims(context.request, claimDepsFor());
