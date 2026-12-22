import { readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RICH } from '../src/config';
import { startPerf } from '../src/perf';
import { SETTINGS_KEY, readSettings } from '../src/settings';
import { SettingsApplier, applyDisplay, type Root } from '../src/settings-apply';
import { settingsBody } from '../src/ui/settings-window';

function mem(): Storage & { store: Record<string, string> } {
  const store: Record<string, string> = {};
  return {
    store,
    get length() { return Object.keys(store).length; },
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => void (store[k] = v),
    removeItem: (k) => void delete store[k],
    clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    key: (i) => Object.keys(store)[i] ?? null,
  };
}

/** A loop that answers like Phaser's: setFPSLimit(n) restarts it, and actualFps is the rate it then draws at, never above the screen's. */
function fakeLoop(screenHz: number) {
  const loop = {
    fpsLimit: 0,
    actualFps: screenHz,
    setFPSLimit(n: number): Phaser.Core.TimeStep {
      loop.fpsLimit = n;
      // Phaser smooths actualFps over a second of frames; the fake lands on the new rate after 1000 ms
      loop.settleAt = clock.now + 1000;
      loop.target = n === 0 ? screenHz : Math.min(n, screenHz);
      // The settings applier does not use the chainable return value.
      return loop as unknown as Phaser.Core.TimeStep;
    },
    settleAt: 0,
    target: screenHz,
  };
  const clock = { now: 0 };
  const advance = (ms: number) => {
    clock.now += ms;
    if (clock.now >= loop.settleAt) loop.actualFps = loop.target;
  };
  return { loop, advance, clock };
}

function setup(storage = mem(), hz = 120) {
  const perf = startPerf('', storage);
  perf.device = { tier: 'high', headless: false, phone: true, refreshHz: hz, p50: 3, p95: 4, gpuClass: 'mobile' };
  const { loop, advance, clock } = fakeLoop(hz);
  const root: Root = { dataset: {} };
  const apply = new SettingsApplier({ perf, game: { loop }, storage, root, richFromUrl: false });
  return { apply, perf, loop, advance, clock, root, storage };
}

class MiniNode {
  children: MiniNode[] = [];
  constructor(private readonly ownText = '') {}
  append(...nodes: MiniNode[]): void { this.children.push(...nodes); }
  replaceChildren(...nodes: MiniNode[]): void { this.children = nodes; }
  get textContent(): string { return this.ownText + this.children.map((n) => n.textContent).join(''); }
}

class MiniElement extends MiniNode {
  className = '';
  readonly attributes: Record<string, string> = {};
  private readonly listeners: Record<string, ((event: { stopPropagation(): void }) => void)[]> = {};
  constructor(readonly tagName: string) { super(); }
  setAttribute(name: string, value: string): void { this.attributes[name] = value; }
  addEventListener(name: string, listener: EventListener): void {
    (this.listeners[name] ??= []).push(listener as unknown as (event: { stopPropagation(): void }) => void);
  }
  click(): void { for (const listener of this.listeners.click ?? []) listener({ stopPropagation() {} }); }
}

function miniDom(): void {
  vi.stubGlobal('Node', MiniNode);
  vi.stubGlobal('document', {
    createElement: (tag: string) => new MiniElement(tag),
    createTextNode: (text: string) => new MiniNode(text),
  });
}

function elements(root: MiniNode): MiniElement[] {
  const out: MiniElement[] = [];
  for (const child of root.children) {
    if (child instanceof MiniElement) out.push(child);
    out.push(...elements(child));
  }
  return out;
}

afterEach(() => vi.unstubAllGlobals());

describe('the frame cap', () => {
  it('changes actualFps within 2 s of the press', () => {
    const t = setup();
    expect(t.loop.actualFps).toBe(120);
    t.apply.set({ frameCap: 30 });
    t.advance(2000);
    expect(t.loop.actualFps).toBe(30);
    t.apply.set({ frameCap: 'max' });
    t.advance(2000);
    expect(t.loop.actualFps).toBe(120);
  });
  it('Auto on this device shows what it resolved to', () => {
    const t = setup();
    expect(t.apply.qualityAuto()).toBe('Auto - high');
    expect(t.apply.capAuto()).toBe('Auto - 120 Hz');
  });
});

