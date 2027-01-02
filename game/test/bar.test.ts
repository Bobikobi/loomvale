/** The bar on the bottom edge: what its places do, what it shows, and how seldom it writes. */
import { type Bundle, QUICK_PLACES, breathCap } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Session } from '../src/session';
import { barForm, nextLevel, placeAct, walkBreath } from '../src/ui/bar-rules';
import { PageElement, openGame, openPage, page } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));

let b: Bundle;
beforeAll(() => { b = loadBundle(); }, 60_000);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  delete app.session;
  delete app.world;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const world = () => ({ bind: vi.fn(), dropWork: vi.fn(), screenOf: () => ({ x: 0, y: 0 }), startLayingFire: vi.fn(), cancelLayingFire: vi.fn(() => false), room: undefined as unknown });

/** A game at `width` with these things in the bag, each in the place of its turn. */
async function game(width: number, things: string[] = [], qty = 2) {
  openPage();
  page.win.innerWidth = width;
  page.win.innerHeight = 1080;
  const { ui, session } = openGame(b);
  await vi.advanceTimersByTimeAsync(0);
  ui.closeAll();
  const w = world();
  app.world = w as unknown as typeof app.world;
  for (const [i, id] of things.entries()) {
    session.state.player.bag[id] = qty;
    const put = session.act({ t: 'quick', place: i, item: id });
    if (!put.ok) throw new Error(put.error);
  }
  ui.renderHud();
  const one = (sel: string) => page.root.querySelector(sel)!;
  const places = () => page.root.querySelectorAll('.bar-place');
  return { ui, session, world: w, one, places, top: one('.hud'), bar: one('.bar') };
}

describe('what a press of a place does', () => {
  const held = (id: string, qty = 1): Session => {
    const s = Session.fresh(b, 0);
    if (!s.act({ t: 'start', race: 'core/elf', name: '' }).ok) throw new Error('no start');
    s.state.player.bag[id] = qty;
    return s;
  };
  const act = (id: string, qty = 1, canLay = true) => placeAct(b, held(id, qty), id, canLay);

  it('puts on what is worn or held, and does nothing for what is on already', () => {
    const torch = Object.keys(b.items).find((id) => b.items[id]!.wear?.slot === 'hand')!;
    expect(act(torch)).toEqual({ act: { t: 'wear', item: torch } });
    const s = held(torch);
    s.state.player.worn.hand = torch;
    expect(placeAct(b, s, torch, true)).toBeUndefined();
  });

  it('asks a second press before a thing is spent or put away', () => {
    expect(act('core/berry')).toMatchObject({ act: { t: 'eat', item: 'core/berry' }, again: true });
    expect(act('core/stone')).toMatchObject({ act: { t: 'drop', item: 'core/stone', qty: 1 }, again: true });
    expect(act('core/snare')).toMatchObject({ act: { t: 'set_snare' }, again: true, done: 'Snare set.' });
    const scrap = Object.keys(b.items).find((id) => b.items[id]!.fragment)!;
    expect(act(scrap)).toMatchObject({ act: { t: 'learn', item: scrap }, again: true });
  });

  it('puts a fire\'s log in hand where the bag offers it, and only there', () => {
    const log = b.camps['core/campfire']!.inputs[0]!.item;
    expect(act(log, 3)).toEqual({ lay: log });
    expect(act(log, 3, false), 'in a room').toBeUndefined();
  });

  it('only shows a thing the bag has no act for, and one she has run out of', () => {
    expect(act('core/axe')).toBeUndefined();
    expect(act('core/berry', 0)).toBeUndefined();
  });
});

