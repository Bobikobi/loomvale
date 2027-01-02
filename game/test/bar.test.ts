/** The bar on the bottom edge: what its places do, what it shows, and how seldom it writes. */
import { type Bundle, QUICK_PLACES, breathCap } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { Session } from '../src/session';
import { barForm, nextLevel, placeAct, walkBreath } from '../src/ui/bar-rules';
import { openLevelUp } from '../src/ui/levelup';
import { openBag, openJournal, openMenu } from '../src/ui/panels';
import type { Layer } from '../src/ui/ui';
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

  it('puts on the second of two jewels while the first is worn, as the bag offers it', () => {
    const jewel = Object.keys(b.items).find((id) => b.items[id]!.wear?.slot === 'jewelry')!;
    const layer = (s: Session) => (b.items[jewel]!.wear!.look ? s.state.player.looks : s.state.player.worn);
    const two = held(jewel, 2);
    layer(two).jewelry1 = jewel;
    expect(placeAct(b, two, jewel, true)).toEqual({ act: { t: 'wear', item: jewel } });
    layer(two).jewelry2 = jewel;
    expect(placeAct(b, two, jewel, true), 'both are on').toBeUndefined();
    const one = held(jewel);
    layer(one).jewelry1 = jewel;
    expect(placeAct(b, one, jewel, true), 'the only one is on').toBeUndefined();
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
    // the bag's item card is a panel too, hidden until a thing is pointed at
    const open = () => page.root.querySelectorAll('.panel').filter((p) => !p.hidden).map((p) => p.getAttribute('aria-label'));
    const press = (label: string) => bar.querySelectorAll('.bar-win').find((w) => w.querySelector('.bar-label')?.textContent === label)!.click();
    bar.querySelector('.hud-bag')!.click();
    expect(open()).toEqual(['Gear']);
    press('Menu');
    expect(open()).toHaveLength(1);
    ui.closeAll();
    ui.note('Hello.');
    press('Self');
    expect(open()).toEqual([]);
  });
});

describe('a window and the bar', () => {
  it('one that is only read lies over the bar, which takes no press or focus until it closes; the others end above it', async () => {
    const { ui, session, bar } = await game(1920);
    const over = (open: () => unknown) => {
      open();
      const seen = [page.root.querySelector('.layer')!.classList.contains('reading'), bar.inert];
      ui.closeAll();
      expect([page.root.querySelector('.layer'), bar.inert]).toEqual([null, false]);
      return seen;
    };
    const fromMenu = (label: string) => () => { openMenu(ui); page.press(label); };
    const [id, prof] = Object.entries(b.professions)[0]!;
    session.state.player.xp[id] = prof.xp_levels[3]! * 1000;
    const read = { Journal: () => openJournal(ui), Controls: fromMenu('Controls'), Creators: fromMenu('Creators'), Credits: fromMenu('Credits'), 'a level': () => openLevelUp(ui) };
    for (const [name, open] of Object.entries(read)) expect([name, ...over(open)]).toEqual([name, true, true]);
    for (const [name, open] of Object.entries({ Gear: () => openBag(ui), Menu: () => openMenu(ui) })) expect([name, ...over(open)]).toEqual([name, false, false]);
  });

  it('a box over a window that is read leaves the bar covered, and the bag in its place uncovers it', async () => {
    const { ui, bar } = await game(1920);
    openJournal(ui);
    const box: Layer = { el: new PageElement('div') as unknown as HTMLElement };
    ui.push(box);
    expect(bar.inert).toBe(true);
    ui.pop(box);
    expect(bar.inert).toBe(true);
    page.key('KeyI');
    expect(page.root.querySelector('.panel')!.getAttribute('aria-label')).toBe('Gear');
    expect(bar.inert).toBe(false);
  });
});

