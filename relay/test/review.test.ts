/** Cases from the review of build a: each was seen failing before it was mended. */
import { describe, expect, it } from 'vitest';

import { CLOSE, signToken, type Api } from '../src';
import { httpApi } from '../src/api-client';
import { SECRET, rig } from './rig';

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('a reader closed inside the tick', () => {
  it('leaves no figure behind on the screens of the others', () => {
    // room for the watcher's frames; a second view on top of an unread one does not fit a quarter of it
    const r = rig({ queueLimitBytes: 120, staleCloseMs: 1000 });
    const bea = r.join('bea');
    const slow = r.join('slow');
    r.tick();
    bea.read();
    expect(bea.figures.has(slow.pid)).toBe(true);
    slow.socket.reading = false;
    for (let i = 0; i < 2; i++) {
      r.relay.blocks('slow', ['nobody']);
      r.tick();
      bea.read();
    }
    expect(slow.closed).toBeUndefined();
    r.tick(1500);
    expect(slow.closed).toBe(CLOSE.slow);
    bea.read();
    r.tick();
    bea.read();
    expect(bea.figures.has(slow.pid)).toBe(false);
  });
});

describe('a block and an older token', () => {
  const named = (r: ReturnType<typeof rig>, annToken: string, beaToken: string) => {
    const ann = r.open(annToken);
    const bea = r.open(beaToken);
    r.tick();
    ann.read();
    bea.read();
    return [ann.figures.get(bea.pid)?.name, bea.figures.get(ann.pid)?.name];
  };

  it('holds after a reconnect with a token sealed before the block', () => {
    const r = rig();
    const before = [signToken(SECRET, r.claims('ann')), signToken(SECRET, r.claims('bea'))] as const;
    r.clock.ms += 1;
    r.relay.blocks('ann', ['bea']);
    r.relay.blocks('bea', ['ann']);
    expect(named(r, ...before)).toEqual(['', '']);
  });

  it('stays lifted after a reconnect with a token sealed while it stood', () => {
    const r = rig();
    const during = [signToken(SECRET, r.claims('ann', { blk: ['bea'] })), signToken(SECRET, r.claims('bea', { blk: ['ann'] }))] as const;
    r.clock.ms += 1;
    r.relay.blocks('ann', []);
    r.relay.blocks('bea', []);
    expect(named(r, ...during)).toEqual(['bea', 'ann']);
  });
});

describe('a token', () => {
  it('opens one socket: not a second, not after the first has gone, not spelt another way', () => {
    const r = rig();
    const token = signToken(SECRET, r.claims('ann'));
    const first = r.open(token);
    expect(r.open(token).closed).toBe(CLOSE.refused);
    expect(first.closed).toBeUndefined();
    first.socket.close(1000);
    expect(r.open(token).closed).toBe(CLOSE.refused);
    expect(r.open(`${token}=`).closed).toBe(CLOSE.refused);
  });

  it('is not used up by a join the relay had no room for', () => {
    const r = rig({ joinsPerSecond: 1, joinBurst: 1 });
    r.join('a');
    const token = signToken(SECRET, r.claims('b'));
    expect(r.open(token).closed).toBe(CLOSE.busy);
    r.clock.ms += 1100;
    expect(r.open(token).closed).toBeUndefined();
  });
});

describe('an API that does not answer', () => {
  it('does not make the queue grow with every return of the same accounts', async () => {
    const release: (() => void)[] = [];
    const sent: string[] = [];
    const hang = (what: string) => () => {
      sent.push(what);
      return new Promise<void>((resolve) => release.push(resolve));
    };
    const api: Api = { connect: (a) => hang(`connect ${a}`)(), disconnect: (a) => hang(`disconnect ${a}`)(), moves: (a) => hang(`moves ${a}`)() };
    const r = rig({ joinBurst: 1000 }, api);
    for (let round = 0; round < 20; round++) for (let i = 0; i < 10; i++) r.join(`p${i}`).socket.close(1000);
    await settle();
    let calls = 0;
    while (release.length > 0) {
      release.splice(0).forEach((done) => done());
      calls = sent.length;
      await settle();
    }
    // at most the one on its way and the latest state, an account
    expect(calls).toBeLessThanOrEqual(20);
    for (let i = 0; i < 10; i++) expect(sent.filter((s) => s.endsWith(` p${i}`)).at(-1)).toBe(`disconnect p${i}`);
  });
});

describe('the calls to the API', () => {
  it('lets go of the body of an answer it does not read', async () => {
    let cancelled = 0;
    const answer = () => new Response(new ReadableStream({ cancel: () => void cancelled++ }), { status: 200 });
    await httpApi('http://api.test', 'shh', (async () => answer()) as typeof fetch).connect('a');
    expect(cancelled).toBe(1);
  });
});
