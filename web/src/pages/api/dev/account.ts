// POST /api/dev/account (public issue 727, stage 2): see web/src/dev/auth.ts.
import type { APIRoute } from 'astro';
import { deleteAccount } from '../../../dev/auth';
import { depsFor } from '../../../dev/route';

export const prerender = false;

export const POST: APIRoute = (context) => deleteAccount(context.request, depsFor());