describe('Self and Skills', () => {
  it('come with the Journal button: with the first thing known or the first skill point', async () => {
    const { ui, session, bar } = await game(1920);
    const hidden = () => bar.querySelectorAll('.bar-win').filter((w) => w.hidden).map((w) => w.querySelector('.bar-label')?.textContent);
    session.state.player.journal = [];
    session.state.player.quests = {};
    ui.renderHud();
    expect(hidden()).toEqual(['Self', 'Skills', 'Journal']);
    session.state.player.journal = ['core/berry'];
    ui.renderHud();
    expect(hidden()).toEqual([]);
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

  it('the second press of food counts for three seconds from the last one, then the place goes out and a press is a first one', async () => {
    const { session, places } = await game(1920, ['core/berry', 'core/axe'], 9);
    const act = vi.spyOn(session, 'act');
    const eaten = () => act.mock.calls.filter(([a]) => a.t === 'eat').length;
    const lit = () => places().findIndex((p) => p.classList.contains('on'));
    page.key('Digit1');
    await vi.advanceTimersByTimeAsync(2900);
    page.key('Digit1');
    expect(eaten()).toBe(1);
    await vi.advanceTimersByTimeAsync(2900);
    expect(lit(), 'the three seconds began again').toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(lit()).toBe(-1);
    page.key('Digit1');
    expect([eaten(), lit()]).toEqual([1, 0]);
    page.key('Digit2');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(lit(), 'a thing that is not spent keeps its light').toBe(1);
  });

  it('a window that opens takes the second press back, and food that ran out and came again waits for a new one', async () => {
    const { ui, session, places } = await game(1920, ['core/berry'], 9);
    const act = vi.spyOn(session, 'act');
    page.key('Digit1');
    page.key('KeyJ');
    expect(places()[0]!.classList.contains('on')).toBe(false);
    ui.closeAll();
    page.key('Digit1');
    expect(act).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    session.state.player.bag['core/berry'] = 0;
    page.key('Digit1');
    session.state.player.bag['core/berry'] = 2;
    page.key('Digit1');
    expect(act).not.toHaveBeenCalled();
  });

  it('on a phone the bag\'s item card carries the eight numbers: a tap puts the thing there, a tap on its own takes it out', async () => {
    const { session, one } = await game(844);
    session.state.player.bag['core/berry'] = 2;
    page.key('KeyI');
    const thing = page.root.querySelectorAll('.bw-item').find((e) => e.dataset.item === 'core/berry')!;
    thing.click();
    const numbers = one('.item-plaque').querySelectorAll('.bar-to');
    expect(numbers.map((n) => n.textContent)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    const own = () => numbers.findIndex((n) => n.getAttribute('aria-pressed') === 'true');
    expect(own()).toBe(-1);
    numbers[3]!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect([session.state.player.quick!.at[3], own()]).toEqual(['core/berry', 3]);
    expect(numbers[3]!.getAttribute('aria-label')).toBe('Place 4: Redberry');
    numbers[5]!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect([session.state.player.quick!.at[3], own()]).toEqual([null, 5]);
    numbers[5]!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect([session.state.player.quick!.at[5], own()]).toEqual([null, -1]);
  });

  it('the card carries no numbers on the whole bar', async () => {
    const { session, one } = await game(1920);
    session.state.player.bag['core/berry'] = 2;
    page.key('KeyI');
    page.root.querySelectorAll('.bw-item').find((e) => e.dataset.item === 'core/berry')!.click();
    expect(one('.item-plaque').querySelectorAll('.bar-to')).toEqual([]);
  });

  it('a phone offers the numbers only for a thing she has', async () => {
    const { ui, session } = await game(844);
    session.state.player.bag['core/berry'] = 2;
    expect(ui.bar.placeLine(session, 'core/berry')).toBeDefined();
    expect(ui.bar.placeLine(session, 'core/axe')).toBeUndefined();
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

  /** The breath's animations as the browser would hold them: what each was asked for, and what was done to it. */
  const breathOf = (bar: PageElement) => {
    const fill = bar.querySelector('.bar-breath')!.querySelector('.meter-bar')!.children[0] as PageElement;
    const runs: { from: string; to: string; ms: number; wait: number; done: string[] }[] = [];
    Object.assign(fill, {
      animate: ([from, to]: { transform: string }[], o: { duration: number; delay: number }) => {
        const run = { from: from!.transform, to: to!.transform, ms: o.duration, wait: o.delay, done: [] as string[] };
        runs.push(run);
        return { pause: () => run.done.push('pause'), cancel: () => run.done.push('cancel') };
      },
    });
    return { fill, runs, number: bar.querySelector('.bar-breath')!.querySelector('.meter-num')! };
  };
  const share = (left: number, cap: number) => `scaleX(${(left / cap).toFixed(3)})`;

  it('one jump\'s breath: one animation over the time left, the number once a second, and no style written', async () => {
    const { ui, session, top, bar } = await game(1920);
    session.tick = 10_000;
    ui.renderHud();
    const { runs, number } = breathOf(bar);
    const writes = countWrites(top, bar);
    const cap = breathCap(b, session.state);
    const { breath_cost: cost, breath_refill_per_s: refill } = b.params.jump;
    session.state.player.breath = { left: cap - cost, at: session.tick };
    ui.renderHud();
    const ms = (cost * 1000) / refill;
    expect(runs).toEqual([{ from: share(cap - cost, cap), to: 'scaleX(1)', ms, wait: 0, done: [] }]);
    expect(number.textContent).toBe(`${cap - cost} / ${cap}`);
    for (let i = 0; i < ms / 100; i++) {
      session.tick += 100;
      await vi.advanceTimersByTimeAsync(100);
      ui.renderHud();
    }
    expect(number.textContent).toBe(`${cap} / ${cap}`);
    expect(runs.map((r) => r.done), 'whole again: nothing is left to run').toEqual([['cancel']]);
    expect(writes.of.filter((w) => w.includes('style'))).toEqual([]);
    expect(writes.of.filter((w) => w.startsWith('meter-num')).length).toBeLessThanOrEqual(ms / 1000 + 1);
  });

  it('the breath stands while a window is open or the page is hidden, and goes on from the kernel\'s number', async () => {
    const { ui, session, bar } = await game(1920);
    session.tick = 10_000;
    ui.renderHud();
    const { runs } = breathOf(bar);
    const cap = breathCap(b, session.state);
    const { breath_cost: cost, breath_refill_per_s: refill } = b.params.jump;
    const ms = (cost * 1000) / refill;
    const hide = (on: boolean) => { page.doc.hidden = on; page.win.dispatchEvent(new Event('visibilitychange')); };
    session.state.player.breath = { left: cap - cost, at: session.tick };
    ui.renderHud();
    hide(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs.map((r) => r.done)).toEqual([['pause']]);
    session.tick += 1000;
    hide(false);
    expect(runs).toHaveLength(2);
    expect(runs[1]).toEqual({ from: share(cap - cost + refill, cap), to: 'scaleX(1)', ms: ms - 1000, wait: 0, done: [] });
    page.key('KeyJ');
    expect(runs[1]!.done).toEqual(['pause']);
    ui.closeAll();
    expect(runs).toHaveLength(3);
    expect(runs[2]).toMatchObject({ from: runs[1]!.from, ms: ms - 1000, done: [] });
  });
});
