import { describe, expect, it } from 'vitest';

import { CLOSE, REC, decodeServer, encodeHello, signToken, ROUTES, handleInternal } from '../src';
import { SECRET, STEP_MS, rig } from './rig';

describe('rings', () => {
  it('two in one ring see the step in the next frame; a third beyond it never does', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea', { at: [70, 10] });
    const cal = r.join('cal', { at: [200, 10] });
    r.tick();
    [ann, bea, cal].forEach((p) => p.read());
    expect(bea.at(ann)).toEqual([10, 10]);
    expect(cal.at(ann)).toBeUndefined();

    r.clock.ms += STEP_MS;
    ann.walk(11, 10);
    r.tick();
    const got = bea.read();
    expect(got.some((m) => m.kind === 'events' && m.records.some((rec) => rec.kind === REC.start && rec.pid === ann.pid))).toBe(true);
    expect(bea.at(ann)).toEqual([11, 10]);
    cal.read();
    const told = cal.log.flatMap((m): number[] => (m.kind === 'snapshot' ? m.figures.map((f) => f.pid) : m.kind === 'events' ? m.records.map((x) => (x.kind === REC.enter ? x.figure.pid : x.pid)) : []));
    expect(told).toContain(cal.pid);
    expect(told).not.toContain(ann.pid);
  });

  it('tells start, turn and stop, and says nothing on a straight line between them', () => {
    const r = rig({ refreshTiles: 100 });
    const ann = r.join('ann');
    const bea = r.join('bea');
    const kinds = () => bea.read().flatMap((m) => (m.kind === 'events' ? m.records.filter((x) => x.kind !== REC.enter).map((x) => x.kind) : []));
    r.tick();
    bea.read();
    const report = (x: number, y: number, over = {}) => {
      r.clock.ms += STEP_MS;
      ann.walk(x, y, over);
      r.tick();
      return kinds();
    };
    expect(report(11, 10)).toEqual([REC.start]);
    expect(report(12, 10)).toEqual([]);
    expect(report(12, 11, { face: 4 })).toEqual([REC.turn]);
    expect(report(12, 11, { pose: 0 })).toEqual([REC.stop]);
  });

  it('stops a walker who has gone quiet', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.clock.ms += STEP_MS;
    ann.walk(11, 10);
    r.tick();
    bea.read();
    expect(bea.figures.get(ann.pid)!.motion & 7).toBe(1);
    r.tick(2000);
    bea.read();
    expect(bea.figures.get(ann.pid)!.motion & 7).toBe(0);
  });

  it('crossing an edge learns the new column and forgets the old one', () => {
    const r = rig();
    const walker = r.join('walker', { at: [63, 10] });
    const behind = r.join('behind', { at: [-10, 10] });
    const ahead = r.join('ahead', { at: [130, 10] });
    r.tick();
    walker.read();
    expect(walker.at(behind)).toEqual([-10, 10]);
    expect(walker.at(ahead)).toBeUndefined();
    r.clock.ms += STEP_MS;
    walker.walk(64, 10);
    r.tick();
    walker.read();
    ahead.read();
    expect(walker.at(behind)).toBeUndefined();
    expect(walker.at(ahead)).toEqual([130, 10]);
    expect(ahead.at(walker)).toEqual([64, 10]);
  });

  it('a figure that crosses between two cells a viewer holds is kept, there and back', () => {
    const r = rig();
    const walker = r.join('walker', { at: [63, 10] });
    const viewer = r.join('viewer', { at: [40, 10] });
    r.tick();
    for (const x of [64, 63, 64]) {
      r.clock.ms += STEP_MS;
      walker.walk(x, 10);
      r.tick();
      viewer.read();
      expect(viewer.at(walker)).toEqual([x, 10]);
    }
  });

  it('leave: a figure that goes is taken away', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.tick();
    bea.read();
    expect(bea.figures.has(ann.pid)).toBe(true);
    ann.socket.close(1000);
    r.tick();
    bea.read();
    expect(bea.figures.has(ann.pid)).toBe(false);
  });

  it('a viewer of a full cell gets every player at the full rate, and the same bytes as every other viewer', () => {
    const r = rig();
    const phones = Array.from({ length: 20 }, (_, i) => r.join(`p${i}`, { at: [i, 10] }));
    r.tick();
    phones.forEach((p) => p.read());
    for (let step = 1; step <= 10; step++) {
      r.clock.ms += STEP_MS;
      phones.forEach((p, i) => p.walk(i, 10 + step, { face: step % 8 }));
      r.tick();
      const frames = phones.map((p) => p.socket.inbox[0]!);
      expect(new Set(frames).size).toBe(1);
      const message = decodeServer(frames[0]!);
      expect(message.kind === 'events' && message.records.length).toBe(20);
      phones.forEach((p) => p.read());
      for (const other of phones) expect(phones[0]!.at(other)).toEqual([phones.indexOf(other), 10 + step]);
    }
  });
});