describe('settings survive a reload', () => {
  it('a change is kept and read back by the next launch', () => {
    const storage = mem();
    const t = setup(storage);
    const chosen = {
      quality: 'low', frameCap: 60, reducedMotion: true, textSize: 20, stickSide: 'right', buttonSize: 'small',
    } as const;
    t.apply.set(chosen);
    expect(JSON.parse(storage.store[SETTINGS_KEY]!)).toEqual(chosen);
    const next = startPerf('', storage);
    expect(next.settings).toEqual(chosen);
    expect(readSettings(storage)).toEqual(next.settings);
  });
  it('Reset to Auto clears the record and every row is Auto again', () => {
    const t = setup();
    t.apply.set({ quality: 'low', textSize: 18 });
    t.apply.reset();
    expect(t.storage.store[SETTINGS_KEY]).toBeUndefined();
    expect(t.apply.settings).toEqual({
      quality: 'auto', frameCap: 'auto', reducedMotion: false, textSize: 16, stickSide: 'left', buttonSize: 'medium',
    });
    expect(t.root.dataset.textSize).toBe('16');
    expect(t.root.dataset.stickSide).toBe('left');
  });
});

describe('applied at once', () => {
  it('hands the resolved quality and frame cap to the 3D renderer', () => {
    const { storage, root, perf } = setup();
    const applyGraphics = vi.fn();
    const apply = new SettingsApplier({ perf, storage, root, richFromUrl: false, applyGraphics });
    apply.set({ quality: 'medium', frameCap: 30, reducedMotion: true, textSize: 18 });
    expect(applyGraphics).toHaveBeenLastCalledWith({ quality: 'medium', frameCap: 30 });
    expect(root.dataset).toMatchObject({ motion: 'reduced', textSize: '18' });
    expect(readSettings(storage)).toMatchObject({ quality: 'medium', frameCap: 30 });
    apply.reset();
    expect(applyGraphics).toHaveBeenLastCalledWith({ quality: 'high', frameCap: 120 });
  });

  it('the quality groups and the page attributes follow the press', () => {
    const t = setup();
    t.apply.set({ quality: 'low' });
    expect(RICH).toEqual({ detail: false, motion: false, motionFull: false, light: false });
    t.apply.set({ quality: 'high', textSize: 18 });
    expect(RICH.motion).toBe(true);
    expect(t.root.dataset.textSize).toBe('18');
    t.apply.set({ stickSide: 'right', buttonSize: 'large' });
    expect(t.root.dataset.stickSide).toBe('right');
    expect(t.root.dataset.buttonSize).toBe('large');
  });
  it('reduced motion set by the player wins; unset, the phone decides', () => {
    const root: Root = { dataset: {} };
    const base = { quality: 'auto', frameCap: 'auto', textSize: 16, stickSide: 'left', buttonSize: 'medium' } as const;
    applyDisplay(root, { ...base, reducedMotion: false }, false);
    expect(root.dataset.motion).toBe('full');
    applyDisplay(root, { ...base, reducedMotion: false }, true);
    expect(root.dataset.motion).toBe('reduced');
    applyDisplay(root, { ...base, reducedMotion: true }, false);
    expect(root.dataset.motion).toBe('reduced');
  });
});

describe('the Controls section', () => {
  it('shows only with touch controls, and a choice applies once and redraws as selected', () => {
    miniDom();
    const desktop = settingsBody(setup().apply, undefined, undefined, false) as unknown as MiniElement;
    expect(elements(desktop).filter((el) => el.tagName === 'h3').map((el) => el.textContent)).not.toContain('Controls');

    const t = setup();
    const set = vi.spyOn(t.apply, 'set');
    const touch = settingsBody(t.apply, undefined, undefined, true) as unknown as MiniElement;
    expect(elements(touch).filter((el) => el.tagName === 'h3').map((el) => el.textContent)).toContain('Controls');
    const right = elements(touch).find((el) => el.tagName === 'button' && el.textContent === 'Right');
    expect(right).toBeDefined();
    right!.click();
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith({ stickSide: 'right' });
    expect(t.apply.settings.stickSide).toBe('right');
    const selected = elements(touch).find((el) => el.tagName === 'button' && el.textContent === 'Right');
    expect(selected?.className.split(' ')).toContain('on');
    expect(selected?.attributes['aria-checked']).toBe('true');
  });
});

