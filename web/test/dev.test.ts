// The developers' home (#727, stage 1). Run after the site build, which writes web/dist.
// Bars: F3 (scripts and origins), F4 (contrast of both versions, the choice kept), and what the page prints is what the data says.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { HubData } from '@game/schema/hub';
import fixture from '../../schema/test/fixtures/hub-data.json';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const html = read('web/dist/developers/index.html');
// the places the feed page's lower sections moved to
const ready = read('web/dist/developers/ready/index.html');
const missing = read('web/dist/developers/missing/index.html');
const css = read('web/src/styles/dev.css');
const tokens = read('design/tokens.css');
const builtData = join(ROOT, 'web/public/api/hub-data.json');
const hub = (existsSync(builtData) ? JSON.parse(readFileSync(builtData, 'utf8')) : fixture) as HubData;

// ---------------------------------------------------------------- contrast

// the palette, and the developers' night set beside it (its names carry a dash, --dn-bg)
const hex = Object.fromEntries([...(tokens + read('design/dev-night.css')).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
const channel = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (c: string): number => 0.2126 * channel(parseInt(c.slice(1, 3), 16)) + 0.7152 * channel(parseInt(c.slice(3, 5), 16)) + 0.0722 * channel(parseInt(c.slice(5, 7), 16));
export const ratio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** The roles a theme block sets, resolved to palette hex: `--bg: var(--paper)` becomes the paper's hex. */
function roles(marker: string): Record<string, string> {
  const block = css.slice(css.indexOf(`/* THEME:${marker}`)).match(/\{([^}]*)\}/)![1]!;
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*var\(--([a-z0-9-]+)\)/g)].map((m) => [m[1]!, hex[m[2]!]!]).filter(([, v]) => v !== undefined));
}
const THEMES = { day: roles('day'), night: roles('night') };
/** Text roles read on the ground; the chips and the label read ink on their own pale fill in both versions. */
const TEXT = ['fg', 'fg2', 'muted', 'alert'] as const;
const CHIPS = ['paper2', 'yellow', 'sky'] as const;

describe('contrast, day and night (F4)', () => {
  const rows = Object.entries(THEMES).flatMap(([theme, r]) => [
    ...TEXT.map((role) => ({ theme, pair: `${role} on bg`, ratio: ratio(r[role]!, r['bg']!), need: 4.5 })),
    ...CHIPS.map((fill) => ({ theme, pair: `ink on ${fill}`, ratio: ratio(hex['ink']!, hex[fill]!), need: 4.5 })),
    { theme, pair: 'accent (the meter bar) on bg', ratio: ratio(r['accent']!, r['bg']!), need: 3 },
    { theme, pair: 'fg (the control line) on bg', ratio: ratio(r['fg']!, r['bg']!), need: 3 },
    { theme, pair: 'line (the bar track) on bg', ratio: ratio(r['line']!, r['bg']!), need: 1 },
  ]);

  it('resolves every role of both versions to a palette colour', () => {
    for (const [theme, r] of Object.entries(THEMES)) for (const role of ['bg', 'fg', 'fg2', 'muted', 'line', 'accent', 'alert']) expect(r[role], `${theme} ${role}`).toMatch(/^#[0-9a-f]{6}$/);
  });
  it.each(rows)('$theme: $pair passes ($need)', ({ ratio: r, need }) => {
    expect(r).toBeGreaterThanOrEqual(need);
  });
  it('is the same night in the block a browser asking for dark gets without the script', () => {
    const asked = css.slice(css.indexOf('@media (prefers-color-scheme: dark)')).match(/:root:not\(\[data-theme\]\)\s*\{([^}]*)\}/)![1]!;
    const resolved = Object.fromEntries([...asked.matchAll(/--([a-z0-9-]+):\s*var\(--([a-z0-9-]+)\)/g)].map((m) => [m[1]!, hex[m[2]!]!]).filter(([, v]) => v !== undefined));
    expect(resolved).toEqual(THEMES.night);
  });
  it('gives the night\'s shape, not only its colours, the same in both blocks, and the day none', () => {
    const body = (from: RegExp): string => css.match(from)![1]!.replace(/\s+/g, ' ').trim();
    const chosen = body(/:root\[data-theme='night'\]\s*\{([^}]*)\}/);
    const asked = body(/:root:not\(\[data-theme\]\)\s*\{([^}]*)\}/);
    expect(asked).toBe(chosen);
    expect(chosen).toContain('--r: var(--dn-radius)');
    expect(chosen).toContain('--shadow: var(--dn-shadow)');
    const day = body(/:root,\s*:root\[data-theme='day'\]\s*\{([^}]*)\}/);
    for (const flat of ['--r: 0', '--rs: 0', '--rp: 0', '--shadow: none', '--card-bw: 0']) expect(day).toContain(flat);
  });
  it('reports the lowest ratios', () => {
    for (const theme of ['day', 'night']) {
      const text = rows.filter((r) => r.theme === theme && r.need === 4.5);
      const lowest = text.reduce((a, b) => (b.ratio < a.ratio ? b : a));
      console.log(`lowest text ratio, ${theme}: ${lowest.ratio.toFixed(2)} (${lowest.pair})`);
    }
  });
});