describe('reach', () => {
  it('a far report snaps and is not passed on', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.tick();
    bea.read();
    ann.walk(20, 10);
    r.tick();
    expect(ann.read()).toContainEqual({ kind: 'snap', x: 10, y: 10 });
    bea.read();
    expect(bea.at(ann)).toEqual([10, 10]);
  });

  it('a long wait buys no more than the cap', () => {
    const r = rig();
    const ann = r.join('ann');
    r.clock.ms += 100_000;
    ann.walk(43, 10);
    r.tick();
    expect(ann.read()).toContainEqual({ kind: 'snap', x: 10, y: 10 });
  });

  it('many small steps faster than a run snap too', () => {
    const r = rig();
    const ann = r.join('ann');
    for (let i = 1; i <= 10; i++) ann.walk(10 + 2 * i, 10);
    r.tick();
    expect(ann.read().some((m) => m.kind === 'snap')).toBe(true);
  });

  it('an honest runner on a diagonal staircase is never snapped, even when the line bunches the reports', () => {
    const r = rig({ inboundPerSecond: 100, inboundBurst: 200 });
    const ann = r.join('ann');
    // two tiles of a staircase take 1.414 steps of time
    for (let i = 0; i < 40; i++) {
      r.clock.ms += Math.ceil((STEP_MS * 1414) / 1000 / 2);
      ann.walk(10 + Math.ceil((i + 1) / 2), 10 + Math.floor((i + 1) / 2));
    }
    r.tick();
    expect(ann.read().some((m) => m.kind === 'snap')).toBe(false);
    expect(ann.at(ann)).toEqual([30, 30]);
  });
});

describe('blocked pairs', () => {
  it('are nameless to each other both ways, in events and in snapshots, and named to everyone else', () => {
    const r = rig();
    const bea = r.join('bea');
    const cal = r.join('cal');
    r.tick();
    const ann = r.join('ann', { blk: ['bea'] });
    r.tick();
    [ann, bea, cal].forEach((p) => p.read());
    const bare = { name: '', sprite: 0, look: 0, worn: [], flags: 2 };
    expect(bea.figures.get(ann.pid)).toMatchObject(bare);
    expect(ann.figures.get(bea.pid)).toMatchObject(bare);
    expect(cal.figures.get(ann.pid)).toMatchObject({ name: 'ann', sprite: 3 });
    const all = JSON.stringify(bea.log);
    expect(all).not.toContain('"ann"');
  });

  it('a block made while both are connected strips the name at once', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.tick();
    r.relay.blocks('ann', ['bea']);
    r.tick();
    ann.read();
    bea.read();
    expect(bea.figures.get(ann.pid)?.name).toBe('');
    expect(ann.figures.get(bea.pid)?.name).toBe('');
  });
});

/** one bit of the sealed bytes turned over */
const flipped = (token: string): string => {
  const bytes = Buffer.from(token, 'base64url');
  bytes[20] = bytes[20]! ^ 1;
  return bytes.toString('base64url');
};

