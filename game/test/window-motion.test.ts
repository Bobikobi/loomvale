/**
 * The windows' motion trial (`?winmotion=a|b`, ui/window-motion.ts): off, the page is today's; under reduced motion nothing runs;
 * no input waits for an opening; and opening and closing fast leaves one window and nothing behind.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { openBag, openSkills } from '../src/ui/panels';
import { layersOf, lightKeys, piecesOf, TIMING, variantOf } from '../src/ui/window-motion';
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
const animate = vi.fn(() => ({ onfinish: null }));

function start(search: string, reduced = false) {
  openPage();
  (page.win.location as { search: string }).search = search;
  vi.stubGlobal('getComputedStyle', (_: unknown, pseudo?: string) => (pseudo ? AFTER : { position: 'static' }));
  if (reduced) (page.doc as unknown as { documentElement: PageElement }).documentElement.dataset.motion = 'reduced';
  return openGame(bundle).ui;
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const rootData = () => (page.doc as unknown as { documentElement: PageElement }).documentElement.dataset;
const motionNodes = () => all('.wm-frame, .wm-light, .wm-leaving, .wm-building, .wm-rim, .wm-card-leaving');
const settle = () => vi.advanceTimersByTimeAsync(1000);

beforeEach(() => {
  vi.useFakeTimers();
  animate.mockClear();
  (PageElement.prototype as unknown as { animate: unknown }).animate = animate;
  Object.assign(PageElement.prototype, { cloneNode(this: PageElement) { const c = new PageElement(this.tagName); c.className = this.className; return c; } });
});
afterEach(() => { delete app.session; delete app.world; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the switch', () => {
  it('reads a and b and nothing else', () => {
    expect([variantOf('?winmotion=a'), variantOf('?x=1&winmotion=b'), variantOf('?winmotion=c'), variantOf('')]).toEqual(['a', 'b', undefined, undefined]);
  });

  it('off, adds no node and no mark, and a closed window is gone at once', async () => {
    const ui = start('');
    openBag(ui);
    await settle();
    expect(motionNodes()).toEqual([]);
    expect(rootData().winmotion).toBeUndefined();
    ui.closeAll();
    expect(all('.panel')).toEqual([]);
    expect(animate).not.toHaveBeenCalled();
  });

  it('keeps every style rule behind the page mark, and every movement behind both ways of asking for less motion', () => {
    const css = readFileSync(new URL('../src/ui/window-motion.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = css.replace(/@keyframes [\w-]+ \{(?:[^{}]*\{[^}]*\})*\s*\}/g, '');
    for (const [, selector] of rules.matchAll(/([^{};]+)\{/g)) {
      if (selector!.trim().startsWith('@media')) continue;
      for (const one of layersOf(selector!)) expect(one).toMatch(/^:root\[data-winmotion/);
    }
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

describe.each(['a', 'b'] as const)('direction %s', (v) => {
  it('dresses the frame while it opens, then keeps only the light', async () => {
    const ui = start(`?winmotion=${v}`);
    openBag(ui);
    await vi.advanceTimersByTimeAsync(0);
    expect(all('.wm-frame')).toHaveLength(1);
    expect(all('.wm-building')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(TIMING[v].open);
    expect(all('.wm-frame, .wm-building')).toEqual([]);
    expect(all('.wm-light')).toHaveLength(1);
    // four edges and the crest
    expect(animate).toHaveBeenCalledTimes(5);
  });

  it('takes a key at once, in the middle of the opening', async () => {
    const ui = start(`?winmotion=${v}`);
    openBag(ui);
    await vi.advanceTimersByTimeAsync(20);
    expect(all('.wm-frame')).toHaveLength(1);
    page.key('Escape');
    expect(ui.blocking).toBe(false);
  });

  it('closed while still opening, keeps the drawn frame off until it is gone', async () => {
    const ui = start(`?winmotion=${v}`);
    openBag(ui);
    await vi.advanceTimersByTimeAsync(TIMING[v].open - 20);
    ui.closeAll();
    await vi.advanceTimersByTimeAsync(40);
    expect(all('.wm-leaving .wm-building')).toHaveLength(1);
  });

  it('closed before it was dressed, dresses nothing late', async () => {
    const ui = start(`?winmotion=${v}`);
    openBag(ui);
    ui.closeAll();
    await vi.advanceTimersByTimeAsync(0);
    expect(all('.wm-light')).toEqual([]);
  });

  it('opens and closes ten times fast and leaves one window, then none', async () => {
    const ui = start(`?winmotion=${v}`);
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
    expect(all('.wm-light')).toHaveLength(1);
    ui.closeAll();
    await settle();
    expect(all('.panel.ui-window, .wm-leaving, .wm-light')).toEqual([]);
  });

  it('lets a closed window leave as no layer of the page, and drops it when another opens', async () => {
    const ui = start(`?winmotion=${v}`);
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
    const ui = start(`?winmotion=${v}`, true);
    openBag(ui);
    await vi.advanceTimersByTimeAsync(0);
    expect(motionNodes()).toEqual([]);
    ui.closeAll();
    expect(all('.panel')).toEqual([]);
    expect(animate).not.toHaveBeenCalled();
  });

  it('runs the light round the edge in order, without a seam', () => {
    const { edges, crest, duration } = lightKeys(v, 500, 1000);
    expect(duration).toBe(TIMING[v].period);
    expect(edges).toHaveLength(4);
    for (const keys of [...edges, crest]) {
      expect(keys[0]!.offset).toBe(0);
      expect(keys.at(-1)!.offset).toBe(1);
      expect(keys.at(-1)!.opacity).toBe(v === 'a' ? 0 : keys[0]!.opacity);
    }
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
