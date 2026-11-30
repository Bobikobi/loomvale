// GET /api/dev/auth/<google|github>/start: begin a sign-in (public issue 727, stage 2). A server route, like /api/s1/*.
import type { APIRoute } from 'astro';
import { isProvider, start } from '../../../../../dev/auth';
import { depsFor, notFound } from '../../../../../dev/route';

export const prerender = false;

export const GET: APIRoute = (context) => (isProvider(context.params['provider']) ? start(context.request, context.params['provider'], depsFor()) : notFound());
