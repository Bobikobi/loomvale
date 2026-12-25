import { type Bundle, isSafe } from '@game/kernel';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Controls } from '../src/input';
import { Session } from '../src/session';
import { lanternNight } from '../src/text';
import { UI } from '../src/ui/ui';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

// A small DOM like the settings window tests use, with the element tree and event handlers kept intact.
class MiniNode extends EventTarget {
  children: MiniNode[] = [];
  parent?: MiniNode;
  constructor(private ownText = '') { super(); }
  get textContent(): string { return this.ownText + this.children.map((node) => node.textContent).join(''); }
  set textContent(text: string) { this.ownText = text; this.replaceChildren(); }
  append(...nodes: (MiniNode | string)[]): void {
    for (const child of nodes) {
      const node = typeof child === 'string' ? new MiniNode(child) : child;
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: (MiniNode | string)[]): void {
    for (const node of [...this.children]) node.remove();
    this.append(...nodes);
  }
  remove(): void {
    const parent = this.parent;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  elements(): MiniElement[] {
    return this.children.flatMap((node) => node instanceof MiniElement ? [node, ...node.elements()] : node.elements());
  }
}

class MiniElement extends MiniNode {
  className = '';
  style = {};
  dataset = {};
  attributes: Record<string, string> = {};
  get hidden(): boolean { return 'hidden' in this.attributes; }
  set hidden(value: boolean) { if (value) this.setAttribute('hidden', ''); else delete this.attributes.hidden; }
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    add: (name: string) => { if (!this.classList.contains(name)) this.className = `${this.className} ${name}`.trim(); },
    remove: (name: string) => { this.className = this.className.split(' ').filter((part) => part !== name).join(' '); },
    toggle: (name: string, on: boolean) => { if (on) this.classList.add(name); else this.classList.remove(name); },
  };
  setAttribute(name: string, value: string): void { this.attributes[name] = value; }
  querySelector(selector: string): MiniElement | undefined {
    const classes = selector.match(/\.[\w-]+/g) ?? [];
    return this.elements().find((el) => classes.every((name) => el.classList.contains(name.slice(1))));
  }
  focus(): void {}
  click(): void { this.dispatchEvent(new Event('click')); }
}

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });

afterEach(() => {
  delete app.session;
  delete app.world;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A started session at midnight on a tile outside every safe place. */
function nightSession(): Session {
  const session = Session.fresh(bundle, 0);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  session.tick = Math.floor(bundle.params.day_length_ms / 2);
  const { width, height } = bundle.map as unknown as { width: number; height: number };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSafe(bundle, session.state, [x, y], session.tick)) {
        session.pos = [x, y];
        return session;
      }
    }
  }
  throw new Error('no tile outside the safe places');
}

/** The UI on the small DOM, with a world that counts the torch being lit. */
async function mountUi(): Promise<{ ui: UI; lit: ReturnType<typeof vi.fn> }> {
  vi.useFakeTimers();
  const root = new MiniElement();
  const body = new MiniElement();
  const win = Object.assign(new EventTarget(), { innerHeight: 900, setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('HTMLElement', MiniElement);
  vi.stubGlobal('window', win);
  vi.stubGlobal('getComputedStyle', () => ({ position: 'static' }));
  vi.stubGlobal('document', { body, createElement: () => new MiniElement(), createTextNode: (text: string) => new MiniNode(text) });
  app.bundle = bundle;
  app.controls = new Controls('standard');
  const lit = vi.fn();
  app.world = { bind: () => {}, lightLantern: lit, dropWork: () => {}, screenOf: () => ({ x: 0, y: 0 }) } as never;
  const ui = new UI(root as unknown as HTMLElement);
  ui.worldReady();
  await Promise.resolve();
  return { ui, lit };
}

it('a second session on the same night lights the torch again, and no box opens', async () => {
  const { ui, lit } = await mountUi();
  const first = nightSession();
  expect(lanternNight(bundle, first.state, first.pos, first.tick)).toBeDefined();
  ui.begin(first);
  ui.renderHud();
  expect(ui.blocking).toBe(false);
  expect(lit).toHaveBeenCalledTimes(1);

  // the page stays open: a second session starts on the same night
  const second = nightSession();
  ui.begin(second);
  ui.renderHud();
  expect(ui.blocking).toBe(false);
  expect(lit).toHaveBeenCalledTimes(2);
});

it('dark coming over a walk never holds the feet: nothing opens from 19:59 past 20:00, and the torch is lit once', async () => {
  const { ui, lit } = await mountUi();
  const session = nightSession();
  // tick 0 of a day is noon (the helper above puts midnight half a day on)
  const hour = bundle.params.day_length_ms / 24;
  session.tick = Math.floor(hour * 8 - hour / 60);
  expect(lanternNight(bundle, session.state, session.pos, session.tick)).toBeUndefined();
  ui.begin(session);
  for (let i = 0; i < 120; i++) {
    session.tick += Math.ceil(hour / 60 / 30);
    ui.renderHud();
    expect(ui.blocking).toBe(false); // the walk (world.ts) holds while this is true
  }
  expect(lanternNight(bundle, session.state, session.pos, session.tick)).toBeDefined();
  expect(lit).toHaveBeenCalledTimes(1);
});
