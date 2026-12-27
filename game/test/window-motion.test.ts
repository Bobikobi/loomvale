/**
 * How the windows move (ui/window-motion.ts): an open window at rest has nothing of it left; under reduced motion nothing runs;
 * no input waits for an opening; and opening and closing fast leaves one window and nothing behind.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { say } from '../src/ui/dialog';
import { openBag, openSkills } from '../src/ui/panels';
import { cardArrived, holes, layersOf, passKeys, piecesOf, TIMING } from '../src/ui/window-motion';
import { openGame, openPage, page, PageElement } from './helpers/hunt-page';

vi.mock('../src/ui/title', () => ({ showTitle: async () => {} }));
vi.mock('../src/ui/touch', () => ({ mountTouch: () => {} }));
vi.mock('../src/ui/tree', () => ({ treeScreen: () => document.createElement('div') }));

const bundle = loadBundle();
const AFTER = {
  backgroundImage: 'url("/ui/window/theme-c/crest.png"), url("/ui/window/theme-c/tl.png"), url("/ui/window/theme-c/cord-h.png"), url("/ui/window/theme-c/cord-h.png"), url("/ui/window/theme-c/cord-v.png")',
  backgroundSize: '280px 76px, 88px 84px, 192px 24px, 192px 24px, 24px 192px',
  backgroundPosition: '50% 2px, 0% 0%, 0% 0%, 0% 100%, 100% 0%',
  backgroundRepeat: 'no-repeat, no-repeat, repeat-x, repeat-x, repeat-y',
};
const cancel = vi.fn();
const animate = vi.fn(() => ({ cancel }));
const watchers = new Set<object>();
class Watch {
  observe() { watchers.add(this); }
  disconnect() { watchers.delete(this); }
}

function start(reduced = false) {
  openPage();
  vi.stubGlobal('ResizeObserver', Watch);
  vi.stubGlobal('getComputedStyle', (_: unknown, pseudo?: string) => (pseudo ? AFTER : { position: 'static' }));
  if (reduced) (page.doc as unknown as { documentElement: PageElement }).documentElement.dataset.motion = 'reduced';
  return openGame(bundle).ui;
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const MOTION = '.wm-frame, .wm-light, .wm-leaving, .wm-building, .wm-rim, .wm-card-leaving';
const motionNodes = () => all(MOTION);
/** what is on the page, by its classes: a failure names it, where the page's own elements cannot be printed */
const names = (selector: string) => (all(selector) as unknown as PageElement[]).map((e) => e.className);
const settle = () => vi.advanceTimersByTimeAsync(1000);

