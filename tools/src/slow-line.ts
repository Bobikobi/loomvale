/**
 * A build served as a player far away gets it: over HTTP/2 like the live site, each answer a fixed wait late, and all of them together no faster than the line. The wait and the rate are
 * kept here in the server and not by the browser's own throttle, which does not reach what a web worker fetches: a sheet that comes by a worker would travel on a fast line and prove nothing.
 *
 * Chrome speaks HTTP/2 over TLS alone, so each start makes a certificate of its own in a folder that is removed again; `flags` lets this browser accept that one key and no other. (With the
 * flag that accepts everything Chrome keeps no answer in its cache, and a file asked for twice would come down twice.)
 *
 * Left out: the first connection's own round trips, and lost packets. They are the same for any two builds.
 */
import { execFileSync } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createSecureServer, type ServerHttp2Stream } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

export interface Line {
  /** ms from the ask to the answer's first byte */
  latency: number;
  /** Mbit/s, for all answers together */
  mbit: number;
}

/** `150,20`: 150 ms and 20 Mbit/s. */
export function parseLine(text: string): Line | undefined {
  const m = /^(\d{1,4}),(\d{1,4}(?:\.\d+)?)$/.exec(text);
  if (!m || Number(m[2]) <= 0) return undefined;
  return { latency: Number(m[1]), mbit: Number(m[2]) };
}

export const lineWords = (l: Line): string => `${l.latency} ms to the first byte, ${l.mbit} Mbit/s for all answers together, HTTP/2, kept by the server`;

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg']);
/** One answer's turn on the line. */
const PIECE = 8_192;
const TICK_MS = 4;

interface Sending {
  stream: ServerHttp2Stream;
  body: Buffer;
  at: number;
}

export interface SlowServer {
  url: string;
  /** what the browser is started with */
  flags: string[];
  close(): Promise<void>;
}

export async function serveSlow(dist: string, line: Line): Promise<SlowServer> {
  const dir = mkdtempSync(join(tmpdir(), 'loomvale-line-'));
  let key: Buffer;
  let cert: Buffer;
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', join(dir, 'key'), '-out', join(dir, 'cert')], { stdio: 'ignore' });
    key = readFileSync(join(dir, 'key'));
    cert = readFileSync(join(dir, 'cert'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const spki = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');

  // the live site sends its text packed; all of it is packed here, before the line's clock runs: packed at the first ask it would hold up every answer
  const packed = new Map<string, Buffer>();
  for (const e of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (e.isFile() && TEXT.has(extname(e.name))) packed.set(join(e.parentPath, e.name), gzipSync(readFileSync(join(e.parentPath, e.name))));
  }
  /** a file's tag, for a browser that has it and asks whether it is still the same */
  const tags = new Map<string, string>();
  const sending: Sending[] = [];
  let clock: ReturnType<typeof setInterval> | undefined;
  let last = 0;
  let room = 0;
  /** Lays on the line what its rate allows since the last turn, a piece of each answer in turn. */
  const turn = (): void => {
    const now = performance.now();
    // a late turn makes up for itself, but a pause is not saved up
    room = Math.min(room + ((now - last) * line.mbit * 1000) / 8, line.mbit * 1000 * 25);
    last = now;
    while (room > 0 && sending.length > 0) {
      const s = sending.shift()!;
      if (s.stream.destroyed) continue;
      const piece = s.body.subarray(s.at, s.at + PIECE);
      s.at += piece.length;
      room -= piece.length;
      if (s.at < s.body.length) {
        s.stream.write(piece);
        sending.push(s);
      } else s.stream.end(piece);
    }
    if (sending.length === 0) {
      clearInterval(clock);
      clock = undefined;
    }
  };

  const server = createSecureServer({ key, cert });
  server.on('stream', (stream, headers) => {
    stream.on('error', () => undefined);
    const path = normalize(decodeURIComponent((headers[':path'] ?? '/').split('?')[0]!)).replace(/^(\.\.[/\\])+/, '');
    let file = join(dist, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    setTimeout(() => {
      if (stream.destroyed) return;
      if (!file.startsWith(dist) || !existsSync(file)) {
        stream.respond({ ':status': 404 });
        stream.end('not found');
        return;
      }
      const ext = extname(file);
      const text = packed.get(file);
      const body = text ?? readFileSync(file);
      let etag = tags.get(file);
      if (!etag) tags.set(file, (etag = `"${createHash('sha1').update(body).digest('base64url')}"`));
      // as vercel.json has it for the live site
      const kept = { etag, 'cache-control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
      if (headers['if-none-match'] === etag) {
        stream.respond({ ':status': 304, ...kept }, { endStream: true });
        return;
      }
      stream.respond({
        ':status': 200,
        'content-type': TYPES[ext] ?? 'application/octet-stream',
        'content-length': body.length,
        ...kept,
        ...(text ? { 'content-encoding': 'gzip' } : {}),
      });
      sending.push({ stream, body, at: 0 });
      if (!clock) {
        last = performance.now();
        room = 0;
        clock = setInterval(turn, TICK_MS);
      }
    }, line.latency);
  });
  const sessions = new Set<{ destroy(): void }>();
  server.on('session', (s) => {
    sessions.add(s);
    s.on('close', () => sessions.delete(s));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const at = server.address();
  return {
    url: `https://127.0.0.1:${typeof at === 'object' && at ? at.port : 0}/`,
    flags: [`--ignore-certificate-errors-spki-list=${spki}`],
    close: () => {
      clearInterval(clock);
      for (const s of sessions) s.destroy();
      return new Promise((ok) => server.close(() => ok()));
    },
  };
}
