/**
 * Window measurables, read from the stylesheets and selected art, so a window
 * that drops under a number fails here and nobody has to look:
 *   1. text contrast: every `color:` a window's CSS sets reads at 4.5:1 or more on the ground it is drawn on;
 *   2. tap targets in landscape, including the approved short outfit slots;
 *   3. frame colours: the frame, plaque and wear artwork use the four colour roles.
 * The window layout checks cover the structure and declared geometry. Rendered
 * pixels and computed boxes still need the browser.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { ANTIQUE_GOLD, UI_CAST_HIGHLIGHT, hexToRgb } from '../src/kit/palette';
import { REPO_ROOT } from '../src/load';

const SRC = join(REPO_ROOT, 'game', 'src');
const WINDOW_ART = join(REPO_ROOT, 'game', 'public', 'ui', 'window');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');
const FILES = ['ui/theme.css', 'ui/kit.css', 'ui/bagwin.css', 'ui/tree.css', 'ui/settings.css', 'style.css'] as const;
const PHONE = 844;
/** Rules no code uses (grep game/src: no hit outside the stylesheet); they would fail 4.5:1 and draw nowhere. */
const WINDOW_ROOT = /(^|[\s(,])\.(panel|dialog|title-box|title-screen|levelup|signup|ui-window)\b/;
const UNUSED = ['.sig-carved'];

interface Rule {
  file: string;
  media: string;
  selectors: string[];
  decl: Record<string, string>; // the last value of each property in the rule
}

/** A small CSS reader: rules with their @media, comments dropped, selector lists split at top-level commas. */
function rules(file: string): Rule[] {
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const walk = (s: string, media: string) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let k = open + 1;
      while (depth && k < s.length) {
        if (s[k] === '{') depth++;
        else if (s[k] === '}') depth--;
        k++;
      }
      const head = s.slice(i, open).trim();
      const body = s.slice(open + 1, k - 1);
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@')) {
        const selectors: string[] = [];
        let level = 0;
        let cur = '';
        for (const ch of head) {
          if (ch === '(') level++;
          if (ch === ')') level--;
          if (ch === ',' && !level) {
            selectors.push(cur.replace(/\s+/g, ' ').trim());
            cur = '';
          } else cur += ch;
        }
        selectors.push(cur.replace(/\s+/g, ' ').trim());
        const decl: Record<string, string> = {};
        // a data URI holds ';' and ':' inside quotes, so split on ';' outside "..." only
        for (const d of body.match(/(?:[^;"]|"[^"]*")+/g) ?? []) {
          const c = d.indexOf(':');
          if (c > 0) decl[d.slice(0, c).trim()] = d.slice(c + 1).trim();
        }
        out.push({ file, media, selectors, decl });
      }
      i = k;
    }
  };
  walk(css, '');
  return out;
}

const ALL = FILES.flatMap(rules);

/** True when the rule applies at the 844 px landscape phone. */
function onPhone(media: string): boolean {
  const min = /min-width:\s*(\d+)px/.exec(media);
  const max = /max-width:\s*(\d+)px/.exec(media);
  return (!min || Number(min[1]) <= PHONE) && (!max || Number(max[1]) >= PHONE);
}

/** The custom properties: :root, then the block that remaps the site's tokens inside a window. */
const vars: Record<string, string> = {};
for (const r of ALL) {
  if (r.selectors.some((s) => s === ':root' || s === '.panel' || s === '.dialog' || s === '.title-screen')) {
    for (const [k, v] of Object.entries(r.decl)) if (k.startsWith('--')) vars[k] = v;
  }
}

