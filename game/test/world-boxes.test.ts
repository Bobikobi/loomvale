/**
 * The two boxes that stand on the world itself, the action prompt and the labels pinned to a place, wear frame D as the
 * HUD does (DECISIONS 2026-10-30). Read from the stylesheets: the rules that meet each box, in the cascade's order.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BUTTON_SCALE } from '../src/settings';

const read = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const style = read('style.css');
const theme = read('ui/theme.css');

type Decl = Record<string, string>;

/** The declarations of an element: every rule outside an at-rule with one of its selectors, the weaker selector first, then in the file's order. */
function styleOf(...selectors: string[]): Decl {
  const weight = (s: string): number => (s.match(/\.[\w-]+/g)?.length ?? 0) * 10 + (/::/.test(s) || /\s[a-z]+$/.test(s) ? 1 : 0);
  const flat = style.replace(/@[\w-]+[^{};]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const met: { w: number; at: number; body: string }[] = [];
  for (const m of flat.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const w = Math.max(-1, ...m[1]!.split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter((s) => selectors.includes(s)).map(weight));
    if (w >= 0) met.push({ w, at: m.index, body: m[2]! });
  }
  const out: Decl = {};
  for (const r of met.sort((a, b) => a.w - b.w || a.at - b.at)) {
    for (const d of r.body.split(';')) {
      const c = d.indexOf(':');
      if (c < 0) continue;
      const k = d.slice(0, c).trim();
      const v = d.slice(c + 1).trim();
      if (k === 'border') {
        // the shorthand sets the three sides' values and clears the border image, as the browser does
        const [width, line, ...colour] = v.split(' ');
        Object.assign(out, { 'border-width': width, 'border-style': line, 'border-color': colour.join(' ') });
        delete out['border-image'];
      } else out[k] = v;
    }
  }
  return out;
}

const PROMPT = ['.prompt'];
const LABEL = ['.signature', '.world-labels .signature'];
const STYLES = ['carved', 'painted', 'ink', 'gold', 'moss'].map((s) => [...LABEL, `.sig-${s}`]);
const EMPTY = [...LABEL, '.sig-ink', '.signature.empty', '.world-labels .signature.empty'];

/** The box's style, once it is seen to stand on the lacquer under the grain, with a clear border the hairline is laid in (`gold` false: a waiting sign's, its line taken out). */
function framed(selectors: string[], gold = true): Decl {
  const d = styleOf(...selectors);
  expect(d.background, selectors.join(' ')).toBe('var(--hud-ground) var(--hud-grain) repeat');
  expect(d['--hud-ground']).toBe('var(--ui-black)');
  expect(d['--hud-grain']).toBe('var(--ui-grain)');
  expect(d['--hud-line']).toBe('var(--ui-hud-line)');
  expect(d['border-image']).toBe('var(--hud-line) 3 / var(--hud-edge)');
  expect(d['border-image-source']).toBe(gold ? undefined : 'none');
  expect([d['border-style'], d['border-color']]).toEqual(['solid', 'transparent']);
  expect(d['box-shadow']).toBe('none');
  return d;
}

const hex = (token: string): string => new RegExp(`${token}:\\s*(#[0-9a-f]{6});`).exec(theme)![1]!;
function contrast(a: string, b: string): number {
  const lum = (h: string): number => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

describe('the boxes on the world wear frame D', () => {
  test('the words read at 7:1 or more on the lacquer and on the grain\'s lightest fleck, whatever style the builder signed in', () => {
    for (const d of [framed(PROMPT), ...STYLES.map((s) => framed(s)), framed(EMPTY, false)]) {
      const token = /^var\((--ui-[a-z0-9-]+)\)$/.exec(d.color!)![1]!;
      for (const ground of ['--ui-black', '--ui-raised']) expect(contrast(hex(token), hex(ground)), `${token} on ${ground}`).toBeGreaterThanOrEqual(7);
      expect(d['text-shadow'] ?? 'none').toBe('none');
    }
  });

  test('the words are 16 px or more', () => {
    framed(PROMPT);
    framed(LABEL);
    for (const s of [PROMPT, ['.prompt b'], LABEL]) {
      const size = styleOf(...s)['font-size']!;
      expect(Number(/^(?:clamp\()?(\d+)px/.exec(size)![1]), `${s.join(' ')}: ${size}`).toBeGreaterThanOrEqual(16);
    }
  });

  test('on a phone the prompt lets a tap through, and the round A that answers it is 44 px or more at the smallest size a player can set', () => {
    framed(PROMPT);
    // the prompt only names the work: ui.ts gives it no press of its own
    expect(style).toMatch(/#ui > \.prompt,[^{}]*\{\s*pointer-events:\s*none;/);
    const smallest = Math.min(...Object.values(BUTTON_SCALE));
    const a = styleOf('.tbtn');
    for (const side of [a.width!, a.height!]) expect(Number(/^calc\((\d+)px \* var\(--btn-scale, 1\)\)$/.exec(side)![1]) * smallest).toBeGreaterThanOrEqual(44);
  });

  test('neither box changes its size: the border, the padding and the type are the paper boxes\' own', () => {
    const p = framed(PROMPT);
    expect([p['border-width'], p.padding, p['font-size'], p['line-height']]).toEqual(['3px', '4px 12px', '16px', undefined]);
    for (const s of [LABEL, ...STYLES]) {
      const l = framed(s);
      expect([l['border-width'], l.padding, l['font-size'], l['line-height'], l.gap]).toEqual(['2px', '1px 0.5em 2px', 'clamp(16px, 1.2vw + 6px, 20px)', '1.2', '0.3em']);
    }
    expect(framed(EMPTY, false)['border-width']).toBe('2px');
  });

  test('a label that waits, one that shows and one that gives way still differ by shape, not by colour', () => {
    // waiting: a broken hairline, inside the box, in place of the gold one
    const empty = framed(EMPTY, false);
    expect(empty.outline).toBe('calc(var(--hud-edge) / 3) dashed var(--ui-paper)');
    expect(empty['outline-offset']).toBe('calc(var(--hud-edge) / -3)');
    expect(framed(LABEL).outline).toBe('none');
    expect(styleOf('.signature').display).toBe('none');
    expect(styleOf('.signature.on').display).toBe('inline-flex');
    expect(styleOf('.signature.yield').opacity).toBe('0');
  });
});
