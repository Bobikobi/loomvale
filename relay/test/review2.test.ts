/** Cases from the second review of build a: each was seen failing before it was mended. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';

import { CLOSE, Relay, encodeHello, signToken, type Api } from '../src';
import { handleInternal } from '../src/routes';
import { WsTransport } from '../src/ws-transport';
import { SECRET, STEP_MS, WORLD, rig } from './rig';

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** An API that is down until told otherwise; `sent` holds what reached it. */
function flaky() {
  const state = { down: true };
  const sent: string[] = [];
  const call = (what: string) => async () => {
    if (state.down) throw new Error('down');
    sent.push(what);
  };
  const api: Api = { connect: (a) => call(`connect ${a}`)(), disconnect: (a) => call(`disconnect ${a}`)(), moves: (a) => call(`moves ${a}`)() };
  return { api, state, sent };
}

describe('a connect or a disconnect the API did not take', () => {
  afterEach(() => void vi.useRealTimers());

  it('is sent again until it arrives', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const f = flaky();
    const r = rig({}, f.api);
    r.join('ann').socket.close(1000);
    await vi.advanceTimersByTimeAsync(5000);
    f.state.down = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.sent).toEqual(['disconnect ann']);
  });

  it('gives way to the newer state at once, and never comes after it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const f = flaky();
    const r = rig({}, f.api);
    r.join('ann').socket.close(1000);
    await vi.advanceTimersByTimeAsync(100);
    f.state.down = false;
    r.clock.ms += 100;
    r.join('ann');
    await vi.advanceTimersByTimeAsync(0);
    expect(f.sent).toEqual(['connect ann']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.sent).toEqual(['connect ann']);
  });
});

describe('a second socket of a player who has walked on', () => {
  it('stands where the first one was, not where the token has it', () => {
    const r = rig();
    const bea = r.join('bea');
    const ann = r.join('ann');
    for (let x = 11; x <= 16; x++) {
      r.tick(200);
      ann.walk(x, 10);
    }
    const again = r.join('ann', { at: [10, 10] });
    r.tick();
    bea.read();
    expect(bea.at(again)).toEqual([16, 10]);
    again.read();
    r.tick(200);
    again.walk(17, 10);
    r.tick();
    expect(again.read().filter((m) => m.kind === 'snap')).toEqual([]);
  });
});

describe('a word from the API about the fire alone', () => {
  it('moves nobody and loses no step', async () => {
    const r = rig({ batchMs: 1000 });
    const ann = r.join('ann');
    r.tick(200);
    ann.walk(11, 10);
    expect(handleInternal(r.relay, 's', 'POST', '/internal/placed', 'Bearer s', JSON.stringify({ account: 'ann', fire: true }))).toBe(204);
    r.tick(1000);
    await settle();
    expect(r.calls.filter((c) => c[0] === 'moves')).toHaveLength(1);
  });

  it('a new tile that refused nothing keeps the steps already taken', async () => {
    const r = rig({ batchMs: 1000 });
    const ann = r.join('ann');
    r.tick(200);
    ann.walk(11, 10);
    r.relay.placed('ann', [11, 10]);
    r.tick(1000);
    await settle();
    expect(r.calls.filter((c) => c[0] === 'moves')).toHaveLength(1);
  });

  it('still needs a tile for a snap, and says something', () => {
    const r = rig();
    const post = (body: object) => handleInternal(r.relay, 's', 'POST', '/internal/placed', 'Bearer s', JSON.stringify(body));
    expect(post({ account: 'a', snap: true })).toBe(400);
    expect(post({ account: 'a' })).toBe(400);
  });
});

describe('a relay that has started again', () => {
  it('takes no token sealed before it started', () => {
    const r = rig();
    const old = signToken(SECRET, r.claims('ann'));
    r.clock.ms += 1000;
    const fresh = signToken(SECRET, r.claims('bea'));
    const again = new Relay({ world: WORLD, tokenSecret: SECRET, reach: { move_reach_max: 32 }, stepMs: STEP_MS, api: flaky().api, now: () => r.clock.ms });
    const closes: number[] = [];
    const open = (token: string) => again.accept({ send: () => {}, close: (code) => void closes.push(code), buffered: () => 0 }).message(encodeHello(token));
    open(fresh);
    expect(closes).toEqual([]);
    open(old);
    expect(closes).toEqual([CLOSE.refused]);
  });
});

describe('a pong that comes after the close', () => {
  it('keeps no hold of the socket', async () => {
    const r = rig();
    const transport = new WsTransport({ origins: [], port: 0, host: '127.0.0.1', internalPort: 0, internalHost: '127.0.0.1', internal: () => 404 });
    await transport.listen((socket) => r.relay.accept(socket));
    const inside = transport as unknown as { alive: Set<unknown>; sockets: { clients: Set<{ emit(name: string): void }> } };
    const ws = new WebSocket(`ws://127.0.0.1:${transport.port}/live`);
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(encodeHello(signToken(SECRET, r.claims('ann'))));
    await new Promise((resolve) => ws.once('message', resolve));
    const [server] = inside.sockets.clients;
    r.relay.revoke('ann');
    server!.emit('pong');
    expect(inside.alive.size).toBe(0);
    await transport.stop();
  });
});
