import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseArgs } from '../src/feel-record';
import { parseLine, serveSlow, type SlowServer } from '../src/slow-line';

const dist = mkdtempSync(join(tmpdir(), 'slow-line-'));
let server: SlowServer;
const LINE = { latency: 80, mbit: 20 };
/** 200 KB: 80 ms on the line */
const SIZE = 200_000;

beforeAll(async () => {
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<p>hello</p>');
  for (const n of ['a', 'b', 'c']) writeFileSync(join(dist, 'assets', `${n}.png`), Buffer.alloc(SIZE, n));
  server = await serveSlow(dist, LINE);
});
afterAll(async () => {
  await server.close();
  rmSync(dist, { recursive: true, force: true });
});

async function get(paths: string[], ask: Record<string, string> = {}): Promise<{ first: number; end: number; body: Buffer; headers: Record<string, unknown> }[]> {
  const session = connect(server.url, { rejectUnauthorized: false });
  await new Promise((ok) => session.once('connect', ok));
  const from = performance.now();
  const all = await Promise.all(
    paths.map(
      (path) =>
        new Promise<{ first: number; end: number; body: Buffer; headers: Record<string, unknown> }>((ok, fail) => {
          const parts: Buffer[] = [];
          let first = 0;
          let headers: Record<string, unknown> = {};
          const r = session.request({ ':path': path, ...ask });
          r.on('response', (h) => {
            first = performance.now() - from;
            headers = h;
          });
          r.on('data', (d: Buffer) => parts.push(d));
          r.on('end', () => ok({ first, end: performance.now() - from, body: Buffer.concat(parts), headers }));
          r.on('error', fail);
          r.end();
        }),
    ),
  );
  session.close();
  return all;
}

describe('the slow line', () => {
  it('an answer begins after the wait and takes its size over the rate', async () => {
    const [a] = await get(['/assets/a.png']);
    expect(a!.first).toBeGreaterThanOrEqual(LINE.latency - 2);
    expect(a!.end).toBeGreaterThanOrEqual(LINE.latency + 80 - 10);
    expect(a!.body.equals(Buffer.alloc(SIZE, 'a'))).toBe(true);
    expect(a!.headers['cache-control']).toContain('immutable');
  });

  it('answers asked for together wait together and share the one rate, side by side', async () => {
    const all = await get(['/assets/a.png', '/assets/b.png', '/assets/c.png']);
    const ends = all.map((x) => x.end);
    expect(Math.max(...ends)).toBeGreaterThanOrEqual(LINE.latency + 240 - 10);
    // side by side, not one after another: the first to end is near the last
    expect(Math.min(...ends)).toBeGreaterThan(LINE.latency + 160);
  });

  it('the page is packed and asked about again, and what is not there says so', async () => {
    const [page, none] = await get(['/', '/assets/none.png']);
    expect(gunzipSync(page!.body).toString()).toBe('<p>hello</p>');
    expect(page!.headers['cache-control']).toContain('must-revalidate');
    expect(none!.headers[':status']).toBe(404);
  });

  it('a file the browser has already, asked about again, comes as a word and not a second time', async () => {
    const [page] = await get(['/']);
    const [again] = await get(['/'], { 'if-none-match': String(page!.headers['etag']) });
    expect(again!.headers[':status']).toBe(304);
    expect(again!.body.length).toBe(0);
    expect(again!.first).toBeGreaterThanOrEqual(LINE.latency - 2);
    const [other] = await get(['/assets/a.png'], { 'if-none-match': String(page!.headers['etag']) });
    expect(other!.headers[':status']).toBe(200);
  });

  it('is named as a wait and a rate, beside --entry alone', () => {
    expect(parseLine('150,20')).toEqual({ latency: 150, mbit: 20 });
    for (const bad of ['150', '150,0', 'a,b', '-1,20']) expect(parseLine(bad)).toBeUndefined();
    expect(parseArgs(['--entry', '--line', '150,20'])).toMatchObject({ entry: true, line: { latency: 150, mbit: 20 } });
    expect(parseArgs(['--line', '150,20'])).toContain('bad use');
    expect(parseArgs(['--entry', '--line', '150'])).toContain('bad use');
  });
});
