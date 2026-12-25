/**
 * What the relay is started with, and the numbers it runs by. It is OFF by default: without `RELAY=on` it refuses
 * to start, and nothing in the repository sets that variable (relay/test/off.test.ts).
 */

/** The limits, none of them measured yet: each is a value to start with (docs/design/PRESENCE.md section 8). */
export interface Limits {
  /** a frame of events is built this often */
  tickMs: number;
  /** messages a socket may send a second, and how many at once, before it is dropped */
  inboundPerSecond: number;
  inboundBurst: number;
  /** joins admitted a second, and how many at once: after a restart everyone comes back together */
  joinsPerSecond: number;
  joinBurst: number;
  maxPlayers: number;
  /** sockets that have not yet shown a token, and how long one may take */
  maxPending: number;
  helloDeadlineMs: number;
  /** bytes waiting in a socket past which frames are dropped, and how long it may stay behind */
  queueLimitBytes: number;
  staleCloseMs: number;
  /** a walker on a straight line is told again every this many tiles, so a viewer's guess cannot drift far */
  refreshTiles: number;
  /** a walker that has reported nothing for this long has stopped */
  idleStopMs: number;
  /** a player's accepted reports go to the API this often, or sooner at this many */
  batchMs: number;
  batchMax: number;
  /** the longest life a token may claim */
  maxTokenMs: number;
}

export const DEFAULT_LIMITS: Limits = {
  tickMs: 100,
  inboundPerSecond: 20,
  inboundBurst: 40,
  joinsPerSecond: 50,
  joinBurst: 100,
  maxPlayers: 1000,
  maxPending: 500,
  helloDeadlineMs: 5000,
  queueLimitBytes: 64 * 1024,
  staleCloseMs: 30_000,
  refreshTiles: 8,
  idleStopMs: 1500,
  batchMs: 2000,
  batchMax: 32,
  maxTokenMs: 600_000,
};

/** A refusal to start: main.ts prints it and exits non-zero, before anything listens. */
export class RelayBootError extends Error {}

export interface RelayEnv {
  world: string;
  tokenSecret: string;
  internalSecret: string;
  port: number;
  internalPort: number;
  internalHost: string;
  apiUrl: string;
  bundlePath: string;
  /** the pages whose sockets are taken: `https://host[:port]`, as a browser names itself */
  origins: string[];
}

const SECRET_CHARS = 32;

export function configFromEnv(env: Record<string, string | undefined>): RelayEnv {
  if (env.RELAY !== 'on') throw new RelayBootError('the relay is off: it starts only with RELAY=on');
  const need = (name: string): string => {
    const value = env[name];
    if (!value) throw new RelayBootError(`${name} is not set`);
    return value;
  };
  const secret = (name: string): string => {
    const value = need(name);
    if (value.length < SECRET_CHARS) throw new RelayBootError(`${name} must be at least ${SECRET_CHARS} characters`);
    return value;
  };
  const port = (name: string, fallback: number): number => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isSafeInteger(value) || value < 0 || value > 65535) throw new RelayBootError(`${name} is not a port`);
    return value;
  };
  const tokenSecret = secret('RELAY_TOKEN_SECRET');
  const internalSecret = secret('RELAY_INTERNAL_SECRET');
  if (tokenSecret === internalSecret) throw new RelayBootError('RELAY_TOKEN_SECRET and RELAY_INTERNAL_SECRET must differ');
  const origins = need('RELAY_ORIGINS').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length === 0) throw new RelayBootError('RELAY_ORIGINS names no origin');
  return {
    world: need('RELAY_WORLD'),
    tokenSecret,
    internalSecret,
    port: port('RELAY_PORT', 8090),
    internalPort: port('RELAY_INTERNAL_PORT', 8091),
    internalHost: env.RELAY_INTERNAL_HOST ?? '127.0.0.1',
    apiUrl: need('RELAY_API_URL'),
    bundlePath: need('BUNDLE'),
    origins,
  };
}