describe('the numbers it reads', () => {
  it('the way to the next character level is the way of the profession nearest its own', () => {
    const s = Session.fresh(b, 0).state;
    expect(nextLevel(b, s).share).toBe(0);
    const [id, prof] = Object.entries(b.professions)[1]!;
    s.player.xp[id] = prof.xp_levels[0]! * 500;
    expect(nextLevel(b, s)).toEqual({ share: 0.5, profession: prof.name });
    for (const [each, p] of Object.entries(b.professions)) s.player.xp[each] = p.xp_levels.at(-1)! * 1000;
    expect(nextLevel(b, s)).toEqual({ share: 1 });
  });

  it('the walk\'s breath says how long it takes to be whole', () => {
    const s = Session.fresh(b, 0).state;
    const cap = breathCap(b, s);
    expect(walkBreath(b, s, 5000)).toEqual({ left: cap, cap, wait: 0, fill: 0 });
    s.player.breath = { left: cap - 10, at: 5000 };
    expect(walkBreath(b, s, 5000)).toEqual({ left: cap - 10, cap, wait: 0, fill: 2000 });
    expect(walkBreath(b, s, 6000)).toEqual({ left: cap - 5, cap, wait: 0, fill: 1000 });
  });

  it('a touch screen and a narrow window take the row', () => {
    expect([barForm(1366, false), barForm(899, false), barForm(1920, true)]).toEqual(['bar', 'row', 'row']);
  });
});

describe('the HUD\'s parts', () => {
  it('stand on the bar on a wide screen, with their names, and the top keeps the rest', async () => {
    const { one, top, bar } = await game(1920);
    for (const sel of ['.hud-quest', '.hud-bag', '.hud-journal', '.hud-menu', '.hud-map-button', '.meter']) {
      expect(bar.querySelector(sel), sel).not.toBeNull();
      expect(top.querySelector(sel), sel).toBeNull();
    }
    expect(one('.hud-quest').getAttribute('title')).toBe('Gold · Show current quest');
    expect(one('.hud-map-button').getAttribute('aria-expanded')).toBe('false');
    expect(one('.hud-bag').textContent).toMatch(/\d+ \/ \d+/);
    expect(bar.querySelectorAll('.bar-win').map((w) => w.querySelector('.bar-label')?.textContent ?? 'Bag')).toEqual(['Self', 'Bag', 'Skills', 'Journal', 'Map', 'Menu']);
    for (const sel of ['.dark', '.hud-slow-walk', '.hud-map']) expect(top.querySelector(sel), sel).not.toBeNull();
    expect(page.body.classList.contains('bar-on')).toBe(true);
  });

  it('go back to the top HUD when the window gets narrow, and come down again', async () => {
    const { ui, top, bar } = await game(1920);
    page.win.innerWidth = 844;
    page.win.dispatchEvent(new Event('resize'));
    expect(page.body.classList.contains('bar-on')).toBe(false);
    expect(['.hud-quest', '.hud-bag', '.hud-journal', '.hud-menu', '.hud-map-button', '.meter'].map((sel) => top.querySelector(sel) !== null)).toEqual(Array(6).fill(true));
    expect(bar.querySelectorAll('.bar-place')).toHaveLength(QUICK_PLACES);
    expect(top.querySelectorAll('.chip').some((c) => c.textContent === 'Lv 1')).toBe(true);
    page.win.innerWidth = 1920;
    page.win.dispatchEvent(new Event('resize'));
    ui.renderHud();
    expect(bar.querySelector('.hud-bag')).not.toBeNull();
    expect(bar.querySelector('.bar-level')!.textContent).toBe('1');
  });

  it('a window button opens its window, over the world and in place of an open one, and does nothing under a dialogue', async () => {
    const { ui, bar } = await game(1920);
    const open = () => page.root.querySelectorAll('.panel').map((p) => p.getAttribute('aria-label'));
    const press = (label: string) => bar.querySelectorAll('.bar-win').find((w) => w.querySelector('.bar-label')?.textContent === label)!.click();
    press('Journal');
    expect(open()).toEqual(['Journal']);
    press('Menu');
    expect(open()).toHaveLength(1);
    ui.closeAll();
    ui.note('Hello.');
    press('Self');
    expect(open()).toEqual([]);
  });
});

