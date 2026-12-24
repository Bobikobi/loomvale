/**
 * A small page for tests that open the game's real windows: an element tree with classes, focus, bubbling clicks and keys, and nothing
 * drawn. It reads the selectors the windows use (tag, .class, [attribute], and lists of them), one compound at a time.
 */
import type { Bundle } from '@game/kernel';
import { vi } from 'vitest';
import { app } from '../../src/app';
import { Controls } from '../../src/input';
import { Session } from '../../src/session';
import { UI } from '../../src/ui/ui';

/** A node and all that holds it, from the inside out. */
function upFrom(node: PageNode | null): PageNode[] {
  return node ? [node, ...upFrom(node.parentNode)] : [];
}

export class PageNode {
  children: PageNode[] = [];
  parentNode: PageNode | null = null;
  private handlers: { name: string; fn: (e: Event) => void }[] = [];
  constructor(private ownText = '') {}
  get textContent(): string { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  set textContent(text: string) { for (const c of [...this.children]) c.remove(); this.ownText = text ?? ''; }
  append(...nodes: (PageNode | string)[]): void {
    for (const n of nodes) {
      const node = typeof n === 'string' ? new PageNode(n) : n;
      node.remove();
      node.parentNode = this;
      this.children.push(node);
    }
  }
  before(node: PageNode): void {
    const into = this.parentNode;
    if (!into) return;
    node.remove();
    node.parentNode = into;
    into.children.splice(into.children.indexOf(this), 0, node);
  }
  prepend(node: PageNode): void { node.remove(); node.parentNode = this; this.children.unshift(node); }
  replaceChildren(...nodes: (PageNode | string)[]): void { for (const c of [...this.children]) c.remove(); this.append(...nodes); }
  remove(): void {
    const from = this.parentNode;
    if (!from) return;
    from.children.splice(from.children.indexOf(this), 1);
    this.parentNode = null;
  }
  contains(other: PageNode | null): boolean {
    return upFrom(other).includes(this);
  }
  addEventListener(name: string, fn: (e: Event) => void): void { this.handlers.push({ name, fn }); }
  removeEventListener(name: string, fn: (e: Event) => void): void { this.handlers = this.handlers.filter((x) => x.name !== name || x.fn !== fn); }
  /** Runs the listeners from here to the top, on the way as it stood when the event began (as a browser does). */
  fire(name: string, more: Record<string, unknown> = {}): void {
    let stopped = false;
    const event = { type: name, target: this, currentTarget: this as PageNode, preventDefault() {}, stopPropagation() { stopped = true; }, ...more };
    for (const n of upFrom(this)) {
      event.currentTarget = n;
      for (const { name: is, fn } of [...n.handlers]) if (is === name) fn(event as unknown as Event);
      if (stopped) return;
    }
  }
}

export class PageElement extends PageNode {
  readonly tagName: string;
  attributes: Record<string, string> = {};
  className = '';
  value = '';
  get defaultValue(): string { return this.attributes.value ?? ''; }
  get type(): string { return this.attributes.type ?? 'text'; }
  scrollTop = 0;
  innerHTML = '';
  offsetWidth = 0;
  offsetHeight = 0;
  clientWidth = 0;
  clientHeight = 0;
  style: Record<string, unknown> = { setProperty() {}, removeProperty() {} };
  dataset: Record<string, string> = {};
  constructor(tag: string) { super(); this.tagName = tag.toUpperCase(); }
  get hidden(): boolean { return 'hidden' in this.attributes; }
  set hidden(on: boolean) { if (on) this.attributes.hidden = ''; else delete this.attributes.hidden; }
  get disabled(): boolean { return 'disabled' in this.attributes; }
  set disabled(on: boolean) { if (on) this.attributes.disabled = ''; else delete this.attributes.disabled; }
  get checked(): boolean { return 'checked' in this.attributes; }
  set checked(on: boolean) { if (on) this.attributes.checked = ''; else delete this.attributes.checked; }
  get isConnected(): boolean { return page.body.contains(this); }
  get childElementCount(): number { return this.children.filter((c) => c instanceof PageElement).length; }
  get firstElementChild(): PageElement | null { return (this.children.find((c) => c instanceof PageElement) as PageElement) ?? null; }
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    add: (...names: string[]) => { for (const n of names) if (!this.classList.contains(n)) this.className = `${this.className} ${n}`.trim(); },
    remove: (...names: string[]) => { this.className = this.className.split(' ').filter((x) => !names.includes(x)).join(' '); },
    toggle: (name: string, on = !this.classList.contains(name)) => { if (on) this.classList.add(name); else this.classList.remove(name); return on; },
  };
  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
    if (name === 'value') this.value = value;
    if (name === 'type' && ['checkbox', 'radio'].includes(value) && !('value' in this.attributes)) this.value = 'on'; // as a browser answers
    if (name === 'class') this.className = value;
    if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-(.)/g, (_, c: string) => c.toUpperCase())] = value;
  }
  getAttribute(name: string): string | null { return this.attributes[name] ?? null; }
  removeAttribute(name: string): void { delete this.attributes[name]; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }; }
  setPointerCapture(): void {}
  scrollIntoView(): void {}
  select(): void {}
  animate() { return { onfinish: null }; }
  focus(): void { page.activeElement = this; }
  blur(): void { if (page.activeElement === this) page.activeElement = page.body; }
  click(): void { if (!this.disabled) this.fire('click'); }
  all(): PageElement[] { return this.children.flatMap((c) => (c instanceof PageElement ? [c, ...c.all()] : [])); }
  matches(selector: string): boolean {
    return selector.split(',').some((one) => {
      const whole = one.trim().split(/[\s>]+/).at(-1)!;
      const last = whole.replace(/:not\(\[[\w-]+\]\)/g, '');
      if ([...whole.matchAll(/:not\(\[([\w-]+)\]\)/g)].some((m) => m[1]! in this.attributes)) return false;
      const tag = /^[a-z][\w-]*/i.exec(last)?.[0];
      return (!tag || this.tagName === tag.toUpperCase())
        && [...last.matchAll(/\.([\w-]+)/g)].every((m) => this.classList.contains(m[1]!))
        && [...last.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)].every((m) => m[1]! in this.attributes && (m[2] === undefined || this.attributes[m[1]!] === m[2]));
    });
  }
  closest(selector: string): PageElement | null {
    return upFrom(this).find((n): n is PageElement => n instanceof PageElement && n.matches(selector)) ?? null;
  }
  querySelectorAll(selector: string): PageElement[] { return this.all().filter((e) => e.matches(selector)); }
  querySelector(selector: string): PageElement | null { return this.querySelectorAll(selector)[0] ?? null; }
}

