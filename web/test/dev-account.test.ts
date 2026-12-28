// The developers' area's account script (public issue 727, stage 2): run on a small fake page and a fake fetch, because it is
// plain browser JavaScript pasted into every page. What is asserted: who is signed in changes only text, the notes follow the
// address, sign out and the two-step delete call the right routes, and the source builds no markup and reaches no other origin.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(import.meta.dirname, '../src/components/dev-account.client.js'), 'utf8');

class El {
  hidden: boolean;
  textContent = '';
  lastElementChild: El | null = null;
  readonly attrs: Record<string, string> = {};
  private click: (() => void)[] = [];
  constructor(
    readonly dev: string,
    hidden = false,
  ) {
    this.hidden = hidden;
  }
  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }
  removeAttribute(name: string): void {
    delete this.attrs[name];
  }
  addEventListener(type: string, fn: () => void): void {
    if (type === 'click') this.click.push(fn);
  }
  press(): void {
    for (const fn of this.click) fn();
  }
}

interface Call {
  url: string;
  init?: RequestInit;
}

function page(search: string, me: unknown, opts: { meOk?: boolean; deleteOk?: boolean } = {}) {
  const tabLabel = new El('');
  tabLabel.textContent = 'Sign in';
  const tab = new El('join-tab');
  tab.lastElementChild = tabLabel;
  const els = [
    new El('signin'), new El('soon-google', true), new El('soon-github', true), new El('note-soon', true), new El('note-declined', true),
    new El('note-failed', true), new El('account', true), new El('name'), new El('provider'), new El('signout'), new El('delete'),
    new El('confirm', true), new El('delete-yes'), new El('delete-no'), new El('delete-error', true), new El('who-text'), new El('who-link'), tab,
  ];
  const get = (n: string): El => els.find((e) => e.dev === n)!;
  const calls: Call[] = [];
  const goto: string[] = [];
  const document = {
    querySelectorAll: (sel: string) => {
      const m = /^\[data-dev="([a-z-]+)"\]$/.exec(sel);
      return m ? els.filter((e) => e.dev === m[1]) : [];
    },
  };
  const fetchFake = (url: string, init?: RequestInit): Promise<unknown> => {
    calls.push({ url, init });
    if (url === '/api/dev/me/') return Promise.resolve({ ok: opts.meOk ?? true, json: () => Promise.resolve(me) });
    if (url === '/api/dev/account/') return Promise.resolve({ ok: opts.deleteOk ?? true });
    return Promise.resolve({ ok: true });
  };
  const location = { search, assign: (to: string) => void goto.push(to) };
  const run = async (): Promise<void> => {
    new Function('document', 'fetch', 'location', src)(document, fetchFake, location);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { get, calls, goto, run, tabLabel };
}

describe('the account script', () => {
  it('signed out: says "Opens soon" under each provider that is not open, and only those', async () => {
    const p = page('', { signedIn: false, open: ['github'] });
    await p.run();
    expect(p.get('soon-google').hidden).toBe(false);
    expect(p.get('soon-github').hidden).toBe(true);
    expect(p.get('signin').hidden).toBe(false);
    expect(p.get('account').hidden).toBe(true);
    expect(p.get('who-text').textContent).toBe('');
  });
  it('signed in: the account panel replaces the buttons, with the name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const p = page('', { signedIn: true, name, provider: 'google', open: ['google'] });
    await p.run();
    expect(p.get('account').hidden).toBe(false);
    expect(p.get('signin').hidden).toBe(true);
    // the place that was the sign-in leads to the personal area, in the menu and on the phone's bar
    expect(p.get('who-link').attrs['href']).toBe('/developers/me/');
    expect(p.get('join-tab').attrs['href']).toBe('/developers/me/');
    expect(p.get('name').textContent).toBe(name);
    expect(p.get('provider').textContent).toBe('Google');
    expect(p.get('who-text').textContent).toBe(name);
    expect(p.get('who-link').textContent).toBe('Account');
    expect(p.tabLabel.textContent).toBe('Account');
  });
  it('shows the note the address asks for, and no other', async () => {
    for (const why of ['soon', 'declined', 'failed']) {
      const p = page(`?signin=${why}`, { signedIn: false, open: [] });
      await p.run();
      for (const n of ['soon', 'declined', 'failed']) expect(p.get(`note-${n}`).hidden, `${why} ${n}`).toBe(n !== why);
    }
    const other = page('?signin=<b>', { signedIn: false, open: [] });
    await other.run();
    for (const n of ['soon', 'declined', 'failed']) expect(other.get(`note-${n}`).hidden).toBe(true);
  });
  it('signed in: the bar\'s "Sign in" stops being a door to the sign-in window and leads to the account', async () => {
    const p = page('', { signedIn: true, name: 'A', provider: 'github', open: [] });
    for (const n of ['who-link', 'join-tab']) p.get(n).attrs['data-dev-door'] = '/developers/me/';
    await p.run();
    for (const n of ['who-link', 'join-tab']) expect(p.get(n).attrs, n).toEqual({ href: '/developers/me/' });
  });
  it('signed in: no note about a sign-in that did not happen stays on the page', async () => {
    const p = page('?signin=failed', { signedIn: true, name: 'A', provider: 'github', open: [] });
    await p.run();
    for (const n of ['soon', 'declined', 'failed']) expect(p.get(`note-${n}`).hidden).toBe(true);
  });
  it('keeps the signed-out page when the route does not answer', async () => {
    const p = page('', null, { meOk: false });
    await p.run();
    expect(p.get('account').hidden).toBe(true);
    expect(p.get('signin').hidden).toBe(false);
  });
  it('signs out with a POST and goes back to the landing', async () => {
    const p = page('', { signedIn: true, name: 'A', provider: 'github', open: [] });
    await p.run();
    p.get('signout').press();
    await new Promise((r) => setTimeout(r, 0));
    const call = p.calls.find((c) => c.url === '/api/dev/signout/')!;
    expect(call.init?.method).toBe('POST');
    expect(call.init?.credentials).toBe('same-origin');
    expect(p.goto).toEqual(['/developers/join/']);
  });
  it('deletes the account only after a second press, and says so when it fails', async () => {
    const p = page('', { signedIn: true, name: 'A', provider: 'github', open: [] }, { deleteOk: false });
    await p.run();
    p.get('delete').press();
    expect(p.get('confirm').hidden).toBe(false);
    expect(p.get('delete').hidden).toBe(true);
    expect(p.calls.some((c) => c.url === '/api/dev/account/')).toBe(false);
    p.get('delete-no').press();
    expect(p.get('confirm').hidden).toBe(true);
    expect(p.get('delete').hidden).toBe(false);
    p.get('delete').press();
    p.get('delete-yes').press();
    await new Promise((r) => setTimeout(r, 0));
    const call = p.calls.find((c) => c.url === '/api/dev/account/')!;
    expect(call.init?.method).toBe('POST');
    expect(JSON.parse(String(call.init?.body))).toEqual({ delete: true });
    expect(p.get('delete-error').hidden).toBe(false);
    expect(p.goto).toEqual([]);
  });
  it('leaves the landing after a delete that worked', async () => {
    const p = page('', { signedIn: true, name: 'A', provider: 'github', open: [] });
    await p.run();
    p.get('delete-yes').press();
    await new Promise((r) => setTimeout(r, 0));
    expect(p.goto).toEqual(['/developers/join/']);
  });
  it('builds no markup, runs no string as code and asks only this site', () => {
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|createElement/);
    const asked = [...src.matchAll(/(?:fetch\(|post\()\s*'([^']+)'/g)].map((m) => m[1]!);
    expect(asked.sort()).toEqual(['/api/dev/account/', '/api/dev/me/', '/api/dev/signout/']);
    for (const a of asked) expect(a.startsWith('/') && !a.startsWith('//')).toBe(true);
  });
});