beforeEach(() => {
  vi.useFakeTimers();
  animate.mockClear();
  cancel.mockClear();
  watchers.clear();
  (PageElement.prototype as unknown as { animate: unknown }).animate = animate;
  Object.assign(PageElement.prototype, { cloneNode(this: PageElement) { const c = new PageElement(this.tagName); c.className = this.className; return c; } });
});
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the stylesheet', () => {
  it('keeps every movement behind both ways of asking for less motion', () => {
    const css = readFileSync(new URL('../src/ui/window-motion.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = css.replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^}]*\})*\s*\}/g, '');
    const from = rules.indexOf('@media (prefers-reduced-motion: no-preference)');
    let depth = 0, to = rules.indexOf('{', from);
    do { depth += rules[to] === '{' ? 1 : rules[to] === '}' ? -1 : 0; to++; } while (depth > 0);
    const outside = rules.slice(0, from) + rules.slice(to);
    // a shorthand that names no keyframes is built as `animation: none`, and its movement is lost
    for (const [, value] of css.matchAll(/(?:^|[\s;{])animation:\s*([^;]+);/g)) expect(value).toMatch(/wm-/);
    expect(outside).not.toMatch(/(?:^|[\s;{])(?:animation|transition)(?:-[\w-]+)?\s*:/);
    const inside = rules.slice(rules.indexOf('{', from) + 1, to - 1);
    for (const [, selector] of inside.matchAll(/([^{};]+)\{/g)) expect(selector).toContain(":not([data-motion='reduced'])");
  });
});

describe('a window', () => {
  it('dresses the frame while it opens, lets one light pass, then rests with nothing left', async () => {
    const ui = start();
    openBag(ui);
    await vi.advanceTimersByTimeAsync(0);
    expect(all('.wm-frame')).toHaveLength(1);
    // beside the window's box: a movement inside it paints the whole window at every step
    expect(all('.panel.ui-window')[0]!.querySelectorAll('.wm-frame')).toEqual([]);
    expect(all('.wm-light')).toEqual([]);
    expect(all('.wm-building')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(TIMING.open);
    expect(all('.wm-frame, .wm-building')).toEqual([]);
    expect(all('.wm-light')).toHaveLength(1);
    // the glint and the crest, once each
    expect(animate).toHaveBeenCalledTimes(2);
    for (const [, timing] of animate.mock.calls as unknown as [unknown, KeyframeAnimationOptions][]) {
      expect(timing.iterations ?? 1).toBe(1);
      expect(TIMING.open + Number(timing.duration)).toBe(TIMING.light);
    }
    await vi.advanceTimersByTimeAsync(TIMING.light - TIMING.open);
    expect(motionNodes()).toEqual([]);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(watchers.size).toBe(0);
  });

  it('takes the light and its watcher along when it closes, or another opens, before the pass is over', async () => {
    const ui = start();
    for (const next of [() => ui.closeAll(), () => all('.window-entry').find((e) => e.textContent === 'Skills')!.click()]) {
      openBag(ui);
      await vi.advanceTimersByTimeAsync(TIMING.open + 100);
      expect(all('.wm-light')).toHaveLength(1);
      expect(watchers.size).toBe(1);
      next();
      expect(watchers.size).toBe(0);
      expect(all('.wm-light')).toEqual([]);
      ui.closeAll();
      await settle();
      await settle();
      expect(motionNodes()).toEqual([]);
    }
  });

  it('takes a key at once, in the middle of the opening', async () => {
    const ui = start();
    openBag(ui);
    await vi.advanceTimersByTimeAsync(20);
    expect(all('.wm-frame')).toHaveLength(1);
    page.key('Escape');
    expect(ui.blocking).toBe(false);
  });

  it('closed while still opening, keeps the drawn frame off until it is gone', async () => {
    const ui = start();
    openBag(ui);
    await vi.advanceTimersByTimeAsync(TIMING.open - 20);
    ui.closeAll();
    expect(watchers.size).toBe(0);
    expect(all('.wm-frame')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(40);
    expect(all('.wm-leaving .wm-building')).toHaveLength(1);
  });

  it('closed before it was dressed, dresses nothing late', async () => {
    const ui = start();
    openBag(ui);
    ui.closeAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(all('.wm-light')).toEqual([]);
  });

  it('opens and closes ten times fast and leaves one window, then none', async () => {
    const ui = start();
    for (let i = 0; i < 10; i++) {
      openBag(ui);
      await vi.advanceTimersByTimeAsync(10);
      ui.closeAll();
      expect(all('.wm-leaving').length).toBeLessThanOrEqual(1);
    }
    openBag(ui);
    await settle();
    expect(all('.panel.ui-window')).toHaveLength(1);
    expect(all('.wm-leaving, .wm-frame, .wm-building')).toEqual([]);
    await settle();
    expect(motionNodes()).toEqual([]);
    expect(watchers.size).toBe(0);
    ui.closeAll();
    await settle();
    expect(all('.panel.ui-window, .wm-leaving, .wm-light')).toEqual([]);
  });

  it('from tab to tab carries one shade behind the windows, and rests with each window\'s own', async () => {
    const ui = start();
    const go = (tab: string) => (all('.window-menu .window-entry') as unknown as PageElement[]).find((e) => e.textContent === tab)!.click();
    openBag(ui);
    // the first window opens over the bare valley: nothing to carry
    expect(names('.wm-shade, .wm-change')).toEqual([]);
    await settle();
    for (const [tab, shades] of [['Skills', ['wm-shade wm-shade-in']], ['Journal', ['wm-shade wm-shade-out']], ['Gear', []]] as const) {
      go(tab);
      await vi.advanceTimersByTimeAsync(20);
      expect([tab, names('.wm-shade')]).toEqual([tab, [...shades]]);
      // it does not fade in: no picture of the change is without a window
      expect(names('.panel.ui-window.wm-change')).toHaveLength(1);
      await settle();
      expect(names('.wm-shade, .wm-shaded')).toEqual([]);
    }
    // a key changes windows as the strip does, and a second change goes on from where the first one's shade was
    go('Skills');
    await settle();
    ui.handle('journal');
    await vi.advanceTimersByTimeAsync(60);
    ui.handle('bag');
    await vi.advanceTimersByTimeAsync(20);
    expect((all('.wm-shade') as unknown as PageElement[]).map((e) => [e.className, e.getAttribute('style')])).toEqual([['wm-shade wm-shade-out', 'animation-delay:-60ms']]);
    await settle();
    expect(names('.wm-shade, .wm-shaded')).toEqual([]);
    // closed in the middle of a change: the window leaves with its own shadow
    go('Skills');
    await vi.advanceTimersByTimeAsync(20);
    ui.closeAll();
    expect(names('.wm-shade, .wm-shaded')).toEqual([]);
    // and fades out as any other
    expect(names('.wm-leaving')).toHaveLength(1);
    expect(names('.wm-change')).toEqual([]);
    await settle();
    expect(names(MOTION)).toEqual([]);
  });

  it('lets a closed window leave as no layer of the page, and drops it when another opens', async () => {
    const ui = start();
    openBag(ui);
    await settle();
    ui.closeAll();
    expect(page.root.querySelectorAll('.panel')).toEqual([]);
    expect(all('.wm-leaving')).toHaveLength(1);
    openSkills(ui);
    expect(all('.wm-leaving')).toEqual([]);
    expect(all('.panel.ui-window')).toHaveLength(1);
  });

  it('under reduced motion builds nothing and closes at once', async () => {
    const ui = start(true);
    openBag(ui);
    await vi.advanceTimersByTimeAsync(0);
    expect(motionNodes()).toEqual([]);
    ui.closeAll();
    expect(all('.panel')).toEqual([]);
    expect(animate).not.toHaveBeenCalled();
  });

  it('lets a box and the window under it leave together, the box on top', async () => {
    const ui = start();
    openBag(ui);
    void say(ui, null, ['A line.']);
    await settle();
    ui.closeAll();
    const ghosts = all('.wm-leaving');
    expect(ghosts).toHaveLength(2);
    expect(ghosts[0]!.querySelector('.bagwin')).toBeTruthy();
    expect(ghosts[1]!.querySelector('.dialog')).toBeTruthy();
    await settle();
    expect(all('.wm-leaving')).toEqual([]);
  });

  it('drops a window at once when it closes under another that stays', async () => {
    const ui = start();
    openBag(ui);
    void say(ui, null, ['A line.']);
    await settle();
    ui.pop((ui as unknown as { layers: Parameters<typeof ui.pop>[0][] }).layers[0]!);
    expect(all('.wm-leaving')).toEqual([]);
    expect(all('.bagwin')).toEqual([]);
    expect(all('.dialog')).toHaveLength(1);
  });

  it('puts a rim on a shown card, and takes it off when it has closed', async () => {
    start();
    const card = document.createElement('div');
    page.body.append(card as never);
    cardArrived(card);
    expect(all('.wm-rim')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(TIMING.rim);
    expect(all('.wm-rim')).toEqual([]);
  });

  it('sends the light from one end of the top to the other, dark at both, and the crest shines in the middle', () => {
    for (const w of [300, 1920]) {
      const { glint, crest } = passKeys(w);
      expect(glint[0]).toMatchObject({ offset: 0, opacity: 0, transform: 'translateX(-75px)' });
      expect(glint.at(-1)).toMatchObject({ offset: 1, opacity: 0, transform: `translateX(${w + 75}px)` });
      const offsets = crest.map((k) => Number(k.offset));
      expect(offsets).toEqual([...offsets].sort((x, y) => x - y));
      expect(crest.find((k) => k.opacity === 1)!.offset).toBe(0.5);
    }
  });

  it('leaves a hole where the name and the close button stand', () => {
    const at = { left: 10, top: 20 } as DOMRect;
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
    expect(holes([], at)).toBe('');
    expect(holes([{ box: box(0, 0, 0, 0) }], at)).toBe('');
    const cut = holes([{ box: box(110, 20, 50, 30), point: 11 }, { box: box(310, 20, 48, 48) }], at);
    // the plate has a point at each side
    expect(cut).toContain('111px 0px, 139px 0px, 150px 15px, 139px 30px, 111px 30px, 100px 15px, 111px 0px');
    expect(cut).toContain('300px 0px, 348px 0px, 348px 48px, 300px 48px, 300px 0px');
  });
});

describe('the frame read from the stylesheet', () => {
  it('splits layers at the top level only', () => {
    expect(layersOf('url("data:a,b"), none, rgb(1, 2, 3)')).toEqual(['url("data:a,b")', 'none', 'rgb(1, 2, 3)']);
  });

  it('names each piece and its edge', () => {
    expect(piecesOf(AFTER).map((p) => p.part)).toEqual(['crest', 'tl', 'top', 'bottom', 'right']);
  });
});
