/**
 * A recorder given a build folder that is not there says so at once. It used to serve 404, and the browser waited minutes for a title that never drew:
 * four recording tries were lost to one wrong path. No browser here: the page's socket is stood in for.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Browser } from '../../game/e2e/cdp';
import { serve } from '../../game/e2e/frame-probe';
import { main as record } from '../src/feel-record';
import { main as split } from '../src/feel-split';
import { main as compare } from '../src/pixel-compare';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'recorder-build-'));
  mkdirSync(join(dir, 'empty'));
  mkdirSync(join(dir, 'built'));
  writeFileSync(join(dir, 'built', 'index.html'), '<title>x</title>');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the server the recorders share', () => {
  it('refuses a folder that is not there and one with no page, naming the path', async () => {
    await expect(serve(join(dir, 'gone'))).rejects.toThrow(`no index.html in the build folder ${join(dir, 'gone')} (there is no such folder)`);
    await expect(serve(join(dir, 'empty'))).rejects.toThrow(`no index.html in the build folder ${join(dir, 'empty')}`);
  });
  it('serves a build', async () => {
    const { server, url } = await serve(join(dir, 'built'));
    expect((await fetch(url)).status).toBe(200);
    server.close();
  });
});

describe('the recorders', () => {
  it.each([
    ['feel:record', record, ['--dist', 'GONE', '--out', 'OUT/log.json']],
    ['feel:split', split, ['--dist', 'GONE', '--out', 'OUT']],
    ['pixel:compare, side a', compare, ['--a', 'GONE', '--b', 'BUILT', '--out', 'OUT']],
    ['pixel:compare, side b', compare, ['--a', 'BUILT', '--b', 'GONE', '--out', 'OUT']],
  ] as const)('%s ends with exit 2 and writes nothing', async (_name, main, args) => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const at = { GONE: join(dir, 'gone'), BUILT: join(dir, 'built'), OUT: join(dir, 'out') };
    expect(await main(args.map((a) => a.replace(/GONE|BUILT|OUT/, (k) => at[k as keyof typeof at])))).toBe(2);
    expect(said.mock.calls.flat().join('\n')).toContain(at.GONE);
    expect(existsSync(at.OUT)).toBe(false);
  });
});

describe('Page.goto', () => {
  /** A page whose document was answered with `status`; it draws nothing, as an error page does. */
  const pageAt = async (status: number) => {
    class Socket {
      private readonly on: ((e: { data: string }) => void)[] = [];
      addEventListener(type: string, fn: (e: { data: string }) => void): void {
        if (type === 'message') this.on.push(fn);
        if (type === 'open') queueMicrotask(() => fn({ data: '' }));
      }
      send(raw: string): void {
        const { id, method, params } = JSON.parse(raw) as { id: number; method: string; params?: { expression?: string } };
        const say = (m: unknown): void => queueMicrotask(() => this.on.forEach((fn) => fn({ data: JSON.stringify(m) })));
        const value = params?.expression?.includes('responseStatus') ? status : true;
        say({ id, result: method === 'Runtime.evaluate' ? { result: { value } } : {} });
        if (method === 'Page.navigate') say({ method: 'Page.loadEventFired', params: {} });
      }
      close(): void {}
    }
    vi.stubGlobal('WebSocket', Socket);
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ id: 't', webSocketDebuggerUrl: 'ws://127.0.0.1:1/t' }) }));
    const make = Browser as unknown as new (proc: unknown, profile: string, port: number) => Browser;
    return new make({}, '', 1).newPage({ width: 800, height: 600, mobile: false });
  };
  it('stops on a 404, naming the address', async () => {
    await expect((await pageAt(404)).goto('http://127.0.0.1:1/?debug')).rejects.toThrow(/answered 404 for http:\/\/127\.0\.0\.1:1\/\?debug/);
  });
  it('goes on with a page, and with a login page that answers 401', async () => {
    await (await pageAt(200)).goto('http://127.0.0.1:1/');
    await (await pageAt(401)).goto('http://127.0.0.1:1/');
  });
});
