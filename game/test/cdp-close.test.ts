/**
 * The e2e driver's `Page.close()` ends the page's tab, not only its socket (public #1608). closing was the socket alone:
 * the phone page's tab stayed open and kept drawing its game beside the desktop page's, on a runner of two cores.
 * No browser here: Chrome's `/json/new` and `/json/close/<id>` and the page's socket are stood in for.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Browser } from '../e2e/cdp';

class FakeSocket {
  static opened: FakeSocket[] = [];
  closed = false;
  private readonly handlers = new Map<string, ((ev: { data?: string }) => void)[]>();
  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
    queueMicrotask(() => this.emit('open', {}));
  }
  addEventListener(type: string, fn: (ev: { data?: string }) => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  /** every command is answered with an empty result, as Chrome answers the set-up calls */
  send(raw: string): void {
    const { id } = JSON.parse(raw) as { id: number };
    queueMicrotask(() => this.emit('message', { data: JSON.stringify({ id, result: {} }) }));
  }
  close(): void {
    this.closed = true;
  }
  private emit(type: string, ev: { data?: string }): void {
    for (const fn of this.handlers.get(type) ?? []) fn(ev);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeSocket.opened = [];
});

function chrome(port: number): { browser: Browser; requests: string[] } {
  const requests: string[] = [];
  let n = 0;
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    if (url.includes('/json/new')) {
      n++;
      return { json: async () => ({ id: `tab-${n}`, webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/tab-${n}` }) };
    }
    return { ok: true };
  });
  const make = Browser as unknown as new (proc: unknown, profile: string, port: number) => Browser;
  return { browser: new make({}, '', port), requests };
}

describe('Page.close', () => {
  test('closes the page tab through Chrome, and the socket', async () => {
    const { browser, requests } = chrome(9333);
    const page = await browser.newPage({ width: 390, height: 844, mobile: true });
    page.close();
    expect(FakeSocket.opened[0]!.closed).toBe(true);
    expect(requests).toContain('http://127.0.0.1:9333/json/close/tab-1');
  });

  test('closes only its own tab: the second page of a run stays open', async () => {
    const { browser, requests } = chrome(9333);
    const first = await browser.newPage({ width: 390, height: 844, mobile: true });
    await browser.newPage({ width: 1440, height: 900, mobile: false });
    first.close();
    expect(requests.filter((u) => u.includes('/json/close/'))).toEqual(['http://127.0.0.1:9333/json/close/tab-1']);
  });

  test('the next page waits until the closed page\'s tab is gone', async () => {
    const { browser, requests } = chrome(9333);
    const first = await browser.newPage({ width: 390, height: 844, mobile: true });
    let release = (): void => undefined;
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/json/close/')) {
        requests.push(url);
        await new Promise<void>((ok) => (release = ok));
        return { ok: true };
      }
      return real(url);
    });
    first.close();
    let opened = false;
    const next = browser.newPage({ width: 1440, height: 900, mobile: false }).then(() => (opened = true));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(opened).toBe(false);
    release();
    await next;
    expect(opened).toBe(true);
  });
});
