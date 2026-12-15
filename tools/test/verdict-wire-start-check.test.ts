/**
 * The verdict wire (~/.claude/manager/tools/verdict-wire.sh, not tracked) refuses to run when its branch carries more than its own rows:
 * the 15.12 11:05 run left a commit that deleted 883 lines of the clip standards on `bot/verdict-ledger`, and the next run's pull request
 * (#1384) carried it again. `verdict-wire-start-check.sh REPO BASE` is the check; this test runs it in a throwaway repo (or the file in
 * VERDICT_WIRE_START_CHECK) and is skipped where the script is absent (CI). Red before: the script did not exist, so the old commit rode along.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const script = process.env.VERDICT_WIRE_START_CHECK ?? join(homedir(), '.claude', 'manager', 'tools', 'verdict-wire-start-check.sh');
const here = existsSync(script) ? describe : describe.skip;

here('the verdict wire start check', () => {
  let dir = '';
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const put = (p: string, text: string) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), text); };
  const check = () => spawnSync('bash', [script, dir, 'base'], { encoding: 'utf8' });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'wire-check-'));
    git('init', '-q', '-b', 'main');
    put('tools/standards/clip-numbers.json', '{\n"a": 1,\n"b": 2\n}\n');
    put('tools/standards/verdicts.jsonl', '{"row":1}\n');
    put('README.md', 'x\n');
    git('add', '-A'); git('commit', '-qm', 'base'); git('branch', 'base');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const reset = () => { git('checkout', '-q', 'main'); git('reset', '-q', '--hard', 'base'); };

  it('passes a branch that only adds a ledger row', () => {
    reset(); put('tools/standards/verdicts.jsonl', '{"row":1}\n{"row":2}\n'); git('commit', '-qam', 'row');
    expect(check().status).toBe(0);
  });
  it('passes a trailing-comma change in a clip file (not a removal)', () => {
    reset(); put('tools/standards/clip-numbers.json', '{\n"a": 1,\n"b": 2,\n"c": 3\n}\n'); git('commit', '-qam', 'add');
    expect(check().status).toBe(0);
  });
  it('refuses a branch that removes a line of a clip standard', () => {
    reset(); put('tools/standards/clip-numbers.json', '{\n"a": 1\n}\n'); git('commit', '-qam', 'cut');
    const r = check(); expect(r.status).toBe(1); expect(r.stdout).toContain('removes');
  });
  it('refuses a branch that deletes a clip standard file', () => {
    reset(); git('rm', '-q', 'tools/standards/clip-numbers.json'); git('commit', '-qm', 'rm');
    const r = check(); expect(r.status).toBe(1); expect(r.stdout).toContain('deleted');
  });
  it('refuses a branch that changes a file outside tools/standards', () => {
    reset(); put('README.md', 'y\n'); git('commit', '-qam', 'readme');
    const r = check(); expect(r.status).toBe(1); expect(r.stdout).toContain('outside tools/standards');
  });
});