describe('the places', () => {
  it('a key lights its place and names the thing for two seconds; food waits for the second press', async () => {
    const { session, one, places } = await game(1920, ['core/axe', 'core/berry']);
    const act = vi.spyOn(session, 'act');
    page.key('Digit1');
    expect(places()[0]!.classList.contains('on')).toBe(true);
    expect(one('.bar-name').textContent).toBe('Axe');
    await vi.advanceTimersByTimeAsync(2000);
    expect(one('.bar-name').textContent).toBe('');
    page.key('Numpad2');
    expect(places().map((p) => p.classList.contains('on')).slice(0, 2)).toEqual([false, true]);
    expect(act).not.toHaveBeenCalled();
    page.key('Digit2');
    expect(act.mock.calls.map(([a]) => a.t)).toEqual(['eat']);
  });

  it('a held key is one press', async () => {
    const { session } = await game(1920, ['core/berry']);
    const act = vi.spyOn(session, 'act');
    page.key('Digit1');
    page.key('Digit1', 'keydown', true);
    expect(act).not.toHaveBeenCalled();
  });

  it('a log goes in hand, and another place takes it back', async () => {
    const log = b.camps['core/campfire']!.inputs[0]!.item;
    const { world: w } = await game(1920, [log, 'core/axe'], 3);
    page.key('Digit1');
    expect(w.startLayingFire).toHaveBeenCalledWith(log);
    w.cancelLayingFire.mockClear();
    page.key('Digit2');
    expect(w.cancelLayingFire).toHaveBeenCalledTimes(1);
  });

  it('show the count, and keep a thing at zero, dim', async () => {
    const { ui, session, places } = await game(1920, ['core/berry'], 3);
    expect(places()[0]!.getAttribute('aria-label')).toBe('Place 1: Redberry, 3');
    delete session.state.player.bag['core/berry'];
    ui.renderHud();
    expect(places()[0]!.classList.contains('none')).toBe(true);
    expect(places()[0]!.getAttribute('aria-label')).toBe('Place 1: Redberry, 0');
    expect(places()[1]!.getAttribute('aria-label')).toBe('Place 2, empty');
  });

  it('a right click empties one, and a thing of the bag dropped on one goes there', async () => {
    const { session, places } = await game(1920, ['core/berry']);
    places()[0]!.fire('contextmenu');
    expect(session.state.player.quick!.at[0]).toBeNull();
    places()[4]!.fire('drop', { dataTransfer: { getData: (t: string) => (t === 'application/x-loomvale-bar-item' ? 'core/berry' : '') } });
    expect(session.state.player.quick!.at[4]).toBe('core/berry');
  });

  it('a key over an open bag puts the thing under the pointer there and does nothing else', async () => {
    const { session, places } = await game(1920);
    session.state.player.bag['core/berry'] = 1;
    page.key('KeyI');
    // the page of these tests reads no `:hover`: the pointer is over the bag's first thing
    const first = page.root.querySelector('.bw-item')!.dataset.item!;
    expect(first).toBeTruthy();
    page.key('Digit3');
    expect(session.state.player.quick!.at[2]).toBe(first);
    expect(places()[2]!.classList.contains('on')).toBe(false);
  });
});

/** Counts every write to the bar and the top HUD: text, class, style, attributes, hidden and children. */
function countWrites(...roots: PageElement[]): { n: number; of: string[] } {
  const seen = { n: 0, of: [] as string[] };
  const note = (el: PageElement, what: string) => { seen.n++; seen.of.push(`${el.className || el.tagName}:${what}`); };
  const proto = (el: object, name: string): PropertyDescriptor => {
    for (let at = Object.getPrototypeOf(el); at; at = Object.getPrototypeOf(at)) { const d = Object.getOwnPropertyDescriptor(at, name); if (d) return d; }
    throw new Error(name);
  };
  for (const el of roots.flatMap((r) => [r, ...r.all()])) {
    for (const name of ['hidden', 'textContent']) {
      const d = proto(el, name);
      Object.defineProperty(el, name, { configurable: true, get: () => d.get!.call(el), set: (v) => { note(el, name); d.set!.call(el, v); } });
    }
    for (const name of ['className', 'title', 'innerHTML'] as const) {
      let value = (el as unknown as Record<string, string>)[name];
      Object.defineProperty(el, name, { configurable: true, get: () => value, set: (v: string) => { if (v !== value || name !== 'className') note(el, name); value = v; } });
    }
    for (const name of ['setAttribute', 'append', 'replaceChildren'] as const) {
      const was = (el as unknown as Record<string, (...a: unknown[]) => void>)[name]!.bind(el);
      Object.defineProperty(el, name, { configurable: true, value: (...a: unknown[]) => { note(el, name); was(...a); } });
    }
    el.style = new Proxy(el.style, { set: (t, k, v) => { note(el, `style.${String(k)}`); t[k as string] = v; return true; } });
    // the clock, the gold and the level are text nodes of their own
    for (const c of el.children) if (!(c instanceof PageElement)) {
      const d = proto(c, 'textContent');
      Object.defineProperty(c, 'textContent', { configurable: true, get: () => d.get!.call(c), set: (v) => { note(el, 'text'); d.set!.call(c, v); } });
    }
  }
  return seen;
}

