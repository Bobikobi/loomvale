import * as childProcess from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { JSON_PATH as ANGLES_JSON, MD_PATH as ANGLES_MD } from '../src/angles/valley-angles.js';
import { GAPS_MD } from '../src/art/tags-pages.js';
import { main, parseStage, routeChangedTests } from '../src/test-changed.js';
import { JSON_PATH as INV_JSON, MD_PATH as INV_MD } from '../src/valley-inventory.js';

vi.mock(import('node:child_process'), async (original) => ({
  ...await original(),
  execFileSync: vi.fn(),
}));

// Build the paths so the live scanner only finds the fixtures where they are used as test sources.
const agents = 'AGENTS' + '.md';
const decisions = 'DECISIONS' + '.md';
const readDocTests = () => new Map([
  ['kernel/test/docs.test.ts', `read("${agents}"); read('${decisions}');`],
  ['tools/test/docs.test.ts', `read('${agents}'); read('${decisions}');`],
  ['web/test/docs.test.ts', 'read(`' + agents + '`);'],
  ['tools/test/other.test.ts', `read('other-${agents}'); read('notes.txt.bak');`],
]);

describe('changed-test routing', () => {
  it('uses related tests for changed source while building', () => {
    const runs = routeChangedTests(['kernel/src/step.ts'], 'build');
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ id: 'root:related' });
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'related', 'kernel/src/step.ts', '--run', '--maxWorkers=1']);
  });

  it('runs a changed test directly while building', () => {
    const runs = routeChangedTests(['tools/test/check.test.ts'], 'build');
    expect(runs[0]).toMatchObject({ id: 'root:changed-tests' });
    expect(runs[0]!.args).toContain('tools/test/check.test.ts');
  });

  const contentTests = () => new Map([
    ['tools/test/play.test.ts', 'const result = runCheck();'],
    ['web/test/hub.test.ts', `read('content/${'kit'}/core/kit.json')`],
    ['kernel/test/step.test.ts', 'step(state, action);'],
    ['kernel/test/hunt.test.ts', 'const bundle = loadBundle();'],
  ]);

  it.each(['build', 'handover'] as const)('runs the check and the content tests alone for a creator\'s own files at %s', (stage) => {
    const runs = routeChangedTests(['content/extensions/mira/recipes/flute.json', 'content/extensions/mira/README.md', 'content/kit/mira/items/flute.png'], stage, contentTests);
    expect(runs.map((run) => run.id)).toEqual(['content:check', 'content:bundle', 'root:content', 'web:content']);
    // a test that only plays the rules on the world (`loadBundle()`) is left to CI, as a test that reads no content is
    expect(runs[2]!.args).toEqual(['exec', 'vitest', 'run', 'tools/test/play.test.ts', '--maxWorkers=1']);
    expect(runs[3]!.args).toContain('test/hub.test.ts');
  });

  it.each(['content/kit/core/kit.json', 'content/core/recipes/reed-cord.json', 'content/values.lock.json', 'tools/src/check.ts'])('selects as before when one file is outside them: %s', (outside) => {
    const runs = routeChangedTests(['content/extensions/mira/recipes/flute.json', outside], 'handover', contentTests);
    expect(runs.map((run) => run.id)).toEqual(['root:all', 'web:all']);
  });

  it('runs each touched package suite at handover', () => {
    const runs = routeChangedTests(['game/src/app.ts', 'kernel/src/step.ts'], 'handover');
    expect(runs).toHaveLength(1);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'game/test', 'kernel/test', '--maxWorkers=1']);
  });

  it('keeps the web suite in its workspace', () => {
    const runs = routeChangedTests(['web/src/pages/index.astro'], 'build');
    expect(runs[0]).toMatchObject({ id: 'web:related' });
    expect(runs[0]!.args).toContain('src/pages/index.astro');
  });

  it('selects the privacy inventory test for a change to its inventory', () => {
    const runs = routeChangedTests([`docs/legal/${'DATA_INVENTORY'}.md`], 'build');
    expect(runs.find((run) => run.id === 'root:changed-tests')?.args).toContain('tools/test/privacy-inventory.test.ts');
  });

  it.each([INV_MD, INV_JSON, ANGLES_MD, ANGLES_JSON, GAPS_MD])('runs the freshness guard for %s at build and handover', (path) => {
    for (const stage of ['build', 'handover'] as const) {
      const runs = routeChangedTests([path], stage, () => []);
      expect(runs[0]?.args).toContain('tools/test/generated-docs-fresh.test.ts');
    }
  });

  it('runs every test that names AGENTS.md in its own workspace', () => {
    const runs = routeChangedTests([agents], 'build', readDocTests);
    expect(runs.map((run) => run.id)).toEqual(['root:changed-tests', 'web:changed-tests']);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'kernel/test/docs.test.ts', 'tools/test/docs.test.ts', '--maxWorkers=1']);
    expect(runs[1]!.args).toEqual(['--filter', '@game/web', 'exec', 'vitest', 'run', 'test/docs.test.ts', '--maxWorkers=1']);
  });

  it.each(['build', 'handover'] as const)('runs only tests that name DECISIONS.md at %s', (stage) => {
    const runs = routeChangedTests([decisions], stage, readDocTests);
    expect(runs.map((run) => run.id)).toEqual(['root:changed-tests']);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'kernel/test/docs.test.ts', 'tools/test/docs.test.ts', '--maxWorkers=1']);
  });

  it('runs the tests that name DECISIONS.md for a new entry in decisions/', () => {
    const runs = routeChangedTests(['decisions/2026-12-22-a.md'], 'handover', readDocTests);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'kernel/test/docs.test.ts', 'tools/test/docs.test.ts', '--maxWorkers=1']);
  });

  it('selects tests that scan a containing docs folder', () => {
    const runs = routeChangedTests(['docs/legal/sub/terms.md'], 'handover', () => new Map([
      ['tools/test/readdir.test.ts', "readdirSync(join(ROOT, 'docs', 'legal'));"],
      ['tools/test/glob.test.ts', "globSync('docs/legal/**/*.md');"],
      ['tools/test/git.test.ts', "execFileSync('git', ['-C', root, 'ls-files', '--', 'docs/legal/']);"],
      ['tools/test/shell.test.ts', 'execSync(`git ls-files "docs/legal"`);'],
      ['web/test/glob.test.ts', "globSync('**/*.md', { cwd: '../docs/legal' });"],
      ['tools/test/other.test.ts', "readdirSync('docs/legality'); readdirSync(join(ROOT, 'docs', 'notes')); read('docs/legal');"],
    ]));
    expect(runs.map((run) => run.id)).toEqual(['root:changed-tests', 'web:changed-tests']);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'tools/test/git.test.ts', 'tools/test/glob.test.ts', 'tools/test/readdir.test.ts', 'tools/test/shell.test.ts', '--maxWorkers=1']);
    expect(runs[1]!.args).toContain('test/glob.test.ts');
  });

  it('selects no suites for an unreferenced docs path', () => {
    expect(routeChangedTests([`docs/notes/${'brand-new'}.md`], 'build', readDocTests)).toEqual([]);
  });

  it('selects no suites for unreferenced Markdown, plain text and other docs files', () => {
    const paths = ['tools/README.md', 'game/notes.txt', 'docs/design/diagram.svg'];
    expect(routeChangedTests(paths, 'build', readDocTests)).toEqual([]);
  });

  it('routes full docs paths and quoted plain-text filenames without duplicating a changed test', () => {
    const runs = routeChangedTests(['docs/design/diagram.svg', 'game/notes.txt', 'kernel/test/docs.test.ts'], 'build', () => new Map([
      ['kernel/test/docs.test.ts', "read('docs/design/diagram.svg');"],
      ['game/test/docs.test.ts', "read('notes.txt');"],
    ]));
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'game/test/docs.test.ts', 'kernel/test/docs.test.ts', '--maxWorkers=1']);
  });

  it('matches quoted path tails and basenames without matching partial segments', () => {
    const name = 'OFL' + '.txt';
    const doc = ['web', 'public', 'fonts', 'cinzel', name].join('/');
    const runs = routeChangedTests([doc], 'handover', () => new Map([
      ['web/test/build.test.ts', `read('cinzel/${name}');`],
      ['web/test/fonts.test.ts', `read("fonts/cinzel/${name}");`],
      ['tools/test/font-license.test.ts', `read('${name}');`],
      ['web/test/other.test.ts', `read('inzel/${name}'); read('other/cinzel/${name}');`],
    ]));
    expect(runs.map((run) => run.id)).toEqual(['root:changed-tests', 'web:changed-tests']);
    expect(runs[0]!.args).toContain('tools/test/font-license.test.ts');
    expect(runs[1]!.args).toEqual(['--filter', '@game/web', 'exec', 'vitest', 'run', 'test/build.test.ts', 'test/fonts.test.ts', '--maxWorkers=1']);
    expect(routeChangedTests([doc], 'handover').find((run) => run.id === 'web:changed-tests')?.args).toContain('test/build.test.ts');
  });

  it.each([
    ["const DOCS = join(ROOT, 'docs'); readdirSync(DOCS);"],
    ["const EXT = '.txt'; await readdir(folder);"],
    ['readdirSync(`docs/${folder}`);'],
    ["readdirSync('docs/legal'); readdirSync(join(ROOT, 'docs', folder));"],
    ["execFileSync('git', ['-C', root, 'ls-files', '--', pattern]); const pattern = '*.md';"],
    ["await glob('**/*.md');"],
    ["globSync(pattern); const pattern = '**/*.md';"],
    ["import fg from 'fast-glob'; await fg(`docs/${pattern}`);"],
  ])('falls back to any docs path for an unresolved scan in %s', (source) => {
    const test = 'tools/test/walker.test.ts';
    const runs = routeChangedTests([decisions], 'handover', () => [[test, source]]);
    expect(runs[0]?.args).toContain(test);
  });

  it('does not fall back for comments, scans without docs tokens or walks in a temporary directory', () => {
    const runs = routeChangedTests([decisions], 'handover', () => [
      ['tools/test/comment.test.ts', "// readdirSync(dir);\nread('notes.txt');"],
      ['tools/test/source.test.ts', "readdirSync(dir); read('src/index.ts');"],
      ['tools/test/temp.test.ts', "let root; root = mkdtempSync(join(tmpdir(), 'test-')); const archive = join(root, 'archive'); readdirSync(archive).flatMap((dir) => readdirSync(join(archive, dir))); read('notes.txt');"],
    ]);
    expect(runs).toEqual([]);
  });

  it('merges a tools source change with tests that name DECISIONS.md at handover', () => {
    const runs = routeChangedTests([decisions, 'tools/src/test-changed.ts'], 'handover', readDocTests);
    expect(runs.map((run) => run.id)).toEqual(['root:packages', 'root:changed-tests']);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'tools/test', '--maxWorkers=1']);
    expect(runs[1]!.args).toEqual(['exec', 'vitest', 'run', 'kernel/test/docs.test.ts', '--maxWorkers=1']);
  });

  it('widens unknown non-docs paths to every suite', () => {
    const runs = routeChangedTests(['deploy/x.yml'], 'build');
    expect(runs.map((run) => run.id)).toEqual(['root:all', 'web:all']);
    expect(runs.every((run) => run.reason.includes('no known test link'))).toBe(true);
  });

  it('runs every suite at the all stage even for docs only', () => {
    expect(routeChangedTests([decisions], 'all').map((run) => run.id)).toEqual(['root:all', 'web:all']);
  });

  it('parses the stage forms and plan flag', () => {
    expect(parseStage([])).toEqual({ stage: 'build', planOnly: false });
    expect(parseStage(['--stage=handover', '--plan'])).toEqual({ stage: 'handover', planOnly: true });
    expect(parseStage(['--stage', 'all'])).toEqual({ stage: 'all', planOnly: false });
  });

  it('reads test sources from the requested root and skips packages without a test folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'test-changed-root-'));
    const test = 'tools/test/fixture.test.ts';
    const git = vi.mocked(childProcess.execFileSync).mockReturnValueOnce(decisions + '\n').mockReturnValueOnce('');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      mkdirSync(join(root, 'tools/test'), { recursive: true });
      mkdirSync(join(root, 'kernel'));
      writeFileSync(join(root, test), `read('${decisions}');`);
      expect(main(['--stage', 'handover', '--plan'], root)).toBe(0);
      expect(git).toHaveBeenCalledWith('git', expect.any(Array), { cwd: root, encoding: 'utf8' });
      expect(log).toHaveBeenCalledWith(expect.stringContaining(test));
    } finally {
      log.mockRestore();
      git.mockReset();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('says no test names the docs when handover selects nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'test-changed-empty-'));
    const git = vi.mocked(childProcess.execFileSync).mockReturnValueOnce(decisions + '\n').mockReturnValueOnce('');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(main(['--stage', 'handover', '--plan'], root)).toBe(0);
      expect(log).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('no test names these docs'));
    } finally {
      log.mockRestore();
      git.mockReset();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
