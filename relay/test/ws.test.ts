/** The real socket: the path, the size limit, the close, the internal listener. All on this machine's loopback. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

import { decodeServer, encodeHello, signToken, CLOSE } from '../src';
import { httpApi } from '../src/api-client';
import { WsTransport } from '../src/ws-transport';
import { SECRET, rig } from './rig';

const r = rig();
const transport = new WsTransport({ origins: ['https://game.test'], port: 0, host: '127.0.0.1', internalPort: 0, internalHost: '127.0.0.1', internal: (method, path, auth, body) => (body === '{}' && path === '/internal/revoke' && auth === 'x' ? 204 : 401) });

beforeAll(async () => {
  await transport.listen((socket) => r.relay.accept(socket));
});
afterAll(async () => {
  await transport.stop();
});

const open = (path = '/live', origin?: string): Promise<WebSocket> =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${transport.port}${path}`, { origin });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
const next = (ws: WebSocket): Promise<Buffer> => new Promise((resolve) => ws.once('message', (data) => resolve(data as Buffer)));
const closed = (ws: WebSocket): Promise<number> => new Promise((resolve) => ws.once('close', resolve));

describe('the WebSocket transport', () => {
  it('takes a token on /live and answers in binary', async () => {
    const ws = await open();
    const first = next(ws);
    ws.send(encodeHello(signToken(SECRET, r.claims('ann'))));
    expect(decodeServer(await first).kind).toBe('welcome');
    const gone = closed(ws);
    r.relay.revoke('ann');
    expect(await gone).toBe(CLOSE.revoked);
  });

  it('upgrades no other path and serves no page', async () => {
    await expect(open('/players')).rejects.toThrow();
    expect((await fetch(`http://127.0.0.1:${transport.port}/live`)).status).toBe(404);
  });

  it('takes the game\'s own page and a caller with no origin, never another site\'s page', async () => {
    await expect(open('/live', 'https://elsewhere.test')).rejects.toThrow();
    await expect(open('/live', 'null')).rejects.toThrow();
    (await open('/live', 'https://game.test')).close();
    (await open('/live')).close();
  });

  it('drops a message past the size limit', async () => {
    const ws = await open();
    const gone = closed(ws);
    ws.send(new Uint8Array(64 * 1024));
    expect(await gone).toBe(1009);
  });

  it('serves the internal routes on their own listener only', async () => {
    const post = (port: number) => fetch(`http://127.0.0.1:${port}/internal/revoke`, { method: 'POST', headers: { authorization: 'x' }, body: '{}' });
    expect((await post(transport.internalPort)).status).toBe(204);
    expect((await post(transport.port)).status).toBe(404);
  });
});

describe('the calls to the API', () => {
  it('posts to the internal channel under the secret, and a refusal is an error', async () => {
    const seen: [string, RequestInit][] = [];
    const api = httpApi('http://api.test', 'shh', (async (url: string, init: RequestInit) => {
      seen.push([url, init]);
      return new Response(null, { status: seen.length === 1 ? 204 : 500 });
    }) as typeof fetch);
    await api.connect('a');
    await expect(api.moves('a', [{ at: [1, 2], ms: 3, gait: 0 }])).rejects.toThrow('500');
    expect(seen.map(([url]) => url)).toEqual(['http://api.test/internal/connect', 'http://api.test/internal/moves']);
    expect(seen[0]![1]).toMatchObject({ method: 'POST', headers: { authorization: 'Bearer shh' }, body: '{"account":"a"}' });
  });
});
