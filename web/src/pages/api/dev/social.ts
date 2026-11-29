// /api/dev/social (public issue 727, stage 2, PR3): see web/src/dev/social.ts.
import type { APIRoute } from 'astro';
import { counts } from '../../../dev/social';
import { socialDepsFor } from '../../../dev/social-route';

export const prerender = false;

export const GET: APIRoute = (context) => counts(context.request, socialDepsFor());