/** The page of the test under way. */
export let page: {
  body: PageElement;
  root: PageElement;
  win: EventTarget & Record<string, unknown>;
  doc: EventTarget & { hidden: boolean };
  storage: Map<string, string>;
  activeElement: PageElement;
  /** a key as the browser sends it, repeats of a held one too; a keydown nobody kept from it clicks the button, link or summary in focus */
  key: (code: string, type?: 'keydown' | 'keyup', repeat?: boolean) => boolean;
  buttons: () => string[];
  press: (label: string) => void;
};

/** Lays the page out as globals. `vi.unstubAllGlobals()` takes it away. */
export function openPage(): typeof page {
  const body = new PageElement('body');
  const root = new PageElement('div');
  root.setAttribute('id', 'ui');
  body.append(root);
  const storage = new Map<string, string>();
  const location = { pathname: '/', search: '', hash: '', href: 'http://test/', assign: vi.fn(), reload: vi.fn() };
  const win = Object.assign(new EventTarget(), {
    innerWidth: 844, innerHeight: 390, location, screen: {},
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a), clearTimeout: (t: number) => clearTimeout(t),
    setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a), clearInterval: (t: number) => clearInterval(t),
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    history: { replaceState: (_state: unknown, _title: string, url: string) => { location.hash = new URL(url, 'http://test/').hash; } },
  });
  const find = (selector: string) => {
    // `#ui > .layer` and `#ui > .title-screen`: the root's own children, as input.ts asks for the top window
    if (selector.startsWith('#ui > ')) return root.children.filter((c) => c instanceof PageElement && c.matches(selector.slice(6))) as PageElement[];
    return body.querySelectorAll(selector);
  };
  const doc = Object.assign(new EventTarget(), {
    hidden: false, body, documentElement: new PageElement('html'), fullscreenElement: null,
    createElement: (tag: string) => new PageElement(tag),
    createTextNode: (text: string) => new PageNode(text),
    querySelectorAll: find,
    querySelector: (selector: string) => find(selector)[0] ?? null,
    getElementById: () => root,
  });
  Object.defineProperty(doc, 'activeElement', { get: () => page.activeElement });
  page = {
    body, root, win: win as unknown as typeof page.win, doc, storage, activeElement: body,
    key(code, type = 'keydown', repeat = false) {
      const event = Object.assign(new Event(type, { cancelable: true }), { code, key: code, repeat });
      const at = page.activeElement;
      Object.defineProperty(event, 'target', { value: at });
      win.dispatchEvent(event);
      const own = at.tagName === 'A' ? code === 'Enter' : ['BUTTON', 'SUMMARY'].includes(at.tagName) && (code === 'Enter' || code === 'Space');
      if (type === 'keydown' && own && !event.defaultPrevented) at.click();
      return event.defaultPrevented;
    },
    buttons: () => root.querySelectorAll('button').filter((b) => !b.hidden).map((b) => b.textContent),
    press(label) {
      const b = root.querySelectorAll('button').findLast((x) => x.textContent === label);
      if (!b) throw new Error(`no button "${label}" among ${page.buttons().join(' | ')}`);
      b.click();
    },
  };
  vi.stubGlobal('Node', PageNode);
  vi.stubGlobal('HTMLElement', PageElement);
  vi.stubGlobal('Element', PageElement);
  vi.stubGlobal('Image', class { decode() { return Promise.resolve(); } addEventListener() {} });
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', win.location);
  vi.stubGlobal('matchMedia', win.matchMedia);
  vi.stubGlobal('innerWidth', win.innerWidth);
  vi.stubGlobal('innerHeight', win.innerHeight);
  vi.stubGlobal('getComputedStyle', () => ({ position: 'static' }));
  vi.stubGlobal('requestAnimationFrame', (fn: (t: number) => void) => setTimeout(() => fn(performance.now()), 16));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k),
  });
  return page;
}

/** The real UI on the page, with a game under way unless `playing` is false. */
export function openGame(bundle: Bundle, playing = true): { ui: UI; session: Session } {
  app.bundle = bundle;
  app.controls = new Controls('standard');
  delete app.world;
  delete app.session;
  const ui = new UI(page.root as unknown as HTMLElement);
  app.ui = ui;
  app.controls.onButton((b) => ui.handle(b));
  app.controls.onButtonUp((b) => ui.handleUp(b));
  const session = Session.fresh(bundle, 0);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  if (playing) {
    ui.worldReady();
    ui.begin(session);
  }
  return { ui, session };
}