describe('the socket', () => {
  it('a flood drops it', () => {
    const r = rig();
    const ann = r.join('ann');
    for (let i = 0; i < 60; i++) ann.walk(10, 10, { pose: 0 });
    expect(ann.closed).toBe(CLOSE.flood);
  });

  it('a slow reader keeps a bounded queue and ends in a snapshot', () => {
    const limit = 600;
    const r = rig({ queueLimitBytes: limit });
    const slow = r.join('slow');
    const others = Array.from({ length: 8 }, (_, i) => r.join(`p${i}`, { at: [20 + i, 10] }));
    r.tick();
    slow.read();
    slow.socket.reading = false;
    let most = 0;
    for (let step = 1; step <= 40; step++) {
      r.clock.ms += STEP_MS;
      others.forEach((p, i) => p.walk(20 + i, 10 + step, { face: step % 8 }));
      r.tick();
      most = Math.max(most, slow.socket.buffered());
    }
    expect(most).toBeLessThanOrEqual(limit);
    const stale = slow.socket.buffered();
    r.tick();
    expect(slow.socket.buffered()).toBe(stale);
    slow.socket.resume();
    slow.read();
    r.tick();
    const after = slow.read();
    expect(after.map((m) => m.kind)).toEqual(['view', 'snapshot']);
    others.forEach((p, i) => expect(slow.at(p)).toEqual([20 + i, 50]));
  });

  it('a reader that never comes back is closed', () => {
    const r = rig({ queueLimitBytes: 10, staleCloseMs: 1000 });
    const slow = r.join('slow');
    r.join('bea');
    slow.socket.reading = false;
    r.tick();
    r.tick();
    r.tick(1500);
    expect(slow.closed).toBe(CLOSE.slow);
  });

  it('refuses an expired, a forged and a foreign token', () => {
    const r = rig();
    const bad = [
      signToken(SECRET, r.claims('ann', { exp: r.clock.ms - 1 })),
      signToken(SECRET, r.claims('ann', { exp: r.clock.ms + 3_600_000 })),
      signToken('another secret, thirty-two characters!', r.claims('ann')),
      signToken(SECRET, r.claims('ann', { wld: 'another-world' })),
      signToken(SECRET, r.claims('ann')).slice(0, -4),
      flipped(signToken(SECRET, r.claims('ann'))),
      Buffer.from(JSON.stringify(r.claims('root'))).toString('base64url'),
    ];
    for (const token of bad) expect(r.open(token).closed).toBe(CLOSE.refused);
    expect(r.calls).toEqual([]);
  });

  it('gives the client nothing to read in its token: who blocked them stays the server\'s', () => {
    const r = rig();
    const token = signToken(SECRET, r.claims('ann', { blk: ['bea'] }));
    const readable = token.split('.').map((part) => Buffer.from(part, 'base64url').toString('latin1')).join('');
    for (const word of ['bea', 'ann', 'blk', 'acc']) expect(readable).not.toContain(word);
  });

  it('closes the first socket when the same account opens a second', () => {
    const r = rig();
    const watcher = r.join('watcher');
    const first = r.join('ann');
    r.tick();
    const second = r.join('ann');
    expect(first.closed).toBe(CLOSE.replaced);
    expect(second.closed).toBeUndefined();
    r.tick();
    watcher.read();
    expect([...watcher.figures.values()].filter((f) => f.name === 'ann').map((f) => f.pid)).toEqual([second.pid]);
  });

  it('drops one that never shows a token, and caps how many may wait', () => {
    const r = rig({ maxPending: 2, helloDeadlineMs: 1000 });
    const a = r.transport.connect();
    r.transport.connect();
    expect(r.transport.connect().closedWith).toBe(CLOSE.busy);
    r.tick(1500);
    expect(a.closedWith).toBe(CLOSE.late);
  });

  it('admits joins at a bounded rate, and tells the rest when to try again', () => {
    const r = rig({ joinsPerSecond: 1, joinBurst: 2 });
    r.join('a');
    r.join('b');
    const c = r.join('c');
    expect(c.closed).toBe(CLOSE.busy);
    expect(c.log).toMatchObject([{ kind: 'busy' }]);
    r.clock.ms += 1100;
    expect(r.join('c').closed).toBeUndefined();
  });

  it('a revoked account is closed and its old token no longer opens', () => {
    const r = rig();
    const token = signToken(SECRET, r.claims('ann'));
    const ann = r.open(token);
    const unused = signToken(SECRET, r.claims('ann'));
    r.relay.revoke('ann');
    expect(ann.closed).toBe(CLOSE.revoked);
    expect(r.open(unused).closed).toBe(CLOSE.refused);
  });

  it('closes on bytes that are no message', () => {
    const r = rig();
    const ann = r.join('ann');
    ann.socket.say(new Uint8Array([9, 9]));
    expect(ann.closed).toBe(CLOSE.bad);
    const late = r.transport.connect();
    late.say(encodeHello('nonsense'));
    expect(late.closedWith).toBe(CLOSE.refused);
  });
});