describe('the choice of version', () => {
  const landing = read('web/dist/developers/join/index.html');
  const script = [...landing.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s.includes('loomvale-dev-theme'))!;

  it('runs the theme script before the body markup', () => {
    expect(script).toBeDefined();
    expect(landing.indexOf(script)).toBeLessThan(landing.indexOf('<body'));
  });

  it('shows the control only when the script can work it, and as a toggle', () => {
    expect(landing).toMatch(/<button[^>]*id="theme"[^>]*type="button"[^>]*aria-pressed="false"[^>]*hidden>Night mode<\/button>/);
  });

  it('ships distinct body background and text roles for both explicit themes', () => {
    const styles = [...landing.matchAll(/<link rel="stylesheet" href="\/([^"]+)"/g)]
      .map(([, href]) => read(`web/dist/${href}`)).join('');
    expect(styles).toMatch(/(?:^|})body\{[^}]*background:var\(--bg\);[^}]*color:var\(--fg\)/);
    expect(styles).toMatch(/:root\[data-theme=["']?day["']?\]\{--bg:var\(--paper\);--fg:var\(--ink\)/);
    expect(styles).toMatch(/:root\[data-theme=["']?night["']?\]\{--bg:var\(--dn-bg\);--fg:var\(--dn-ink\)/);
    expect(styles).toMatch(/@media \(prefers-color-scheme:\s*dark\)\{:root:not\(\[data-theme\]\)/);
    expect(THEMES.day['bg']).not.toBe(THEMES.night['bg']);
    expect(THEMES.day['fg']).not.toBe(THEMES.night['fg']);
  });

  function loadTheme(darkPreference: boolean, storage: { getItem(key: string): string | null; setItem(key: string, value: string): void }) {
    const root = new Map<string, string>();
    const attributes = new Map<string, string>();
    const documentEvents = new Map<string, () => void>();
    const buttonEvents = new Map<string, () => void>();
    const button = {
      hidden: true,
      textContent: 'Night mode',
      setAttribute: attributes.set.bind(attributes),
      addEventListener: buttonEvents.set.bind(buttonEvents),
    };
    runInNewContext(script, {
      document: { documentElement: { setAttribute: root.set.bind(root) }, getElementById: () => button },
      addEventListener: documentEvents.set.bind(documentEvents),
      localStorage: storage,
      matchMedia: (query: string) => ({ matches: query === '(prefers-color-scheme: dark)' && darkPreference }),
    });
    const themeBeforeBody = root.get('data-theme');
    documentEvents.get('DOMContentLoaded')!();
    expect(button.hidden).toBe(false);
    return {
      themeBeforeBody,
      click: () => buttonEvents.get('click')!(),
      state: () => [root.get('data-theme'), button.textContent, attributes.get('aria-pressed')],
    };
  }

  it.each([
    { darkPreference: false, initial: ['day', 'Night mode', 'false'], chosen: ['night', 'Day mode', 'true'] },
    { darkPreference: true, initial: ['night', 'Day mode', 'true'], chosen: ['day', 'Night mode', 'false'] },
  ])('switches theme, label and pressed state with a dark preference of $darkPreference, then restores the choice on reload', ({ darkPreference, initial, chosen }) => {
    const saved = new Map<string, string>();
    const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: saved.set.bind(saved) };
    const page = loadTheme(darkPreference, storage);
    expect(page.themeBeforeBody).toBe(initial[0]);
    expect(page.state()).toEqual(initial);
    page.click();
    expect(page.state()).toEqual(chosen);
    expect(saved.get('loomvale-dev-theme')).toBe(chosen[0]);
    const reload = loadTheme(darkPreference, storage);
    expect(reload.themeBeforeBody).toBe(chosen[0]);
    expect(reload.state()).toEqual(chosen);
    reload.click();
    expect(reload.state()).toEqual(initial);
  });

  it('still switches when browser storage is blocked', () => {
    const blocked = () => { throw new Error('storage blocked'); };
    const page = loadTheme(true, { getItem: blocked, setItem: blocked });
    expect(page.state()).toEqual(['night', 'Day mode', 'true']);
    page.click();
    expect(page.state()).toEqual(['day', 'Night mode', 'false']);
  });
});

// ---------------------------------------------------------------- F3: what loads

describe('what the page loads (F3)', () => {
  it('has the Web Analytics pair, the theme script and the account script, nothing else', () => {
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts).toEqual(['<script>', '<script defer src="/_vercel/insights/script.js">', '<script>', '<script>']);
  });
  it('fetches nothing from another origin: no external script, style, font, image or import', () => {
    // the canonical link names this page, it loads nothing
    const loaded = [...html.matchAll(/<(?:script|link|img|source|iframe)\b(?![^>]*rel="canonical")[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
    expect(loaded.length).toBeGreaterThan(3);
    for (const url of loaded) expect(url, url).toMatch(/^\/(?!\/)|^#|^\.\//);
    expect(html).not.toMatch(/<(?:img|iframe|video|audio|source)\b/);
    expect(css).not.toMatch(/url\(\s*['"]?(?:https?:)?\/\//);
    expect(css).not.toMatch(/@import\s+(?:url\()?['"]?https?:/);
  });
  it('has no style attribute', () => {
    expect(html).not.toMatch(/\sstyle="/);
  });
  it('adds no script tag to the home page: the analytics pair and the key art\'s one module only', () => {
    const home = read('web/dist/index.html');
    const own = home.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '').replace(/<script>\s*window\.va =[\s\S]*?<\/script>/, '').replace('<script defer src="/_vercel/insights/script.js"></script>', '');
    expect((own.match(/<script\b[^>]*>/g) ?? []).length).toBeLessThanOrEqual(1);
    // the owner, 27.12: the way in starts here. The doors lead to the landing and the window over them to the feed
    expect(home).toContain('href="/developers/join/"');
  });
  it('is linked from the developer area, which the game never links to', () => {
    expect(read('web/dist/hub/index.html')).toContain('href="/developers/"');
  });
});

// ---------------------------------------------------------------- what the page says

describe('what the page prints is what the data says', () => {
  const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  it('prints the meter from the data file, and no page file carries the numbers', () => {
    const world = JSON.parse(read('.github/dev-area.json')).world as { drawn: number; whole: number; next: string };
    expect(hub.world).toBeDefined();
    const w = hub.world!;
    expect(text).toContain(`<b>${w.drawn.toLocaleString('en-US')}</b>`);
    expect(text).toContain(`<b>${w.whole.toLocaleString('en-US')}</b>`);
    expect(text).toContain(w.next);
    if (existsSync(builtData)) expect([w.drawn, w.whole]).toEqual([world.drawn, world.whole]);
    for (const file of ['web/src/pages/developers/index.astro', 'web/src/layouts/Dev.astro', 'web/src/data/dev.ts']) expect(read(file), file).not.toMatch(/2,?280/);
  });
  it('lists every open pull request of the data once, with its link and its maker', () => {
    // a build without GitHub (CI, a laptop) has an empty feed and the page must say why; the fixture always has items
    if (hub.feed!.length === 0) {
      expect(text).toContain(hub.sources.github ? 'No open pull requests right now.' : 'GitHub could not be read when this page was built.');
      expect(text).toContain('0 open');
    } else expect(text).toContain(`${hub.feed!.length} open`);
    for (const item of hub.feed!) {
      expect(text.split(`href="${item.url}"`).length - 1, `#${item.number}`).toBe(1);
      expect(text).toContain(`PR #${item.number}`);
    }
    const team = hub.feed!.filter((i) => i.maker === 'team').length;
    expect(text.split('Development team').length - 1).toBe(team);
    for (const item of hub.feed!.filter((i) => i.maker === 'person')) expect(text).toContain(`<b>${item.author}</b>`);
  });
  it('shows the fixture\'s free task and its taken one with the day the hold ends, and no name', () => {
    // a page built from real data may have no tasks; one built from the fixture always has two (a free one, a taken one)
    if (existsSync(builtData)) return;
    const pool = ready.slice(ready.indexOf('aria-labelledby="pool-h"'), ready.indexOf('</main>'));
    expect(pool).toContain('Ready to take');
    expect(pool).toContain('1 free');
    expect(pool).toMatch(/chip review[^>]*>Free</);
    expect(pool).toMatch(/chip work[^>]*>Taken</);
    expect(pool).toContain('Until 14.10.26');
    expect(pool).toContain('Draw the well in the town square');
    expect(pool).toMatch(/To take it, write (?:&quot;|")I take this(?:&quot;|") under the issue\./);
    expect(pool).not.toMatch(/<button|<form/);
  });
  it('lists the task pool once each, free or taken until a day, and never a name', () => {
    const pool = hub.tasks ?? [];
    // the menu has the place only when it holds something; the page itself always answers
    expect(html.includes('href="/developers/ready/"')).toBe(pool.length > 0);
    expect(ready.includes('Nothing is ready to take right now.')).toBe(pool.length === 0);
    for (const t of pool) {
      expect(ready.split(`href="${t.url}"`).length - 1, `#${t.number}`).toBe(1);
      expect(ready).toContain(`Issue #${t.number}`);
    }
  });
  it('has no agent mark, no money, no ranks and no tab for a page that does not exist', () => {
    expect(text.toLowerCase()).not.toMatch(/\bagent\b|\$|€|rank|leaderboard|<nav aria-label="Developer area"/);
    expect(text).not.toMatch(/Tasks|Points|Ideas/);
  });
  it('names the file of every gap it shows, and links it', () => {
    // read on the page that lists them, "Still missing": a newcomer's townsperson with no quest is the first gap our own content does not have
    const gaps = hub.gaps ?? [];
    expect(missing.includes('Nothing the three checks can find')).toBe(gaps.length === 0);
    for (const g of gaps) {
      expect(missing).toContain(`<code>${g.id}</code>`);
      expect(missing).toContain(`href="${g.url}"`);
    }
  });
  it('has one h1 and text of 16 px or more in its own sheet', () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    // the size of a `font:` shorthand is the length before its line height; `font-size:` stands alone; `var(--t-s)` is 16 below
    const sizes = [...css.matchAll(/font:[^;]*?(\d+)px\s*\/|font-size:\s*(\d+)px/g)].map((m) => Number(m[1] ?? m[2]));
    expect(sizes.length).toBeGreaterThanOrEqual(5);
    for (const px of sizes) expect(px).toBeGreaterThanOrEqual(16);
    expect(css).toMatch(/--t-s:\s*16px/);
  });
});
