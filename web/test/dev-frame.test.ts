// The developers' area, stage 2, PR 1 (#727): the landing, the frame, the phone's bar and the feed's controls.
// Run after the site build, which writes web/dist. The bar's pixel sizes are measured in a browser (see the PR body, bar D3);
// here: what the markup promises, the roles' contrast for the new fills, and that nothing is faked.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREA_NAV, ICONS, LANDING, MENU_GROUPS, TAB_KEYS } from '../src/data/dev';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const feed = read('web/dist/developers/index.html');
const landing = read('web/dist/developers/join/index.html');
const css = read('web/src/styles/dev.css');
const tokens = read('design/tokens.css');
const textOf = (html: string): string => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');

const hex = Object.fromEntries([...(tokens + read('design/dev-night.css')).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
const channel = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (c: string): number => 0.2126 * channel(parseInt(c.slice(1, 3), 16)) + 0.7152 * channel(parseInt(c.slice(3, 5), 16)) + 0.0722 * channel(parseInt(c.slice(5, 7), 16));
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const block = (marker: string): Record<string, string> => {
  const body = css.slice(css.indexOf(`/* THEME:${marker}`)).match(/\{([^}]*)\}/)![1]!;
  return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*var\(--([a-z0-9-]+)\)/g)].map((m) => [m[1]!, hex[m[2]!]!]).filter(([, v]) => v !== undefined));
};

describe('the area\'s places', () => {
  it('are pages that exist: each path is in the build, each anchor is on its page', () => {
    for (const n of AREA_NAV) {
      const [path, anchor] = n.href.split('#') as [string, string | undefined];
      if (!path.startsWith('/')) throw new Error(n.href);
      const file = join(ROOT, 'web/dist', path, path.endsWith('/') ? 'index.html' : '');
      const html = readFileSync(file, 'utf8');
      if (anchor) expect(html, n.href).toContain(`id="${anchor}"`);
    }
  });
  it('give the phone five targets, each with an icon and a label, and the menu the rest', () => {
    expect(TAB_KEYS).toHaveLength(5);
    for (const k of TAB_KEYS) expect(ICONS[k]).toBeTruthy();
    const inMenu = MENU_GROUPS.flatMap((g) => g.keys);
    expect(new Set(inMenu).size).toBe(inMenu.length);
    for (const k of inMenu) expect(AREA_NAV.map((n) => n.key)).toContain(k);
  });
});

