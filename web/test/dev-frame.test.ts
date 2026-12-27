// The developers' area, stage 2, PR 1 (#727): the landing, the frame, the phone's bar and the feed's controls.
// Run after the site build, which writes web/dist. The bar's pixel sizes are measured in a browser (see the PR body, bar D3);
// here: what the markup promises, the roles' contrast for the new fills, and that nothing is faked.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREA_NAV, ICONS, LANDING, placesFor, rowId } from '../src/data/dev';
import { safeNext } from '../src/dev/auth';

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
  const page = (path: string): string => read(`web/dist${path}${path.endsWith('/') ? 'index.html' : ''}`);
  it('are each a page of their own that is in the build, none a jump into another page', () => {
    for (const n of AREA_NAV) {
      expect(n.href, n.key).not.toContain('#');
      expect(page(n.href).length, n.href).toBeGreaterThan(0);
      expect(ICONS[n.key]).toBeTruthy();
    }
  });
  it('open with their own heading first on the page', () => {
    for (const [path, words] of [['/developers/world/', 'The wide world'], ['/developers/missing/', 'Still missing'], ['/developers/ready/', 'Ready to take']] as const) {
      const main = page(path).split('<main')[1]!;
      expect(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h/.exec(main)![1], path).toContain(words);
      expect(main.match(/<h1\b/g), path).toHaveLength(1);
    }
  });
  it('have no entry while their list is empty, and the phone bar never holds more than six', () => {
    expect(placesFor(0, 0).tabs).toEqual(['feed', 'world', 'guides', 'start', 'join']);
    expect(placesFor(3, 0).tabs).toContain('missing');
    expect(placesFor(3, 0).tabs).not.toContain('ready');
    // both lists: the menu has both, the bar the tasks
    const both = placesFor(3, 2);
    expect(both.groups[0]!.keys).toEqual(['feed', 'world', 'ready', 'missing']);
    expect(both.tabs).toEqual(['feed', 'world', 'ready', 'guides', 'start', 'join']);
    expect(placesFor(3, 2, 'missing').tabs).toContain('missing');
    expect(placesFor(0, 0, 'ready').tabs).toContain('ready');
    expect(both.groups.flatMap((g) => g.keys)).toEqual(expect.arrayContaining(both.tabs.filter((k) => k !== 'join')));
  });
  it('give every row an id a sign-in can come back to', () => {
    for (const item of ['pr:123', 'gap:item/core.stone', 'gap:npc:x y']) {
      const to = `/developers/#${rowId(item)}`;
      expect(safeNext(to), item).toBe(to);
    }
    const ids = [...feed.matchAll(/<li class="item" id="([^"]*)" data-item="pr:(\d+)"/g)];
    for (const [, id, n] of ids) expect(id).toBe(`i-pr-${n}`);
  });
  it('slide between each other, and not for a reader who asked for less motion', () => {
    expect(css).toMatch(/@view-transition\s*\{\s*navigation:\s*auto;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*@view-transition\s*\{\s*navigation:\s*none;/);
  });
});

describe('the frame, on both pages', () => {
  it.each([
    ['the feed', feed, 'Feed'],
    ['the landing', landing, 'Sign in'],
  ])('%s marks exactly one place on the phone bar and it is the right one', (_n, html, label) => {
    const tabs = html.match(/<nav class="tabs"[\s\S]*?<\/nav>/)![0];
    expect([5, 6]).toContain((tabs.match(/<a\b/g) ?? []).length);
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
