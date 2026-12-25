/**
 * The whole route table. `/live` is the players' socket; the three others are the API's, on the box's private
 * network, on a listener of their own, under a shared secret. No route lists players.
 */
import { timingSafeEqual } from 'node:crypto';

import type { Relay } from './relay';
import { isAccounts, isTile } from './token';

export const ROUTES = {
  live: { method: 'GET', path: '/live' },
  placed: { method: 'POST', path: '/internal/placed' },
  blocks: { method: 'POST', path: '/internal/blocks' },
  revoke: { method: 'POST', path: '/internal/revoke' },
} as const;

const sameSecret = (given: string, wanted: string): boolean => {
  const a = Buffer.from(given);
  const b = Buffer.from(wanted);
  return a.length === b.length && timingSafeEqual(a, b);
};

/** The status an internal call gets. The secret is checked before the path, so a stranger learns no route. */
export function handleInternal(relay: Relay, secret: string, method: string, path: string, authorization: string, body: string): number {
  if (!sameSecret(authorization, `Bearer ${secret}`)) return 401;
  const route = [ROUTES.placed, ROUTES.blocks, ROUTES.revoke].find((r) => r.path === path);
  if (!route) return 404;
  if (method !== route.method) return 405;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return 400;
  }
  const account = data?.account;
  if (typeof account !== 'string' || account === '') return 400;
  if (route === ROUTES.revoke) relay.revoke(account);
  else if (route === ROUTES.blocks) {
    if (!isAccounts(data.blocked)) return 400;
    relay.blocks(account, data.blocked);
  } else {
    if ((data.at !== undefined && !isTile(data.at)) || (data.fire !== undefined && typeof data.fire !== 'boolean') || (data.snap !== undefined && typeof data.snap !== 'boolean')) return 400;
    // a snap goes to a tile, and a call with neither a tile nor a fire says nothing
    if (data.at === undefined && (data.snap === true || data.fire === undefined)) return 400;
    relay.placed(account, data.at, { fire: data.fire, snap: data.snap });
  }
  return 204;
}