/** A colour value to hex through var() chains, or undefined when it is not a plain colour here. */
function hexOf(value: string | undefined, depth = 0): string | undefined {
  if (!value || depth > 6) return undefined;
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  const m = /^var\((--[a-z0-9-]+)\)$/.exec(v);
  return m ? hexOf(vars[m[1]!], depth + 1) : undefined;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

function coloursOf(file: string, insetX = 0, insetY = 0): string[] {
  const png = PNG.sync.read(readFileSync(join(WINDOW_ART, file)));
  const colours = new Set<number>();
  for (let y = insetY; y < png.height - insetY; y++) {
    for (let x = insetX; x < png.width - insetX; x++) {
      const i = (y * png.width + x) * 4;
      if (png.data[i + 3] === 255) colours.add(png.data.readUIntBE(i, 3));
    }
  }
  return [...colours].map((rgb) => `#${rgb.toString(16).padStart(6, '0')}`);
}

const plaqueGrounds = coloursOf('plaque-p2.png', 24, 9);
const wearGrounds = coloursOf('a2-warm.png');

/** Bound the two A2+D45 layers even over white scenery. Round both blends up for an 8-bit display. */
function lightestWearGrounds(): string[] {
  const windowRule = ALL.find((r) => r.selectors.includes('.ui-window'));
  const alpha = Number(windowRule?.decl['--ui-wear-opacity']);
  const css = read('ui/theme.css');
  const brightness = Number(/brightness\(([\d.]+)\);/.exec(css)?.[1]);
  const cap = Number(/slope='([\d.]+)'\/>\s*<\/feComponentTransfer><\/filter>/.exec(css)?.[1]);
  if (![alpha, brightness, cap].every((value) => value > 0 && value < 1)) {
    throw new Error('The wear opacity and backdrop limits must be fractions');
  }
  const backdrop = 255 * Math.max(brightness, cap);
  const base = hexToRgb(vars['--ui-black']!).map((c) => Math.ceil(c * alpha + backdrop * (1 - alpha)));
  return wearGrounds.map((paint) => {
    const channels = hexToRgb(paint).map((c, i) => Math.ceil(c * alpha + base[i]! * (1 - alpha)));
    return `#${channels.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  });
}

const GROUNDS = [vars['--ui-black']!, vars['--ui-well']!, ...lightestWearGrounds()];

/** The window groups the stylesheets split into (the brief's windows, by the file that dresses them). */
const GROUP_OF: Record<string, string> = {
  'ui/theme.css': 'shared frame, buttons, tabs, dialogue, title',
  'ui/kit.css': 'bag, shop, stall, journal, map, outfit',
  'ui/bagwin.css': 'the gear window: outfit and bag grid',
  'ui/tree.css': 'skill tree',
  'ui/settings.css': 'settings and controls',
  'style.css': 'panels, dialogue, title, sign-up, level-up',
};

describe('the window theme, measured from the stylesheets', () => {
  it('reads at 4.5:1 or more on the specified ground, including wear and the cast plaque', () => {
    const lowest: Record<string, { c: number; at: string }> = {};
    let checked = 0;
    for (const r of ALL) {
      if (/^\s*(\.(hud|tracker|toast|meter|chip)\b|html|body)/.test(r.selectors[0]!) || UNUSED.includes(r.selectors[0]!)) continue; // the HUD has its own test; the page is not a window
      // style.css also dresses the page, banners and touch pads, drawn outside any window on the site's own tokens:
      // only its rules that name a window (or sit in a window's own sheet) are measured here
      if (r.file === 'style.css' && !r.selectors.some((x) => WINDOW_ROOT.test(x))) continue;
      const text = hexOf(r.decl['color']);
      if (!text) continue;
      // a rule that paints its own ground (a gold fill, a plate) is measured on that ground
      const own = hexOf(r.decl['background']) ?? hexOf(r.decl['background-color']);
      const grounds = own ? [own] : r.selectors.some((s) => ['.ui-plaque', '.window-entry.ui-plaque', '.tree-hover b'].includes(s)) ? plaqueGrounds : GROUNDS;
      for (const g of grounds) {
        const c = contrast(text, g);
        checked++;
        const group = GROUP_OF[r.file]!;
        if (!lowest[group] || c < lowest[group]!.c) lowest[group] = { c, at: `${r.selectors[0]} ${text} on ${g}` };
      }
    }
    expect(checked, 'the reader found the colours').toBeGreaterThan(40);
    for (const [group, { c, at }] of Object.entries(lowest)) expect(c, `${group}: ${at}`).toBeGreaterThanOrEqual(4.5);
  });

  /** What each window offers to tap: the selector as the CSS writes it, and the axes it must size (h = height, hw = both, w = width only: its height is the row's). */
  const TAPS: Record<string, [string, 'h' | 'hw' | 'w'][]> = {
    'shared (buttons, tabs, close, plus)': [
      ['.ui-btn', 'hw'], ['.ui-tab', 'h'], ['.kit-btn', 'h'], ['.btn.tab', 'hw'], ['.panel header .btn.close', 'hw'], ['.window-menu .btn.close', 'hw'], ['.btn.plus', 'hw'],
      [':is(.panel, .dialog, .title-box) .btn:not(.tab, .option)', 'hw'],
    ],
    'window menu': [['.window-entry', 'hw']],
    'bag and outfit': [['.kit-slot:not(.worn-stage .kit-slot)', 'hw'], ['.kit-toggle button', 'hw'], ['.kit-filter', 'hw'], ['.kit-cell', 'h']],
    'gear bag (bagwin.css)': [['.bw-filter', 'hw'], ['.bw-sort', 'hw'], ['.bw-hunged', 'hw']],
    'shop and stall': [['.shop-slot', 'h'], ['.shop-price input', 'hw']],
    'skill tree': [['.panel.skills .tree-tools .btn', 'hw'], ['.tree-slot', 'h'], ['.tree-keys summary', 'h'], ['.tree-key', 'h'], ['.panel.skills .tree-key .tree-plus', 'w']],
    map: [['.map-row', 'h']],
    'settings and controls': [['.panel.settings .btn.set-opt', 'hw'], ['.panel.settings .btn.set-switch', 'hw']],
    'journal, level-up, races': [['.choice', 'h'], ['.choice-plus', 'hw']],
    dialogue: [['.dialog .dialog-options .btn.option', 'h']],
    'title and sign-up': [['input.name', 'h']],
  };

  /** The value a property resolves to for a selector on a phone: the last rule that names it and the property. */
  function sized(selector: string, prop: string): number {
    let value = 0;
    for (const r of ALL) {
      // a phone's own rule (`.touch-on <selector>`, style.css) counts as the selector's rule on a phone: the selector exactly, never a sibling that shares its start
      if (!onPhone(r.media) || !r.selectors.some((x) => x === selector || x === '.touch-on ' + selector)) continue;
      const m = /^(\d+(?:\.\d+)?)px$/.exec(r.decl[prop] ?? '');
      if (m) value = Number(m[1]);
    }
    return value;
  }

  it('gives window controls a 48 px target, with the approved short outfit slots in landscape', () => {
    let count = 0;
    for (const [window, taps] of Object.entries(TAPS)) {
      for (const [selector, axes] of taps) {
        if (axes !== 'w') {
          const h = Math.max(sized(selector, 'min-height'), sized(selector, 'height'));
          expect(h, `${window}: ${selector} height`).toBeGreaterThanOrEqual(48);
          count++;
        }
        if (axes !== 'h') {
          const w = Math.max(sized(selector, 'min-width'), sized(selector, 'width'));
          expect(w, `${window}: ${selector} width`).toBeGreaterThanOrEqual(48);
          count++;
        }
      }
    }
    expect(count, 'the list was read').toBeGreaterThan(35);
    expect(sized('.worn-stage .kit-slot', 'height')).toBe(34);
  });

  it('draws the frame in four roles only: the black, the well, the gold and the paper', () => {
    const roles: Record<string, string[]> = {
      black: ['#131220'],
      well: ['#0c0b12'],
      gold: [...ANTIQUE_GOLD.steps, UI_CAST_HIGHLIGHT],
      paper: ['#f5f4ef', '#c6cad6'],
    };
    const role = (hex: string) => Object.keys(roles).find((k) => roles[k]!.includes(hex));
    const frame = ALL.filter((r) => r.file === 'ui/theme.css' && r.selectors.some((s) => /^\.ui-(window|plaque|rule|group)\b/.test(s)));
    expect(frame.length).toBeGreaterThan(3);
    const used = new Set<string>();
    for (const r of frame) {
      for (const [p, v] of Object.entries(r.decl)) {
        if (p.startsWith('--')) continue;
        for (const m of v.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
          const hex = hexOf(`var(${m[1]})`);
          if (hex) used.add(hex);
        }
      }
    }
    for (const match of read('ui/theme.css').matchAll(/url\('\/ui\/window\/([^']+)'\)/g)) {
      for (const colour of coloursOf(match[1]!)) used.add(colour);
    }
    const found = new Set<string>();
    for (const hex of used) {
      expect(role(hex), `frame colour ${hex} is in no role`).toBeDefined();
      found.add(role(hex)!);
    }
    expect(found.size, `frame roles used: ${[...found].join(', ')}`).toBeLessThanOrEqual(4);
    expect(found.has('gold') && found.has('black')).toBe(true);
  });

  it('puts every window inside that frame', () => {
    const builders: [string, string][] = [
      ['ui/panels.ts', 'panel ui-window'], // bag, journal, map, menu, settings, controls, credits, feedback
      ['ui/dialog.ts', 'dialog ui-window'],
      ['ui/title.ts', 'title-box ui-window'],
      ['ui/signup.ts', 'signup ui-window'],
      ['ui/levelup.ts', 'levelup ui-window'],
    ];
    for (const [file, cls] of builders) expect(read(file), `${file} wears the frame`).toContain(cls);
  });
});


describe('the picked window layout', () => {
  const panels = read('ui/panels.ts');
  const ui = read('ui/ui.ts');

  it('only mounts the top menu in a window and shows it for the top layer', () => {
    const panelBuilder = panels.slice(panels.indexOf('function panel('), panels.indexOf('export function openSkills'));
    expect(panelBuilder).toMatch(/layer\.menu = h\('nav', \{ class: 'window-menu'/);
    expect(panelBuilder).toContain('el.prepend(layer.menu)');
    expect(ui).toMatch(/if \(menu\) menu\.hidden = true;[\s\S]*this\.layers\.push\(layer\)/);
    expect(ui).toMatch(/layer\.el\.remove\(\);[\s\S]*if \(menu\) menu\.hidden = false/);
    expect(read('style.css')).toMatch(/\[hidden\]\s*\{\s*display:\s*none !important/);
    expect(ui.slice(ui.indexOf('constructor('), ui.indexOf('get blocking'))).not.toContain('window-menu');
  });

  it('gives a window with no header of its own a Close in the top menu, last, for a phone to close it by (phone-bag-close)', () => {
    const panelBuilder = panels.slice(panels.indexOf('function panel('), panels.indexOf('export function openSkills'));
    expect(panelBuilder).toMatch(/if \(!header\) layer\.menu\.append\(button\('Close', \(\) => ui\.pop\(layer\), 'close small'\)\)/);
    expect(panelBuilder.indexOf('layer.menu.append(button(')).toBeLessThan(panelBuilder.indexOf('el.prepend(layer.menu)'));
    for (const name of ['Gear', 'Skills', 'Trader']) expect(panels).toMatch(new RegExp(`panel\\(ui, '${name}',[^\\n]*header: false`));
    expect(panels).toMatch(/panel\(ui, title, 'shop dock-window split-window', \{ header: false \}\)/);
  });

  it('docks Gear from the menu to the right and bottom edges', () => {
    expect(panels).toContain("panel(ui, 'Gear', 'bag dock-window split-window bagwin'");
    const dock = ALL.find((r) => !r.media && r.selectors.includes('.panel.dock-window'));
    expect(dock?.decl).toMatchObject({
      position: 'fixed', top: 'var(--window-bar)', right: '0', bottom: '0', width: '26vw',
      height: 'calc(100dvh - var(--window-bar))',
    });
    const phone = ALL.find((r) => r.media === '@media (max-width: 899px)' && r.selectors.includes('.panel.dock-window'));
    expect(phone?.decl.width).toBe('54vw');
    expect(panels).toMatch(/class: 'window-cell window-top'[\s\S]*class: 'window-cell window-bottom'/);
  });

  it('opens Skills independently and mounts item words in a hidden floating plaque', () => {
    expect(panels).toContain("['Skills', openSkills]");
    expect(panels).toContain("panel(ui, 'Skills', 'skills'");
    expect(ALL.find((r) => r.selectors.includes('.panel.skills'))?.decl).toMatchObject({
      position: 'fixed', inset: 'var(--window-bar) 0 0', width: '100%',
      height: 'calc(100dvh - var(--window-bar))',
    });
    expect(panels).not.toMatch(/kit-tabs|kit-detail|detail kit-card/);
    expect(read('ui/tree.ts')).not.toMatch(/class: 'tree-(side|schools|phone-side)'/);
    expect(panels).toContain("class: 'item-plaque panel', hidden: true");
    expect(ALL.find((r) => r.selectors.includes('.panel.item-plaque'))?.decl.position).toBe('fixed');
  });

  it('keeps near-black out of the main CSS panel fills', () => {
    // A CSS colour check for broad surfaces. It includes the darkest blend over scenery,
    // leaving glyph ink, fine borders, shadows and the painted tree landscape to the still.
    const fills: [string, string][] = [
      ['.window-menu', 'background'],
      ['.panel.ui-window:where(.dock-window, .settings, .map, .menu)', 'background'],
      ['.panel.skills', 'background'],
      ['.panel.split-window', '--kit-socket'],
      ['.panel.split-window', '--kit-paper'],
      ['.panel.split-window', '--kit-wood-dark'],
      ['.panel.split-window', '--kit-canvas'],
      ['.panel.split-window', '--kit-plate'],
      ['.worn-stage', 'background'],
      ['.tree-hover', 'background'],
      ['.tree-label', 'background'],
      ['.map-chart', 'background'],
      ['.map-row.on', 'background'],
      ['.panel.shop .shop-jump', 'background-color'],
    ];
    const colors = fills.map(([selector, property]) => {
      const fill = ALL.find((r) => !r.media && r.selectors.includes(selector) && r.decl[property])?.decl[property];
      const mix = /^color-mix\(in srgb, (var\(--[a-z0-9-]+\)) (\d+)%, transparent\)$/.exec(fill ?? '');
      const base = hexOf(mix ? mix[1] : fill);
      if (!base) throw new Error(`Missing CSS fill for ${selector} ${property}`);
      if (!mix) return base;
      const dock = ALL.find((r) => r.selectors.includes('.panel.ui-window:where(.dock-window, .settings, .map, .menu)'));
      const dockAlpha = Number(/ (\d+)%, transparent\)$/.exec(dock?.decl.background ?? '')?.[1]) / 100;
      const under = selector === '.worn-stage' || property === '--kit-socket'
        ? hexToRgb(vars['--ui-gold-2']!).map((c) => Math.floor(c * dockAlpha))
        : [0, 0, 0];
      const alpha = Number(mix[2]) / 100;
      return '#' + hexToRgb(base).map((c, i) => Math.round(c * alpha + under[i]! * (1 - alpha)).toString(16).padStart(2, '0')).join('');
    });
    const nearBlack = colors.filter((c) => luminance(c) < ((12 + 16) / 116) ** 3);
    expect(nearBlack.length / colors.length, nearBlack.join(', ')).toBeLessThanOrEqual(0.05);
  });

  it('sinks the wells and the item card in a warm near-black, never a blue one (the owner, 08.12)', () => {
    // the surface stays warm (above); only what is sunk into it, and the card, go dark
    const kit = ALL.filter((r) => r.file === 'ui/kit.css' && !r.media);
    const chrome = kit.find((r) => r.selectors.includes('.panel.item-plaque') && r.decl['--chrome-well'])?.decl['--chrome-well'];
    expect(chrome).toBe('color-mix(in srgb, var(--ui-gold-1) 36%, black)');
    const [r, g, b] = hexToRgb(vars['--ui-gold-1']!);
    expect(r!).toBeGreaterThan(g!);
    expect(g!).toBeGreaterThan(b!);
    const well = kit.find((rule) => rule.selectors.some((s) => s.includes('.kit-cell, .worn-stage .kit-slot')) && rule.decl.background);
    expect(well?.decl.background).toBe('var(--chrome-well)');
    expect(kit.find((rule) => rule.selectors.includes('.panel.item-plaque') && rule.decl.background)?.decl.background).toContain('var(--chrome-well)');
  });

  it('keeps the window text palette readable over the warm wear even on light scenery', () => {
    const dock = ALL.find((r) => r.selectors.includes('.panel.ui-window:where(.dock-window, .settings, .map, .menu)'));
    const groundAlpha = Number(/ (\d+)%, transparent\)$/.exec(dock?.decl.background ?? '')?.[1]) / 100;
    const brightness = Number(/brightness\(([\d.]+)\)/.exec(dock?.decl['backdrop-filter'] ?? '')?.[1]);
    const wearAlpha = Number(ALL.find((r) => r.selectors.includes('.ui-window'))?.decl['--ui-wear-opacity']);
    const base = hexToRgb(vars['--ui-gold-2']!).map((c) => Math.ceil(c * groundAlpha + 255 * brightness * (1 - groundAlpha)));
    const visible = wearGrounds.map((paint) => '#' + hexToRgb(paint).map((c, i) => (
      Math.round(c * wearAlpha + base[i]! * (1 - wearAlpha)).toString(16).padStart(2, '0')
    )).join(''));
    for (const token of ['--ui-gold-6', '--ui-paper', '--ui-paper-soft', '--ui-good', '--ui-warn', '--ui-rarity-rare', '--ui-rarity-legendary']) {
      const worst = Math.min(...visible.map((ground) => contrast(vars[token]!, ground)));
      expect(worst, token).toBeGreaterThanOrEqual(4.5);
    }
  });
});