describe('the window keeps the floor at every text size (G29)', () => {
  const css = readFileSync(new URL('../src/ui/settings.css', import.meta.url), 'utf8');
  const theme = readFileSync(new URL('../src/ui/theme.css', import.meta.url), 'utf8');
  const px = (v: string): number => {
    const m = /^calc\((\d+)px \* (\d+) \/ (\d+)\)$/.exec(v.trim());
    return m ? (Number(m[1]) * Number(m[2])) / Number(m[3]) : Number.parseFloat(v);
  };
  const sizes = (block: string): Record<string, number> =>
    Object.fromEntries([...block.matchAll(/(--(?:ui|kit)-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1]!, px(m[2]!)]));

  it('no size is under 16 px at 16, 18 or 20, and 20 scales the largest by 1.25', () => {
    const base = sizes(/:root\s*\{([^}]*)\}/.exec(theme)![1]!);
    const sets = [16, 18, 20].map((n) => (n === 16 ? base : { ...base, ...sizes(new RegExp(`data-text-size='${n}'\\]\\s*\\{([^}]*)\\}`).exec(css)![1]!) }));
    for (const set of sets) {
      for (const name of ['--ui-title', '--ui-text', '--ui-group', '--ui-big', '--kit-text', '--kit-text-s', '--kit-text-l']) {
        expect(set[name], name).toBeGreaterThanOrEqual(16);
      }
    }
    expect(sets[2]!['--kit-text-s']).toBe(20);
    expect(sets[2]!['--ui-big']).toBeCloseTo(33.75);
  });
  it('every font in the window\'s rules is a kit size, and every control is 44 px or more', () => {
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const m of rule[2]!.matchAll(/font(?:-size)?:[^;]*?\b(\d+)px/g)) expect(Number(m[1]), rule[1]!.trim()).toBeGreaterThanOrEqual(16);
    }
    const control = /\.set-opt,[^{]*\{([^}]*)\}/.exec(css)![1]!;
    expect(control).toMatch(/min-height:\s*44px/);
    expect(control).toMatch(/min-width:\s*44px/);
  });
  it('uses regular hyphens only', () => {
    for (const f of ['settings.css', 'settings-window.ts']) expect(readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8')).not.toMatch(/[\u2013\u2014]/);
  });

  it('draws the Text size choices as 16, 18 and 20 in a face with distinct digits', () => {
    miniDom();
    const body = settingsBody(setup().apply, undefined, undefined, false) as unknown as MiniElement;
    const group = elements(body).find((el) => el.attributes['aria-label'] === 'Text size');
    expect(group?.children.map((child) => child.textContent)).toEqual(['16', '18', '20']);
    expect(css).toMatch(/\.panel\.settings\s+\.text-size-options\s+\.set-opt\s*{[^}]*font-family:\s*'Atkinson Hyperlegible Next'/s);
  });

  it('the distinct-digit face wins over the window\'s own font shorthand', () => {
    // .panel.settings .btn.set-opt sets `font: ... var(--font)` (Jersey 15), whose 6 reads as 8; the face rule
    // must be at least as specific and come after it, or the shorthand puts the 6 back and 16 reads as 18.
    const cls = (sel: string) => (sel.match(/\.[\w-]+/g) ?? []).length;
    const shorthand = css.indexOf('font: 400 var(--kit-text) / 1 var(--font)');
    const face = css.indexOf("font-family: 'Atkinson Hyperlegible Next', sans-serif");
    expect(face).toBeGreaterThan(shorthand);
    expect(cls('.panel.settings .text-size-options .set-opt')).toBeGreaterThanOrEqual(cls('.panel.settings .btn.set-opt'));
  });
});

describe("the stored preferences reach the rules the phone's own setting reaches", () => {
  const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const settings = read('ui/settings.css');
  /** every selector the stylesheets still its animations for under prefers-reduced-motion: reduce */
  const reduced = (css: string): string[] => {
    const out: string[] = [];
    for (const m of css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{/g)) {
      let depth = 1;
      let i = m.index! + m[0].length;
      const start = i;
      while (depth > 0) {
        depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
        i++;
      }
      const body = css.slice(start, i - 1).replace(/\/\*[\s\S]*?\*\//g, '');
      for (const r of body.matchAll(/([^{}]+)\{/g)) out.push(...r[1]!.split(',').map((x) => x.trim()));
    }
    return out;
  };
  it('mirrors every reduced-motion selector of style.css under the attribute', () => {
    const sels = reduced(read('style.css'));
    expect(sels.length).toBeGreaterThan(10);
    for (const sel of sels) expect(settings, sel).toContain(`:root[data-motion='reduced'] ${sel}`);
  });
  it('scales the px sizes of the windows (dialog, search, notes) with the chosen size', () => {
    for (const sel of ['.dialog-text', '.md p', '.version', '.row .muted', '.panel.search .search-row']) {
      expect(settings, sel).toContain(`:root[data-text-size='20'] ${sel}`);
    }
  });
});

