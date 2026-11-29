// The developers' night set (public 727; the manager's ruling of 29.11): look A's slate, radii and shadow in their own sheet,
// kept apart from the game's 32-colour tokens. The game's rule must stay whole, and this set must stay in its scope.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const night = read('design/dev-night.css');
const tokens = read('design/tokens.css');

const set = Object.fromEntries([...night.matchAll(/--dn-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const hex = (name: string): string => {
  const v = set[name];
  if (!v || !/^#[0-9a-f]{6}$/.test(v)) throw new Error(`--dn-${name} is not a six-digit hex`);
  return v;
};
const channel = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = (c: string): number => 0.2126 * channel(parseInt(c.slice(1, 3), 16)) + 0.7152 * channel(parseInt(c.slice(3, 5), 16)) + 0.0722 * channel(parseInt(c.slice(5, 7), 16));
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const walk = (dir: string, keep: (p: string) => boolean): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist' || name === '.vercel') return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, keep) : keep(path) ? [path] : [];
  });

describe('the developers\' night set', () => {
  it('names its source and every value, each in the --dn- family', () => {
    expect(night).toContain('feat-dev-area-feed/.scratch/stills-1122/src/gen.py');
    for (const k of ['bg', 'surface', 'surface2', 'line', 'ink', 'ink2', 'muted', 'accent', 'accent-ink', 'bad', 'pr', 'track', 'gap', 'code', 'gh-bg', 'gh-ink', 'radius', 'radius-s', 'radius-pill', 'shadow']) expect(set[k], k).toBeTruthy();
    expect(night.match(/--(?!dn-)[a-z]/g)).toBeNull();
  });
  it('has the radii and the shadow the still drew', () => {
    expect([set['radius'], set['radius-s']]).toEqual(['10px', '6px']);
    expect(set['shadow']).toBe('0 1px 2px rgb(0 0 0 / 0.4), 0 6px 18px rgb(0 0 0 / 0.3)');
  });
  it('passes contrast for the pairs a page puts together', () => {
    const rows: [string, string, string, number][] = [
      ['ink', 'bg', 'ink on bg', 4.5],
      ['ink', 'surface', 'ink on surface', 4.5],
      ['ink2', 'bg', 'ink2 on bg', 4.5],
      ['muted', 'bg', 'muted on bg', 4.5],
      ['muted', 'surface', 'muted on surface', 4.5],
      ['muted', 'surface2', 'muted on surface2', 4.5],
      ['accent-ink', 'accent', 'accent-ink on accent', 4.5],
      ['gh-ink', 'gh-bg', 'gh-ink on gh-bg', 4.5],
      ['bad', 'bg', 'bad on bg', 4.5],
      ['pr', 'surface', 'pr on surface', 4.5],
      ['track', 'surface', 'track on surface', 4.5],
      ['gap', 'surface', 'gap on surface', 4.5],
      ['ink', 'code', 'ink on code', 4.5],
      ['accent', 'bg', 'accent on bg (a line, a bar)', 3],
      ['line', 'bg', 'line on bg (a hairline)', 1.2],
    ];
    const low = rows.map(([a, b, name, need]) => ({ name, need, got: ratio(hex(a), hex(b)) })).filter((r) => r.got < r.need);
    expect(low, JSON.stringify(low)).toEqual([]);
  });
});

describe('the game\'s rule stays whole', () => {
  it('leaves design/tokens.css without this set and without a radius', () => {
    expect(tokens).not.toMatch(/--dn-/);
    expect(tokens).toMatch(/--radius:\s*0;/);
  });
  it('is not imported by the game, the kit, or any file but the developers\' sheet', () => {
    const users = [...walk(join(ROOT, 'game'), (p) => /\.(css|ts|tsx|html)$/.test(p)), ...walk(join(ROOT, 'web/src'), (p) => /\.(css|astro|ts)$/.test(p)), ...walk(join(ROOT, 'tools/src'), (p) => p.endsWith('.ts'))]
      .filter((p) => /dev-night\.css|--dn-/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(ROOT, p));
    // none yet in this step; the wiring pull request adds exactly web/src/styles/dev.css
    expect(users.filter((u) => u !== 'web/src/styles/dev.css')).toEqual([]);
  });
});
