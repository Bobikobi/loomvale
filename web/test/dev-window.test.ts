// The home page's window into the developers' area (the owner, 27.12). The two scripts are plain browser JavaScript and run
// here on a small fake page: what is asserted is that nothing is asked before a press, what a press does signed out, signed
// in and after a stopped sign-in, that focus comes back, and that the waiting button takes one press. The built home page
// is read after `pnpm build` (the `site` step of `pnpm verify`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const read = (path: string): string => readFileSync(join(import.meta.dirname, '..', path), 'utf8');
const windowSrc = read('src/components/dev-window.client.js');
const signinSrc = read('src/components/dev-signin.client.js');

type Listener = (e: Record<string, unknown>) => void;

class El {
  hidden = true;
  textContent = '';
  focused = 0;
  readonly attrs: Record<string, string> = {};
  private on: Record<string, Listener[]> = {};
  child: El | null = null;
  click: () => unknown = () => undefined;
  row: { id: string } | null = null;
  closest(_sel: string): { id: string } | null {
    return this.row;
  }
  addEventListener(type: string, fn: Listener): void {
    (this.on[type] ??= []).push(fn);
  }
  /** fire an event; the answer says whether a listener kept the browser from following the link */
  fire(type: string, e: Record<string, unknown> = {}): boolean {
    let prevented = false;
    for (const fn of this.on[type] ?? []) fn({ button: 0, target: this, preventDefault: () => (prevented = true), ...e });
    return prevented;
  }
  setAttribute(name: string, value: string): void {
    this.attrs[name] = value;
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
  removeAttribute(name: string): void {
    delete this.attrs[name];
  }
  focus(): void {
    this.focused += 1;
  }
  querySelector(_sel: string): El | null {
    return this.child;
  }
}

/** a door as the pages write it: `data-dev-door` holds where a signed-in reader goes, empty on the home page and on an item */
const door = (to = '', row?: string): El => {
  const a = new El();
  a.attrs['data-dev-door'] = to;
  if (row) a.row = { id: row };
  return a;
};

class Win extends El {
  signs = ['google', 'github'].map((p) => {
    const a = new El();
    a.attrs['href'] = `/api/dev/auth/${p}/start/?next=/developers/&from=area`;
    return a;
  });
  querySelectorAll(_sel: string): El[] {
    return this.signs;
  }
  open = false;
  readonly parts: Record<string, El> = {};
  readonly close_ = new El();
  showModal(): void {
    this.open = true;
  }
  close(): void {
    this.open = false;
    this.fire('close');
  }
  getBoundingClientRect() {
    return { left: 100, right: 500, top: 100, bottom: 500 };
  }
  override querySelector(sel: string): El | null {
    if (sel === '[data-dev-close]') return this.close_;
    const m = /^\[data-dev="([a-z-]+)"\]$/.exec(sel);
    return m ? (this.parts[m[1]!] ??= new El()) : null;
  }
}

async function page(opts: { me?: unknown; meFails?: boolean; search?: string; area?: boolean; doors?: El[] } = {}) {
  const win = new Win();
  if (opts.area) win.attrs['data-from'] = 'area';
  const doors = opts.doors ?? [door(), door()];
  const asked: string[] = [];
  const gone: string[] = [];
  const replaced: string[] = [];
  const document = {
    querySelector: (sel: string) => (sel === '[data-dev-window]' ? win : null),
    querySelectorAll: (sel: string) => (sel === '[data-dev-door]' ? doors : []),
  };
  const fetchFake = (url: string): Promise<unknown> => {
    asked.push(url);
    return opts.meFails ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: true, json: () => Promise.resolve(opts.me ?? { signedIn: false, open: ['google', 'github'] }) });
  };
  const location = { search: opts.search ?? '', pathname: opts.area ? '/developers/' : '/', hash: '', assign: (to: string) => gone.push(to) };
  const history = { replaceState: (_s: unknown, _t: string, to: string) => replaced.push(to) };
  new Function('document', 'fetch', 'URLSearchParams', 'location', 'history', 'AbortSignal', windowSrc)(document, fetchFake, URLSearchParams, location, history, AbortSignal);
  const settle = async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    if (!vi.isFakeTimers()) await new Promise((r) => setTimeout(r, 0));
  };
  return { win, doors, asked, gone, replaced, settle };
}

