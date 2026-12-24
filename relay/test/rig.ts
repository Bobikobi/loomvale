import { randomBytes } from 'node:crypto';

import { CHUNK, DEFAULT_LIMITS, MemoryTransport, REC, Relay, decodeServer, encodeHello, encodeReport, signToken, type Api, type Figure, type Limits, type MemoryClient, type ServerMessage, type TokenClaims } from '../src';

export const SECRET = randomBytes(32).toString('hex');
export const WORLD = 'w1';
export const STEP_MS = 182;

export type Seen = Figure & { cell: string };

/** A phone: it keeps the figures the bytes tell it about, by the rules of the wire. */
export class Phone {
  pid = 0;
  figures = new Map<number, Seen>();
  log: ServerMessage[] = [];
  bytes = 0;
  constructor(readonly socket: MemoryClient) {}

  read(): ServerMessage[] {
    const got = this.socket.drain();
    const messages = got.map(decodeServer);
    for (const data of got) this.bytes += data.length + (data.length < 126 ? 2 : 4);
    for (const m of messages) this.apply(m);
    this.log.push(...messages);
    return messages;
  }

  private apply(m: ServerMessage): void {
    if (m.kind === 'welcome') this.pid = m.pid;
    else if (m.kind === 'view') {
      for (const [pid, f] of this.figures) {
        const [cx, cy] = f.cell.split(',').map(Number) as [number, number];
        if (m.reset || Math.abs(cx - m.cx) > 1 || Math.abs(cy - m.cy) > 1) this.figures.delete(pid);
      }
    } else if (m.kind === 'snapshot') {
      const cell = `${m.cx},${m.cy}`;
      for (const [pid, f] of this.figures) if (f.cell === cell) this.figures.delete(pid);
      for (const f of m.figures) this.figures.set(f.pid, { ...f, cell });
    } else if (m.kind === 'events') {
      const cell = `${m.cx},${m.cy}`;
      for (const rec of m.records) {
        if (rec.kind === REC.enter) this.figures.set(rec.figure.pid, { ...rec.figure, cell });
        else if (rec.kind === REC.leave) {
          if (this.figures.get(rec.pid)?.cell === cell) this.figures.delete(rec.pid);
        } else {
          const { kind: _kind, age: _age, ...moved } = rec;
          const f = this.figures.get(rec.pid);
          if (f) Object.assign(f, moved, { cell });
        }
      }
    }
  }

  /** where this phone has another one, in tiles */
  at(other: Phone): [number, number] | undefined {
    const f = this.figures.get(other.pid);
    if (!f) return undefined;
    const [cx, cy] = f.cell.split(',').map(Number) as [number, number];
    return [cx * CHUNK + f.x, cy * CHUNK + f.y];
  }

  walk(x: number, y: number, { face = 2, pose = 1, gait = 1 } = {}): void {
    this.socket.say(encodeReport({ x, y, face, pose, gait }));
  }

  get closed(): number | undefined {
    return this.socket.closedWith;
  }
}

export function rig(limits: Partial<Limits> = {}, api?: Api) {
  const clock = { ms: 1_000_000 };
  const calls: unknown[][] = [];
  const fake: Api = api ?? {
    connect: async (a) => void calls.push(['connect', a]),
    disconnect: async (a) => void calls.push(['disconnect', a]),
    moves: async (a, m) => void calls.push(['moves', a, m]),
  };
  const relay = new Relay({ world: WORLD, tokenSecret: SECRET, reach: { move_reach_max: 32 }, stepMs: STEP_MS, api: fake, now: () => clock.ms, limits });
  const transport = new MemoryTransport();
  void transport.listen((socket) => relay.accept(socket));

  const claims = (acc: string, over: Partial<TokenClaims> = {}): TokenClaims => ({ v: 1, acc, wld: WORLD, iat: clock.ms, exp: clock.ms + 60_000, at: [10, 10], name: acc, spr: 3, look: 1, worn: [7], fire: false, blk: [], ...over });
  const open = (token: string): Phone => {
    const phone = new Phone(transport.connect());
    phone.socket.say(encodeHello(token));
    phone.read();
    return phone;
  };
  const join = (acc: string, over: Partial<TokenClaims> = {}): Phone => open(signToken(SECRET, claims(acc, over)));
  /** one tick, after `ms` */
  const tick = (ms = DEFAULT_LIMITS.tickMs): void => {
    clock.ms += ms;
    relay.tick();
  };
  return { relay, transport, clock, calls, claims, open, join, tick };
}