describe('the internal channel', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('tells the API of connect, batches of moves and disconnect, in order', async () => {
    const r = rig();
    const ann = r.join('ann');
    r.clock.ms += STEP_MS;
    ann.walk(11, 10);
    await flush();
    r.tick(2000);
    await flush();
    ann.socket.close(1000);
    await flush();
    expect(r.calls.map((c) => c[0])).toEqual(['connect', 'moves', 'disconnect']);
    expect(r.calls[1]).toEqual(['moves', 'ann', [{ at: [11, 10], ms: 1_000_000 + STEP_MS, gait: 1 }]]);
  });

  it('never waits in the tick: an API that never answers changes nothing on the screen', () => {
    const never = () => new Promise<void>(() => {});
    const r = rig({}, { connect: never, disconnect: never, moves: never });
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.clock.ms += STEP_MS;
    ann.walk(11, 10);
    expect(r.tick(3000)).toBeUndefined();
    bea.read();
    expect(bea.at(ann)).toEqual([11, 10]);
  });

  it('places a player where the kernel says, and snaps only when asked to', () => {
    const r = rig();
    const ann = r.join('ann');
    const bea = r.join('bea');
    r.tick();
    r.relay.placed('ann', [500, 500]);
    r.tick();
    expect(ann.read().some((m) => m.kind === 'snap')).toBe(false);
    bea.read();
    expect(bea.figures.has(ann.pid)).toBe(false);
    r.relay.placed('ann', [12, 10], { snap: true, fire: true });
    r.tick();
    expect(ann.read()).toContainEqual({ kind: 'snap', x: 12, y: 10 });
    bea.read();
    expect(bea.figures.get(ann.pid)).toMatchObject({ x: 12, flags: 1 });
  });

  it('holds exactly /live and the internal routes, none lists players, and each asks for the secret', () => {
    expect(Object.values(ROUTES).map((x) => `${x.method} ${x.path}`)).toEqual(['GET /live', 'POST /internal/placed', 'POST /internal/blocks', 'POST /internal/revoke']);
    const r = rig();
    const call = (path: string, body: unknown, auth = 'Bearer s', method = 'POST') => handleInternal(r.relay, 's', method, path, auth, JSON.stringify(body));
    for (const path of ['/internal/placed', '/internal/blocks', '/internal/revoke']) expect(call(path, { account: 'a' }, 'Bearer x')).toBe(401);
    expect(call('/players', {}, 'Bearer s', 'GET')).toBe(404);
    expect(call('/internal/revoke', { account: 'a' }, 'Bearer s', 'GET')).toBe(405);
    expect(call('/internal/revoke', {})).toBe(400);
    expect(call('/internal/placed', { account: 'a', at: [1.5, 0] })).toBe(400);
    expect(call('/internal/blocks', { account: 'a', blocked: 'b' })).toBe(400);
    expect(call('/internal/blocks', { account: 'a', blocked: ['b'] })).toBe(204);
    expect(call('/internal/placed', { account: 'a', at: [1, 0] })).toBe(204);
  });
});

/**
 * Bytes a viewer takes a second with 20 walkers in one cell: what goes into the frames plus the WebSocket header
 * (2 or 4 bytes a message), without TLS and TCP. Run gait, a report a tile; the number is the pull request's.
 */
describe('bytes per viewer per second, 20 walkers', () => {
  const measure = (turnEvery: number): number => {
    const r = rig();
    const phones = Array.from({ length: 20 }, (_, i) => r.join(`walker-${i}`, { at: [i * 2, 1] }));
    r.tick();
    phones.forEach((p) => p.read());
    const before = phones[0]!.bytes;
    const at = phones.map((_, i) => [i * 2, 1] as [number, number]);
    const seconds = 10;
    let next = 0;
    let steps = 0;
    for (let ms = 100; ms <= seconds * 1000; ms += 100) {
      r.clock.ms += 100;
      if (ms >= next + STEP_MS) {
        next += STEP_MS;
        steps++;
        phones.forEach((p, i) => {
          // each walker turns in its own step, so the turns do not all land in one frame
          const leg = Math.floor((steps + i) / turnEvery);
          at[i]![1] += 1;
          p.walk(at[i]![0], at[i]![1], { face: leg % 2 ? 3 : 4 });
        });
      }
      r.relay.tick();
      phones.forEach((p) => p.read());
    }
    expect(phones.every((p) => p.closed === undefined && !p.log.some((m) => m.kind === 'snap'))).toBe(true);
    return Math.round((phones[0]!.bytes - before) / seconds);
  };

  it('is small on long legs and bounded when everyone turns at every tile', () => {
    const straight = measure(11);
    const turning = measure(1);
    console.log(`bytes/viewer/s, 20 walkers: a turn every 2 s ${straight}; a turn every tile ${turning}`);
    expect(straight).toBeGreaterThan(100);
    expect(straight).toBeLessThan(600);
    expect(turning).toBeLessThan(1500);
  });
});