describe("the home page's developers window", () => {
  it('asks nothing and opens nothing when the page loads', async () => {
    const p = await page();
    await p.settle();
    expect(p.asked).toEqual([]);
    expect(p.win.open).toBe(false);
  });

  it('opens signed out, from either door, after one question', async () => {
    for (const n of [0, 1]) {
      const p = await page();
      expect(p.doors[n]!.fire('click')).toBe(true);
      expect(p.doors[n]!.attrs['aria-busy']).toBe('true');
      // a second press while it is asking does nothing
      p.doors[n]!.fire('click');
      await p.settle();
      expect(p.asked).toEqual(['/api/dev/me/']);
      expect(p.win.open).toBe(true);
      expect(p.doors[n]!.attrs['aria-busy']).toBeUndefined();
      expect(p.gone).toEqual([]);
    }
  });

  it('goes straight to the area when signed in', async () => {
    const p = await page({ me: { signedIn: true, name: 'x', open: [] } });
    p.doors[0]!.fire('click');
    await p.settle();
    expect(p.gone).toEqual(['/developers/']);
    expect(p.win.open).toBe(false);
  });

  it('opens all the same when the question gets no answer', async () => {
    const p = await page({ meFails: true });
    p.doors[0]!.fire('click');
    await p.settle();
    expect(p.win.open).toBe(true);
  });

  it('says which provider is not open yet', async () => {
    const p = await page({ me: { signedIn: false, open: ['github'] } });
    p.doors[0]!.fire('click');
    await p.settle();
    expect(p.win.parts['soon-google']!.hidden).toBe(false);
    expect(p.win.parts['soon-github']).toBeUndefined();
  });

  it('comes back open with the reason after a sign-in that stopped or failed, and still asks nothing', async () => {
    for (const why of ['soon', 'declined', 'failed']) {
      const p = await page({ search: `?signin=${why}` });
      await p.settle();
      expect(p.win.open, why).toBe(true);
      expect(p.win.parts[`note-${why}`]!.hidden, why).toBe(false);
      expect(p.replaced).toEqual(['/']);
      expect(p.asked).toEqual([]);
    }
    const kept = await page({ search: '?ref=x&signin=declined' });
    expect(kept.replaced).toEqual(['/?ref=x']);
    const other = await page({ search: '?signin=yes' });
    expect(other.win.open).toBe(false);
  });

  it('closes by its button and by a press outside, not inside, and gives focus back to the door pressed', async () => {
    const p = await page();
    p.doors[1]!.fire('click');
    await p.settle();
    const press = (from: number, to: number, target?: El) => {
      p.win.fire('pointerdown', { clientX: from, clientY: from, ...(target ? { target } : {}) });
      p.win.fire('click', { clientX: to, clientY: to, ...(target ? { target } : {}) });
    };
    press(200, 200);
    expect(p.win.open).toBe(true);
    press(20, 20, new El());
    expect(p.win.open, 'a press whose target is inside (a keyboard press reports the point 0,0)').toBe(true);
    press(200, 20);
    expect(p.win.open, 'a selection dragged out of the window').toBe(true);
    press(20, 20);
    expect(p.win.open).toBe(false);
    expect(p.doors[1]!.focused).toBe(1);
    p.doors[0]!.fire('click');
    await p.settle();
    p.win.close_.fire('click');
    expect(p.win.open).toBe(false);
    expect(p.doors[0]!.focused).toBe(1);
  });

  it('leaves a press for a new tab to the browser', async () => {
    const p = await page();
    expect(p.doors[0]!.fire('click', { ctrlKey: true })).toBe(false);
    expect(p.doors[0]!.fire('click', { button: 1 })).toBe(false);
    await p.settle();
    expect(p.asked).toEqual([]);
  });
});

