// GET /api/dev/auth/<google|github>/callback: the provider sends the browser back here with a code (public issue 727, stage 2).
import type { APIRoute } from 'astro';
import { callback, isProvider } from '../../../../../dev/auth';
import { depsFor, notFound } from '../../../../../dev/route';

export const prerender = false;

export const GET: APIRoute = (context) => (isProvider(context.params['provider']) ? callback(context.request, context.params['provider'], depsFor()) : notFound());