describe('how often it writes', () => {
  it('not once while nothing changes, and only the two clocks in a minute of walking', async () => {
    const { ui, session, top, bar } = await game(1920, ['core/berry', 'core/axe']);
    await vi.advanceTimersByTimeAsync(8000);
    session.pause();
    ui.renderHud();
    const writes = countWrites(top, bar);
    for (let i = 0; i < 20; i++) ui.renderHud();
    expect(writes.of).toEqual([]);
    session.resume();
    for (let i = 0; i < 120; i++) {
      session.tick += 500;
      session.pos = [session.pos[0] + (i % 2 ? 1 : -1), session.pos[1]];
      ui.renderHud();
    }
    const clock = writes.of.filter((w) => w.startsWith('bar-clock')).length;
    // out of town by day the top HUD counts down to dark, once a second, as it did before the bar
    const dark = writes.of.filter((w) => w === 'chip dark:text').length;
    expect(clock).toBeLessThanOrEqual(Math.ceil(60_000 / (b.params.day_length_ms / 1440)) + 1);
    expect(dark).toBeLessThanOrEqual(61);
    expect(writes.n, writes.of.join(' ')).toBe(clock + dark);
    expect(clock).toBeGreaterThan(0);
  });

  it('one jump\'s breath: one transition over the time left, the number once a second, and it stands while the clock does', async () => {
    const { ui, session, top, bar } = await game(1920);
    session.tick = 10_000;
    ui.renderHud();
    const writes = countWrites(top, bar);
    const cap = breathCap(b, session.state);
    const fill = bar.querySelector('.bar-breath')!.querySelector('.meter-bar')!.children[0] as PageElement;
    const number = bar.querySelector('.bar-breath')!.querySelector('.meter-num')!;
    session.state.player.breath = { left: cap - b.params.jump.breath_cost, at: session.tick };
    ui.renderHud();
    const ms = (b.params.jump.breath_cost * 1000) / b.params.jump.breath_refill_per_s;
    expect(fill.style.transition).toBe(`transform ${ms}ms linear 0ms`);
    expect(fill.style.transform).toBe('scaleX(1)');
    expect(number.textContent).toBe(`${cap - b.params.jump.breath_cost} / ${cap}`);
    for (let i = 0; i < ms / 100; i++) {
      session.tick += 100;
      await vi.advanceTimersByTimeAsync(100);
      ui.renderHud();
    }
    expect(number.textContent).toBe(`${cap} / ${cap}`);
    const breath = writes.of.filter((w) => w.startsWith('meter-num') || w.startsWith('I:style'));
    expect(breath.filter((w) => w.includes('style')).length, 'the start, and the rest at the end').toBe(6);
    expect(breath.filter((w) => w.startsWith('meter-num')).length).toBeLessThanOrEqual(ms / 1000 + 1);

    session.state.player.breath = { left: cap - 10, at: session.tick };
    ui.renderHud();
    session.tick += 1000;
    session.pause();
    ui.renderHud();
    expect([fill.style.transition, fill.style.transform]).toEqual(['none', `scaleX(${((cap - 5) / cap).toFixed(3)})`]);
  });
});