describe('the frame, on both pages', () => {
  it.each([
    ['the feed', feed, 'Feed'],
    ['the landing', landing, 'Sign in'],
  ])('%s marks exactly one place on the phone bar and it is the right one', (_n, html, label) => {
    const tabs = html.match(/<nav class="tabs"[\s\S]*?<\/nav>/)![0];
    expect((tabs.match(/<a\b/g) ?? []).length).toBe(5);
    const current = [...tabs.matchAll(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(current).toEqual([label]);
    expect(tabs).toMatch(/<svg[^>]*aria-hidden="true"/);
  });
  it('has the one day/night button once per page', () => {
    for (const html of [feed, landing]) expect(html.match(/id="theme"/g)).toHaveLength(1);
  });
  it('has the side menu on the feed and none on the landing', () => {
    expect(feed).toMatch(/<nav class="menu" aria-label="Developers"/);
    expect(landing).not.toMatch(/<nav class="menu"/);
    expect(feed).toContain('aria-current="page"');
  });
  it('keeps the page free of style attributes, images and other origins', () => {
    for (const html of [feed, landing]) {
      expect(html).not.toMatch(/\sstyle="/);
      expect(html).not.toMatch(/<(?:img|iframe|video|audio|source)\b/);
      expect(html.match(/<script\b[^>]*>/g)).toEqual(['<script>', '<script defer src="/_vercel/insights/script.js">', '<script>', '<script>']);
    }
  });
  it('has one h1 on the landing', () => {
    expect(landing.match(/<h1\b/g)).toHaveLength(1);
  });
});

describe('the fills the frame adds pass contrast, day and night', () => {
  for (const [theme, r] of Object.entries({ day: block('day'), night: block('night') })) {
    it(`${theme}: the page's ground on the accent (the join button, the menu's current place)`, () => {
      expect(ratio(r['bg']!, r['accent']!)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: the muted words on the menu's ground`, () => {
      expect(ratio(r['fg2']!, r['line']!)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(r['fg']!, r['line']!)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: the words on the card's surface (a feed item, the menu, the bottom bar) and the ink on the accent`, () => {
      for (const role of ['fg', 'fg2', 'muted', 'alert']) expect(ratio(r[role]!, r['surface']!), `${role} on surface`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(r['accent-ink']!, r['accent']!)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(r['fg']!, r['line']!), 'fg on the hover and current fill').toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: the alert on the ground (the Needs a maker chip)`, () => {
      expect(ratio(r['alert']!, r['bg']!)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('the feed\'s controls', () => {
  const social = [...feed.matchAll(/<div class="social">([\s\S]*?)<\/div>/g)].map((m) => m[1]!);
  it('sit under every pull request and every gap, three each, all leading to the landing', () => {
    const items = (feed.match(/<li class="item[^"]*"/g) ?? []).length;
    expect(social).toHaveLength(items);
    for (const s of social) {
      expect(s.match(/<a\b/g)).toHaveLength(3);
      for (const m of s.matchAll(/href="([^"]+)"/g)) expect(m[1]).toBe(LANDING);
      expect(s).toContain('Join the work');
      expect(s).toContain('>Like<');
      expect(s).toContain('>Comment<');
    }
  });
  it('show no count: a number appears only when it is read from a store, and there is none', () => {
    for (const s of social) expect(textOf(s).replace(/<[^>]+>/g, ' ')).not.toMatch(/\d/);
  });
});

describe('the landing', () => {
  const text = textOf(landing);
  it('invites to see the work and take a task, and does not lead with Claude', () => {
    expect(text).toContain('Help build a world.');
    expect(text).toContain('Take a task');
    expect(text.toLowerCase()).not.toMatch(/claude|\bagent\b|mcp/);
  });
  it('has the Google and GitHub buttons as links to the sign-in routes, and says plainly when sign-in is not open', () => {
    expect(text).toContain('Continue with Google');
    expect(text).toContain('Continue with GitHub');
    for (const p of ['google', 'github']) expect(landing).toContain(`href="/api/dev/auth/${p}/start/?next=/developers/"`);
    // the notes are in the page and hidden until the account script shows the one that applies
    expect(landing).toMatch(/<p class="signin-note"[^>]*data-dev="note-soon" hidden><b>Sign-in opens soon\.<\/b>/);
    expect(landing).toMatch(/data-dev="note-declined" hidden/);
    expect(landing).toMatch(/data-dev="note-failed" hidden/);
    // no button pretends to sign in, and nothing names a provider's own address
    expect(landing.match(/<button[^>]*>/g)!.filter((b) => !b.includes('id="theme"') && !/data-dev="(signout|delete|delete-yes|delete-no)"/.test(b))).toEqual([]);
    expect(landing).not.toMatch(/oauth|accounts\.google|github\.com\/login/i);
  });
  it('holds the account panel hidden, with sign out and a two-step delete', () => {
    expect(landing).toMatch(/<div class="account" data-dev="account" hidden>/);
    for (const n of ['signout', 'delete', 'delete-yes', 'delete-no', 'confirm', 'delete-error']) expect(landing).toContain(`data-dev="${n}"`);
    expect(landing).toMatch(/data-dev="confirm" hidden/);
  });
  it('shows the work as the hub data has it, not as a number of its own', () => {
    expect(text).toMatch(/world squares drawn|Being made right now/);
  });
});
