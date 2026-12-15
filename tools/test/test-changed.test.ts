import { describe, expect, it } from 'vitest';
import { parseStage, routeChangedTests } from '../src/test-changed.js';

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
    expect(runs).toHaveLength(1);
    expect(runs[0]!.args).toContain('tools/test/privacy-inventory.test.ts');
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

  it('selects tests that scan a containing docs folder', () => {
    const runs = routeChangedTests(['docs/legal/sub/terms.md'], 'handover', () => new Map([
      ['tools/test/readdir.test.ts', "readdirSync(join(ROOT, 'docs', 'legal'));"],
      ['tools/test/glob.test.ts', "globSync('docs/legal/**/*.md');"],
      ['tools/test/git.test.ts', "execFileSync('git', ['ls-files', '--', 'docs/legal/']);"],
      ['tools/test/shell.test.ts', 'execSync(`git ls-files "docs/legal"`);'],
      ['web/test/glob.test.ts', "globSync('**/*.md', { cwd: '../docs/legal' });"],
      ['tools/test/other.test.ts', "readdirSync('docs/legality'); readdirSync(join(ROOT, 'docs', 'notes')); read('docs/legal');"],
    ]));
    expect(runs.map((run) => run.id)).toEqual(['root:changed-tests', 'web:changed-tests']);
    expect(runs[0]!.args).toEqual(['exec', 'vitest', 'run', 'tools/test/git.test.ts', 'tools/test/glob.test.ts', 'tools/test/readdir.test.ts', 'tools/test/shell.test.ts', '--maxWorkers=1']);
    expect(runs[1]!.args).toContain('test/glob.test.ts');
  });

  it('selects no suites for an unreferenced docs path', () => {
    expect(routeChangedTests([`docs/notes/${'brand-new'}.md`], 'build')).toEqual([]);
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
});
