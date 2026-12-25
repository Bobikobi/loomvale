import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAST_JOBS, parseArgs, type Pull, type Run, type RunJob, runsOf, whyNot } from '../src/ci-free';

const home = { full_name: 'Bobikobi/loomvale' };
const pull: Pull = { number: 7, head: { ref: 'feat/x', sha: 'new', repo: home } };
const run = (id: number, head_sha: string, status = 'queued'): Run => ({ id, status, head_sha, head_branch: 'feat/x', head_repository: home });
const job = (name: string, status: string, conclusion: string | null = null): RunJob => ({ name, status, conclusion });
const old = run(1, 'old');
const next = run(2, 'new', 'pending');
const last = job(LAST_JOBS[0]!, 'queued');
const jobs = [job('Test (shard 1/4)', 'completed', 'cancelled'), last];

describe('ci:free stops a replaced run', () => {
  it.each(LAST_JOBS)('when only "%s" is left of it', (name) => {
    expect(whyNot(old, [old, next], pull, [jobs[0]!, job(name, 'queued')])).toBeUndefined();
  });
  it('and leaves it alone when no newer run exists', () => {
    expect(whyNot(old, [old], pull, jobs)).toMatch(/no newer run/);
  });
  it("and leaves it alone when it runs the pull request's present head", () => {
    expect(whyNot(run(1, 'new'), [run(1, 'new'), next], pull, jobs)).toMatch(/present head/);
  });
  it('and leaves it alone when it is neither cancelled nor replaced', () => {
    expect(whyNot(old, [old, run(2, 'new', 'queued')], pull, [job('Test (shard 1/4)', 'completed', 'success'), last])).toMatch(/neither cancelled nor replaced/);
  });
  it.each([
    ['another job too', [...jobs, job('Check types and build', 'in_progress')]],
    ['one job, but not the last', [jobs[0]!, job('Check types and build', 'in_progress')]],
    ['nothing', [jobs[0]!]],
  ])('and leaves it alone when what is left is %s', (_, left) => {
    expect(whyNot(old, [old, next], pull, left)).toMatch(/not only its last job/);
  });
  it('and leaves it alone when its last job already has a machine', () => {
    expect(whyNot(old, [old, next], pull, [jobs[0]!, job(LAST_JOBS[0]!, 'in_progress')])).toMatch(/has a machine/);
  });
  it("and never takes a fork's run of the same branch name for the pull request's", () => {
    const fork = { ...next, id: 3, head_repository: { full_name: 'someone/loomvale' } };
    expect(runsOf(pull, [old, fork, { ...next, head_branch: 'feat/y' }])).toEqual([old]);
  });
  it('and knows the names ci.yml gives its last job', () => {
    const ci = readFileSync(join(import.meta.dirname, '../../.github/workflows/ci.yml'), 'utf8');
    const verify = ci.split(/^ {2}verify:$/m)[1]!;
    for (const name of LAST_JOBS) expect(verify.includes(`'${name}'`), name).toBe(true);
  });
});

describe('the command line', () => {
  it('takes one number, or --all, which only lists', () => {
    expect(parseArgs(['12', '--dry'])).toEqual({ pull: 12, dry: true });
    expect(parseArgs(['--all'])).toEqual({ pull: 'all', dry: true });
  });
  it.each([[[]], [['0']], [['12', '13']], [['--all', '12']], [['--dyr', '12']]])('refuses %j', (argv) => {
    expect(() => parseArgs(argv)).toThrow(/usage/);
  });
});
