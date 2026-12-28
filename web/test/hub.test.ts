// The developer area (docs/team/GRUNT.md, item 7). Run after the site build, which writes web/dist.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CORE_PALETTE } from '../../tools/src/kit/palette';

const ROOT = join(import.meta.dirname, '../..');
const DIST = join(ROOT, 'web/dist');
const html = readFileSync(join(DIST, 'hub/index.html'), 'utf8');

/** The file a site path is served from: /hub/ is hub/index.html, /llms.txt is itself; the #part is the page's. */
const servedFrom = (href: string): string => {
  const path = href.split('#')[0]!.replace(/^\//, '');
  return path === '' || path.endsWith('/') ? join(DIST, path, 'index.html') : join(DIST, path);
};

describe('the developer area', () => {
  it('has one button of its own, the copy button, and no form', () => {
    const page = html.match(/<main[\s\S]*<\/main>/)![0];
    expect(page.match(/<button/g)).toHaveLength(1);
    expect(page).toMatch(/<button[^>]*data-copy="prompt"/);
    expect(page).not.toContain('<form');
  });

  it.each([
    ['hub/index.html', '/hub/'],
    ['docs/index.html', '/docs/'],
  ])("wears the developers' frame and marks its own entry: %s", (file, entry) => {
    const framed = readFileSync(join(DIST, file), 'utf8');
    expect(framed).toContain('<nav class="menu" aria-label="Developers"');
    expect(framed).toMatch(new RegExp(`<a href="${entry}" aria-current="page"`));
    expect(framed).not.toContain('<header class="top"');
  });

  it('renders the prompt without JavaScript, naming llms.txt and the pnpm check', () => {
    const pre = html.match(/<pre class="code" id="prompt">(.*?)<\/pre>/s)?.[1] ?? '';
    expect(pre).toContain('llms.txt');
    expect(pre).toContain('content/extensions/');
    expect(pre).toContain('pnpm check');
  });

  it('sends every Start here link to a page of the site or to GitHub', () => {
    const start = html.match(/<section class="start".*?<\/section>/s)?.[0] ?? '';
    const hrefs = [...start.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      if (href.startsWith('https://github.com/')) continue;
      expect(href, href).toMatch(/^\//);
      expect(existsSync(servedFrom(href)), href).toBe(true);
    }
  });

  it('draws the core palette, one swatch a colour', () => {
    const swatches = html.match(/<ul class="swatches".*?<\/ul>/s)?.[0] ?? '';
    expect(swatches.match(/<li/g)).toHaveLength(CORE_PALETTE.length);
    for (const hex of CORE_PALETTE) expect(html).toContain(`background: ${hex};`);
  });

  it('shows the one line that adds the MCP server, and the repository registers it', () => {
    expect(html.match(/claude mcp add loomvale -- pnpm -s mcp/g)).toHaveLength(1);
    for (const file of ['.mcp.json', '.cursor/mcp.json']) {
      const config = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as { mcpServers: Record<string, { command: string; args: string[] }> };
      expect(config.mcpServers['loomvale'], file).toEqual({ command: 'pnpm', args: ['-s', 'mcp'] });
    }
  });
});

describe('the coming-soon boxes', () => {
  for (const [page, file] of [['hub', 'hub/index.html'], ['home', 'index.html']] as const) {
    it(`show Your card, Levels and Badges on the ${page} with no digit inside`, () => {
      const text = readFileSync(join(DIST, file), 'utf8');
      const boxes = text.match(/<ul class="soon-boxes".*?<\/ul>/s)?.[0] ?? '';
      expect(boxes.match(/class="soon-box"/g)).toHaveLength(3);
      for (const name of ['Your card', 'Levels', 'Badges']) expect(boxes).toContain(name);
      expect(boxes.replace(/<[^>]*>/g, '')).not.toMatch(/\d/);
    });
  }

  it('the home page has no 3D door while 3D is paused, unless a screenshot forces it', () => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    expect(home.includes('href="/play3d/"')).toBe(process.env['SITE_3D_DOOR'] === 'force');
  });
});

describe('the project tree', () => {
  const tree = readFileSync(join(DIST, 'hub/tree/index.html'), 'utf8');

  it('is linked from the developer area and wears the site frame', () => {
    expect(html).toContain('href="/hub/tree/"');
    expect(tree).toContain('class="wordmark"');
    // a page of the section, not the page the entry leads to: the entry is marked as the section's
    expect(tree).toMatch(/<a href="\/developers\/" aria-current="true"/);
  });

  it('draws in the browser from its data file, with a gate for the sealed branches and nothing sealed in the page', () => {
    expect(tree).toContain('id="wheel"');
    expect(tree).toMatch(/<input id="gate-pw" type="password"/);
    expect(tree).toMatch(/data-refresh="60"/);
    expect(tree).not.toMatch(/game-[0-9a-f]{2}\b|\/home\/|session_/);
  });

  it('grows an open part on the tree, with a way back to all the parts and a key to the agents (#593)', () => {
    expect(tree).toMatch(/<div class="tree-back" id="back" hidden/);
    expect(tree).toMatch(/id="back-btn"[^>]*>All parts</);
    expect(tree).toContain('an agent at work');
    expect(tree).toContain('waiting on a word');
  });
});
