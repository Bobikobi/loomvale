// /api/dev/comment-delete (public issue 727, stage 2, PR3): see web/src/dev/social.ts.
import type { APIRoute } from 'astro';
import { commentDelete } from '../../../dev/social';
import { socialDepsFor } from '../../../dev/social-route';

export const prerender = false;

export const POST: APIRoute = (context) => commentDelete(context.request, socialDepsFor());
