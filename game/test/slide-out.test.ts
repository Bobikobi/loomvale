import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { slideOut } from '../src/ui/slide-out';

/** One element of the page, as far as slideOut touches it. */
function box(over: Record<string, unknown> = {}) {
  let finish = (): void => undefined;
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  return { el: { hidden: false, animate: vi.fn(() => ({ finished })), ...over }, finish };
}

function page(motion: 'full' | 'reduced', phoneAsks = false) {
  vi.stubGlobal('document', { documentElement: { dataset: { motion } } });
  vi.stubGlobal('matchMedia', () => ({ matches: phoneAsks }));
  vi.stubGlobal('window', { setTimeout: globalThis.setTimeout });
}

function layerOf(gear: unknown, ...others: { hidden: boolean }[]) {
  const layer = { inert: false, style: { pointerEvents: '' }, children: [...others, gear].filter(Boolean), querySelector: () => gear ?? null, remove: vi.fn() };
  return layer as unknown as HTMLElement & typeof layer;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the Gear window slides out', () => {
  it('leaves by itself, takes no press on its way and hides the menu bar at once', async () => {
    page('full');
    const gear = box();
    const menu = { hidden: false };
    const layer = layerOf(gear.el, menu);
    expect(slideOut(layer)).toBe(true);
    expect([layer.inert, layer.style.pointerEvents, menu.hidden, gear.el.hidden]).toEqual([true, 'none', true, false]);
    expect(layer.remove).not.toHaveBeenCalled();
    gear.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(layer.remove).toHaveBeenCalled();
  });

  it('is taken away by the timer when the animation never ends', () => {
    vi.useFakeTimers();
    page('full');
    const layer = layerOf(box().el);
    slideOut(layer);
    vi.advanceTimersByTime(1000);
    expect(layer.remove).toHaveBeenCalled();
  });

  it('does nothing with motion off, for another window and where the browser cannot animate', () => {
    page('reduced');
    expect(slideOut(layerOf(box().el))).toBe(false);
    page('full', true);
    expect(slideOut(layerOf(box().el))).toBe(false);
    page('full');
    expect(slideOut(layerOf(undefined))).toBe(false);
    expect(slideOut(layerOf(box({ animate: undefined }).el))).toBe(false);
  });
});

describe('the Gear window in motion (bagwin.css)', () => {
  const css = readFileSync(new URL('../src/ui/bagwin.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('moves only under both allowances: the phone asks for no less and the player did not turn it off', () => {
    const open: string[] = [];
    const moving: { media: string; selector: string }[] = [];
    for (const m of css.matchAll(/([^{}]*)([{}])/g)) {
      if (m[2] === '{') { open.push(m[1]!.split(';').at(-1)!.trim()); continue; }
      const selector = open.pop()!;
      if (/^\s*(animation|animation-delay|transition)\s*:/m.test(m[1]!)) moving.push({ media: open.join(' '), selector });
    }
    expect(moving.length).toBeGreaterThan(5);
    for (const r of moving) {
      expect(r.media, r.selector).toContain('prefers-reduced-motion: no-preference');
      expect(r.selector).toContain(":root:not([data-motion='reduced'])");
    }
  });

  it('lights the frame by the same pictures at the same places as it is drawn', () => {
    const list = (rule: string, prop: string) => new RegExp(`${rule.replace(/[.>]/g, '\\$&')} \\{[^}]*?${prop}:([^;]*);`).exec(css)?.[1]?.replace(/\s+/g, ' ').trim();
    const frame = list('.panel.bagwin::after', 'background');
    expect(frame).toContain('crest.png');
    expect(list('.panel.bagwin > .bw-light', 'mask')).toBe(frame);
  });
});
