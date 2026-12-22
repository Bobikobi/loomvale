import { type Bundle } from '@game/kernel';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Controls, WALK_TOGGLE_KEY } from '../src/input';
import { Session } from '../src/session';
import { UI } from '../src/ui/ui';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

// A small DOM like the settings window tests use, with the element tree and event handlers kept intact.
class MiniNode extends EventTarget {
  children: MiniNode[] = [];
  parent?: MiniNode;
  constructor(private ownText = '') { super(); }
  get isConnected(): boolean { return this.parent !== undefined; }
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup() {
  vi.useFakeTimers();
  const root = new MiniElement();
  const body = new MiniElement();
  const win = Object.assign(new EventTarget(), { innerHeight: 900, setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('HTMLElement', MiniElement);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', {
    body,
    createElement: () => new MiniElement(),
    createTextNode: (text: string) => new MiniNode(text),
  });
  app.bundle = bundle;
  app.controls = new Controls('standard');
  const ui = new UI(root as unknown as HTMLElement);
  ui.worldReady();
  await Promise.resolve();
  const session = Session.fresh(bundle, 0);
  const start = session.act({ t: 'start', race: 'core/elf', name: '' });
  if (!start.ok) throw new Error(start.error);
  ui.begin(session);

  const levelUp = (level: number) => {
    const profession = 'core/foraging';
    session.state.player.xp[profession] = bundle.professions[profession]!.xp_levels[level - 2]! * 1000;
    session['emit']('events', [{ e: 'level', profession, level }]);
  };
  const notices = () => root.elements().filter((el) => el.classList.contains('levelup-notice') && !el.hidden);
  const dialogs = () => root.elements().filter((el) => el.attributes.role === 'dialog');
  const key = (code: string) => win.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code }));
  return { root, ui, session, levelUp, notices, dialogs, key };
}

it('B1 shows a level and one point without pushing a dialog or holding the world', async () => {
  const game = await setup();
  game.levelUp(2);
  await vi.advanceTimersByTimeAsync(1000);

  expect(game.dialogs()).toHaveLength(0);
  expect(game.root.querySelector('.panel-layer')).toBeUndefined();
  expect(game.ui.blocking).toBe(false);
  expect(game.session.paused).toBe(false);
  expect(game.notices()).toHaveLength(1);
  expect(game.notices()[0]?.textContent).toContain('Level 2. 1 skill point available.');

  const tick = game.session.tick;
  game.session.advance(16);
  expect(game.session.tick).toBeGreaterThan(tick);
  game.key('ArrowRight');
  expect(app.controls.vector()).toEqual([1, 0]);
});

it.each(['click', 'P'])('B2 opens the existing window on %s', async (input) => {
  const game = await setup();
  game.levelUp(2);
  if (input === 'click') game.notices()[0]!.click();
  else game.key('KeyP');

  expect(game.notices()).toHaveLength(0);
  expect(game.dialogs()).toHaveLength(1);
  expect(game.dialogs()[0]?.attributes['aria-label']).toBe('Level up');
  expect(game.dialogs()[0]?.textContent).toContain('Decide later');
  expect(game.root.querySelector('.panel-layer')).toBeDefined();
  expect(game.ui.blocking).toBe(true);
});

it('B3 updates the same notice when another level arrives and when a point is spent', async () => {
  const game = await setup();
  game.levelUp(2);
  const first = game.notices()[0];
  game.levelUp(3);

  expect(first).toBeDefined();
  expect(game.notices()).toHaveLength(1);
  expect(game.notices()[0]).toBe(first);
  expect(first?.textContent).toContain('Level 3. 2 skill points available.');

  expect(game.session.act({ t: 'spend', attr: 'might' }).ok).toBe(true);
  expect(first?.textContent).toContain('Level 3. 1 skill point available.');
  expect(game.session.act({ t: 'spend', attr: 'senses' }).ok).toBe(true);
  expect(game.notices()).toHaveLength(0);
});

it('shows the slow walk HUD chip only while the keyboard toggle is on', async () => {
  const game = await setup();
  const cue = game.root.querySelector('.hud-slow-walk')!;
  expect(cue.hidden).toBe(true);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.textContent).toBe('Slow walk');
  expect(cue.hidden).toBe(false);
  app.controls.setPaused(true);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.hidden).toBe(false);
  app.controls.setPaused(false);
  game.key(`Key${WALK_TOGGLE_KEY}`);
  expect(cue.hidden).toBe(true);
});

const word = (game: Awaited<ReturnType<typeof setup>>) => game.root.elements().filter((el) => el.classList.contains('banner') && el.classList.contains('level'));
const box = () => ({ el: new MiniElement() as unknown as HTMLElement });

it('a level\'s word never stands over a window: it steps aside when one opens and stands again when it closes', async () => {
  const game = await setup();
  game.levelUp(2);
  expect(word(game)).toHaveLength(1);
  const layer = box();
  game.ui.push(layer);
  expect(word(game)).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(5000);
  expect(word(game)).toHaveLength(0);
  game.ui.pop(layer);
  await vi.advanceTimersByTimeAsync(1);
  expect(word(game)).toHaveLength(1);
  expect(word(game)[0]?.textContent).toContain('2!');
  // it is shown once more, not for ever
  await vi.advanceTimersByTimeAsync(5000);
  expect(word(game)).toHaveLength(0);
});

it('what is earned in a window waits for the last window to close, one of a kind', async () => {
  const game = await setup();
  const [first, second] = [box(), box()];
  const shown: string[] = [];
  game.ui.push(first);
  game.ui.whenClear('earned', () => shown.push('a'));
  game.ui.whenClear('earned', () => shown.push('b'));
  game.levelUp(2);
  expect(word(game)).toHaveLength(0);
  // the next box of the same beat opens at once
  game.ui.pop(first);
  game.ui.push(second);
  await vi.advanceTimersByTimeAsync(10);
  expect(shown).toEqual([]);
  game.ui.pop(second);
  await vi.advanceTimersByTimeAsync(1);
  expect(shown).toEqual(['b']);
  expect(word(game)).toHaveLength(1);
  game.ui.whenClear('earned', () => shown.push('now'));
  expect(shown).toEqual(['b', 'now']);
});

it('a level\'s word that had most of its time is not said again after the window', async () => {
  const game = await setup();
  game.levelUp(2);
  await vi.advanceTimersByTimeAsync(2000);
  const layer = box();
  game.ui.push(layer);
  expect(word(game)).toHaveLength(0);
  game.ui.pop(layer);
  await vi.advanceTimersByTimeAsync(10);
  expect(word(game)).toHaveLength(0);
});