describe('a press in the area that needs an account', () => {
  it('opens the window signed out, and both sign-ins come back to the row that was pressed', async () => {
    const p = await page({ area: true, doors: [door('', 'i-pr-12'), door('/developers/me/')] });
    expect(p.doors[0]!.fire('click')).toBe(true);
    await p.settle();
    expect(p.win.open).toBe(true);
    expect(p.win.signs.map((a) => a.attrs['href'])).toEqual([
      '/api/dev/auth/google/start/?next=%2Fdevelopers%2F%23i-pr-12&from=area',
      '/api/dev/auth/github/start/?next=%2Fdevelopers%2F%23i-pr-12&from=area',
    ]);
    p.win.close();
    p.doors[1]!.fire('click');
    await p.settle();
    expect(p.win.signs[0]!.attrs['href']).toBe('/api/dev/auth/google/start/?next=%2Fdevelopers%2Fme%2F&from=area');
  });

  it('leaves the reader on the item when already signed in, and takes "Sign in" to the account', async () => {
    const p = await page({ area: true, me: { signedIn: true, open: [] }, doors: [door('', 'i-pr-12'), door('/developers/me/')] });
    p.doors[0]!.fire('click');
    await p.settle();
    expect(p.gone).toEqual([]);
    p.doors[1]!.fire('click');
    await p.settle();
    expect(p.gone).toEqual(['/developers/me/']);
    expect(p.win.open).toBe(false);
  });

  it('presses the control again once the page has made it a button, when pressed too early', async () => {
    vi.useFakeTimers();
    try {
      const early = door('', 'i-pr-3');
      let again = 0;
      early.click = () => (again += 1);
      const p = await page({ area: true, me: { signedIn: true, open: [] }, doors: [early] });
      early.fire('click');
      await vi.advanceTimersByTimeAsync(300);
      expect(again).toBe(0);
      early.attrs['role'] = 'button';
      await vi.advanceTimersByTimeAsync(300);
      expect(again).toBe(1);
      expect(p.win.open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps out of the way of a press the page already answers: a button, a link to the account, a task someone holds', async () => {
    const button = door('', 'i-pr-1');
    button.attrs['role'] = 'button';
    const account = new El();
    const held = door('', 'i-pr-2');
    held.attrs['aria-disabled'] = 'true';
    const p = await page({ area: true, doors: [button, account, held] });
    expect(button.fire('click')).toBe(false);
    expect(account.fire('click')).toBe(false);
    expect(held.fire('click'), 'it does not lead to the landing').toBe(true);
    await p.settle();
    expect(p.asked).toEqual([]);
    expect(p.win.open).toBe(false);
  });
});

describe('the waiting sign-in button', () => {
  function buttons() {
    const list = ['Google', 'GitHub'].map((name) => {
      const a = new El();
      a.attrs['data-sign'] = name;
      a.child = new El();
      a.child.textContent = `Continue with ${name}`;
      return a;
    });
    const back = new El();
    new Function('document', 'window', 'setTimeout', 'clearTimeout', signinSrc)({ querySelectorAll: () => list }, back, setTimeout, clearTimeout);
    return { list, back };
  }

  it('says where it is going, takes one press, and rests again when the page comes back or never arrives', () => {
    vi.useFakeTimers();
    try {
      const { list, back } = buttons();
      expect(list[0]!.fire('click')).toBe(false);
      expect(list[0]!.child!.textContent).toBe('Opening Google...');
      expect(list[0]!.attrs['aria-disabled']).toBe('true');
      expect(list[0]!.fire('click')).toBe(true);
      expect(list[1]!.fire('click')).toBe(true);
      expect(list[1]!.child!.textContent).toBe('Continue with GitHub');
      back.fire('pageshow');
      expect(list[0]!.child!.textContent).toBe('Continue with Google');
      expect(list[0]!.attrs['aria-disabled']).toBeUndefined();
      list[1]!.fire('click');
      expect(list[1]!.child!.textContent).toBe('Opening GitHub...');
      vi.advanceTimersByTime(12000);
      expect(list[1]!.child!.textContent).toBe('Continue with GitHub');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves a press for a new tab alone', () => {
    const { list } = buttons();
    expect(list[0]!.fire('click', { metaKey: true })).toBe(false);
    expect(list[0]!.child!.textContent).toBe('Continue with Google');
  });
});

describe('the built home page', () => {
  const home = () => read('dist/index.html');

  it('has both doors as plain links to the landing, marked for the window', () => {
    expect(home()).toMatch(/<a class="ka-btn line" href="\/developers\/join\/" data-dev-door[^>]*>Build a place<\/a>/);
    expect(home()).toMatch(/<a class="btn primary" href="\/developers\/join\/" data-dev-door[^>]*>Developer area<\/a>/);
    expect(home().match(/data-dev-door/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it('holds one closed window with both sign-ins coming back to it, and a way to look first', () => {
    const win = /<dialog\b[^>]*data-dev-window[^>]*>[\s\S]*?<\/dialog>/.exec(home())![0];
    expect(win.slice(0, win.indexOf('>'))).not.toMatch(/\sopen\b/);
    for (const p of ['google', 'github']) expect(win).toMatch(new RegExp(`href="/api/dev/auth/${p}/start/\\?next=/developers/(&|&amp;|&#38;)from=home"`));
    expect(win).toContain('href="/developers/"');
    expect(win).toContain('Look around first');
  });

  it('leads there from the top bar, and names no other origin for the buttons', () => {
    expect(home()).toMatch(/<a href="\/developers\/"[^>]*>Developers<\/a>/);
    expect(home()).not.toMatch(/(?:src|srcset)="https?:\/\/[^"]*(?:google|github)/i);
    expect(home()).toContain('<span class="sign-mark g" aria-hidden="true">');
  });
});
