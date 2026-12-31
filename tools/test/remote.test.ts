import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asWorked, COULD_NOT_RUN, dropOld, freeSlot, isRemoteRun, jobId, OWN, parseArgs, queueLine, refusal, repoOf, SLOTS, verdict, WORK_JOB } from '../src/remote/cli';
import { commandsFor, exitOf, minutesLeft, type Result, type StepResult } from '../src/remote/runner';
import { withWorkers } from '../src/test-changed';

const workflow = readFileSync(join(import.meta.dirname, '../../.github/workflows/remote.yml'), 'utf8');
const step = (name: string, exit: number | null): StepResult => ({ name, command: '', exit, seconds: 1 });

describe('the command line', () => {
  it('asks for the handover tests, the typecheck and the build when nothing else is said', () => {
    expect(parseArgs(['test'])).toMatchObject({ do: 'send', kind: 'test', files: [], stage: 'handover', steps: ['typecheck', 'build', 'test'], wait: false });
  });
  it('takes several files, and options after them', () => {
    expect(parseArgs(['test', '--files', 'kernel/test/a.test.ts', 'web/test/b.test.ts', '--wait', '--ref', 'feat/x'])).toMatchObject({
      files: ['kernel/test/a.test.ts', 'web/test/b.test.ts'],
      wait: true,
      ref: 'feat/x',
    });
  });
  it.each([
    [[]],
    [['speed']],
    [['test', '--files']],
    [['test', '--files', '--wait']],
    [['test', '--files', '../secret.test.ts']],
    [['test', '--files', 'tools/src/cli.ts']],
    [['test', '--files', 'a/x.test.ts', '--stage', 'all']],
    [['test', '--files', 'a/x.test.ts', '--steps', 'build']],
    [['test', '--stage', 'all', '--steps', 'build']],
    [['test', '--steps', 'deploy']],
    [['test', '--steps', '']],
    [['test', '--max-minutes', 'soon']],
    [['get']],
    [['get', 'feat/x']],
    [['get', '12', '--ref', 'x']],
  ])('refuses %j', (argv) => {
    expect(() => parseArgs(argv)).toThrow(/usage/);
  });
});

describe('what may leave the laptop', () => {
  const fine = { visibility: 'public', dirty: '', ref: 'feat/x', remoteSha: 'a'.repeat(40), local: 'a'.repeat(40), published: true };
  it('lets a pushed, clean branch of a public repository go', () => {
    expect(refusal(fine)).toBeUndefined();
    expect(refusal({ ...fine, local: undefined })).toBeUndefined();
  });
  it.each([
    ['a private repository', { visibility: 'private' }, /private/],
    ['a dirty tree', { dirty: '?? draft.png' }, /draft\.png/],
    ['a branch origin does not have', { remoteSha: undefined }, /push it first/],
    ['a commit that is not pushed', { local: 'b'.repeat(40) }, /push/],
    ['a workflow and runner that are not on origin, for any branch', { local: undefined, published: false }, /on no branch of origin/],
    ['no branch', { ref: '' }, /--ref/],
    ['a run branch', { ref: 'run/1/x' }, /not a lane/],
  ])('refuses %s', (_, change, why) => {
    expect(refusal({ ...fine, ...change })).toMatch(why);
  });
  it('reads the repository from both kinds of address', () => {
    expect(repoOf('https://github.com/Bobikobi/loomvale.git\n')).toBe('Bobikobi/loomvale');
    expect(repoOf('git@github.com:Bobikobi/loomvale.git')).toBe('Bobikobi/loomvale');
    expect(repoOf('/srv/repo')).toBeUndefined();
  });
});

describe('the answer', () => {
  const run = { conclusion: 'success', head_branch: 'run/3/feat-x-1' };
  const result = (steps: StepResult[], id = 'feat-x-1'): Result => ({ id, kind: 'test', ref: 'feat/x', sha: '', steps, exit: exitOf(steps) });
  it('is a pass only when every step passed and the run ended well', () => {
    expect(verdict(run, result([step('bundle', 0), step('test', 0)])).code).toBe(0);
    expect(verdict({ ...run, conclusion: 'failure' }, result([step('test', 0)])).code).toBe(COULD_NOT_RUN);
  });
  it("is the first failed step's own code", () => {
    const v = verdict({ ...run, conclusion: 'failure' }, result([step('typecheck', 2), step('build', 0), step('test', 1)]));
    expect(v).toEqual({ code: 2, line: 'FAIL: typecheck, test' });
  });
  it('keeps the code for "could not run" to itself', () => {
    expect(verdict({ ...run, conclusion: 'failure' }, result([step('test', COULD_NOT_RUN)])).code).toBe(1);
  });
  it.each([
    ['no result', undefined],
    ['no step', result([])],
    ["another job's result", result([step('test', 0)], 'feat-y-1')],
    ['a code the shell would turn into 0', { ...result([step('test', 1)]), exit: 256 }],
    ['a result without its code', { ...result([step('test', 1)]), exit: undefined as unknown as number }],
    ['a step stopped from outside beside a red one', result([step('typecheck', 2), step('test', null)])],
  ])('is "could not run" for %s', (_, r) => {
    const v = verdict(run, r);
    expect(v.code).toBe(COULD_NOT_RUN);
    expect(v.line).toContain('not a pass');
  });
});

describe('a run brought by its number', () => {
  const run = { event: 'push', path: '.github/workflows/remote.yml', head_branch: 'run/3/feat-x-1' };
  it('is a pushed run branch of this workflow, never the run of a pull request or of another workflow', () => {
    expect(isRemoteRun(run)).toBe(true);
    expect(isRemoteRun({ ...run, event: 'pull_request' })).toBe(false);
    expect(isRemoteRun({ ...run, path: '.github/workflows/ci.yml' })).toBe(false);
    expect(isRemoteRun({ ...run, head_branch: 'feat/x' })).toBe(false);
  });
});

describe('the results kept here', () => {
  it("are a branch's newest two, and every folder named with --out", () => {
    const root = mkdtempSync(join(tmpdir(), 'remote-'));
    const put = (name: string, ref: string, at?: number) => {
      mkdirSync(join(root, name));
      writeFileSync(join(root, name, 'result.json'), JSON.stringify({ ref }));
      if (at !== undefined) writeFileSync(join(root, name, OWN), String(at));
    };
    try {
      // the names say nothing of the order or of the branch
      put('a-newest', 'feat/x', 40);
      put('z-oldest', 'feat/x', 10);
      put('m-older', 'feat/x', 20);
      put('b-second', 'feat/x', 30);
      put('other', 'feat/y', 1);
      put('named', 'feat/x');
      put('coming.part', 'feat/x', 5);
      mkdirSync(join(root, 'empty'));
      put('broken', 'feat/x', 1);
      writeFileSync(join(root, 'broken', 'result.json'), '{"ref": "fe');
      expect(dropOld(root, 'feat/x').sort()).toEqual([join(root, 'm-older'), join(root, 'z-oldest')]);
      expect(readdirSync(root).sort()).toEqual(['a-newest', 'b-second', 'broken', 'coming.part', 'empty', 'named', 'other']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the steps on the machine', () => {
  const names = (job: Parameters<typeof commandsFor>[0]) => commandsFor(job).map((c) => c.name);
  it('builds the site before tests that may read it', () => {
    const commands = commandsFor({ kind: 'test', steps: ['typecheck', 'build', 'test'], files: [], stage: 'handover' });
    expect(commands.map((command) => command.name)).toEqual(['bundle', 'typecheck', 'build', 'site', 'test']);
    expect(commands.at(-1)).toMatchObject({ bundleReady: true });
    expect(names({ kind: 'test' as const, steps: ['test'], files: ['web/test/a.test.ts'], stage: 'handover' })).toEqual(['bundle', 'build', 'site', 'test-web']);
    expect(names({ kind: 'test' as const, steps: ['test'], files: ['kernel/test/a.test.ts'], stage: 'handover' })).toEqual(['bundle', 'test']);
  });
  it('sends a file to its own package', () => {
    const args = commandsFor({ kind: 'test' as const, steps: ['test'], files: ['kernel/test/a.test.ts', 'web/test/b.test.ts'], stage: 'handover' }).map((c) => c.args.join(' '));
    expect(args).toContain('exec vitest run kernel/test/a.test.ts');
    expect(args).toContain('--filter @game/web exec vitest run test/b.test.ts');
  });
  it('gives the changed tests as many workers as the machine names, one otherwise', () => {
    const runs = [{ id: 'a', command: 'pnpm', args: ['x', '--maxWorkers=1'], reason: '' }];
    expect(withWorkers(runs, '4')[0]!.args).toEqual(['x', '--maxWorkers=4']);
    expect(withWorkers(runs, undefined)).toEqual(runs);
    expect(withWorkers(runs, '0; ls')).toEqual(runs);
  });
});

describe('stills', () => {
  it('reads its own options, and asks for the list', () => {
    expect(parseArgs(['stills', '--scenes', 'a.json', '--beside', 'develop', '--phone', '--wait'])).toMatchObject({ kind: 'stills', wait: true, stills: { scenes: 'a.json', beside: 'develop', phone: true } });
    expect(() => parseArgs(['stills'])).toThrow(/--scenes/);
    expect(() => parseArgs(['stills', '--scenes', 'a.json', '--files', 'a.test.ts'])).toThrow(/does not take/);
    expect(() => parseArgs(['stills', '--scenes', 'a.json', '--size', '1920x1080', '--phone'])).toThrow(/two frames/);
    expect(() => parseArgs(['test', '--scenes', 'a.json'])).toThrow(/unknown/);
  });
  const job = { kind: 'stills' as const, steps: [], files: [], stage: 'handover' as const };
  it('builds, then takes the stills from that build', () => {
    const c = commandsFor({ ...job, stills: { scenes: [], size: '1280x720' } }, '/r');
    expect(c.map((x) => x.name)).toEqual(['bundle', 'build', 'stills']);
    expect(c[2]!.args).toEqual(['stills', '--dist', 'game/dist', '--scenes', '/r/scenes.json', '--out', '/r/stills', '--size', '1280x720']);
  });
  it('builds a second commit in a checkout of its own', () => {
    const c = commandsFor({ ...job, stills: { scenes: [], phone: true, beside: { ref: 'develop', sha: 'b'.repeat(40) } } }, '/r');
    expect(c.filter((x) => x.beside).map((x) => x.name)).toEqual(['beside-install', 'beside-bundle', 'beside-build']);
    expect(c.find((x) => x.bin === 'git')!.args).toContain('b'.repeat(40));
    expect(c.at(-1)!.args.join(' ')).toContain('--beside ../beside/game/dist');
  });
  it('draws another branch alone, with the tool of this one', () => {
    const c = commandsFor({ ...job, stills: { scenes: [], only: true, beside: { ref: 'feat/x', sha: 'c'.repeat(40) } } }, '/r');
    expect(c.map((x) => x.name)).toEqual(['bundle', 'beside', 'beside-install', 'beside-bundle', 'beside-build', 'stills']);
    expect(c.at(-1)!.args.slice(0, 5)).toEqual(['stills', '--dist', '../beside/game/dist', '--scenes', '/r/scenes.json']);
    expect(parseArgs(['stills', '--scenes', 'a.json', '--of', 'feat/x'])).toMatchObject({ stills: { beside: 'feat/x', only: true } });
    expect(() => parseArgs(['stills', '--scenes', 'a.json', '--of', 'feat/x', '--beside', 'develop'])).toThrow(/once/);
  });
  it('stops a step before the job itself is stopped, so the pictures taken by then come back', () => {
    expect(minutesLeft(48, 2)).toBe(48);
    expect(minutesLeft(48, 20)).toBe(32);
    expect(minutesLeft(10, 60)).toBe(1);
    expect(Number(/timeout-minutes: (\d+)/.exec(workflow)![1])).toBeGreaterThanOrEqual(minutesLeft(1000, 0) + 5);
  });
});

describe('the slots', () => {
  it('takes an empty one, then a least busy one, by chance among equals', () => {
    const on = (slot: number, status = 'in_progress') => ({ head_branch: `run/${slot}/x`, status });
    expect(freeSlot([], 0)).toBe(1);
    expect(freeSlot([], 0.999)).toBe(SLOTS);
    expect(freeSlot([on(1), on(2, 'completed'), { head_branch: 'develop', status: 'queued' }, { head_branch: null, status: 'queued' }], 0)).toBe(2);
    expect(freeSlot([...Array.from({ length: SLOTS }, (_, i) => on(i + 1)), on(1, 'pending')], 0)).toBe(2);
  });
  it('are the ones the workflow knows', () => {
    const known = [...workflow.matchAll(/'run\/(\d+)\/'\) && '(\d+)'/g)].map(([, a, b]) => (a === b ? Number(a) : NaN));
    expect([1, ...known]).toEqual(Array.from({ length: SLOTS }, (_, i) => i + 1));
    expect(workflow).toContain('queue: max');
  });
});

describe('the wait', () => {
  const run = { status: 'in_progress', conclusion: null, updated_at: 'then' };
  const job = (name: string, status: string, conclusion: string | null = null) => ({ name, status, conclusion, completed_at: status === 'completed' ? 'now' : null });
  it("ends with the work, not with the job that deletes the branch", () => {
    expect(asWorked(run, [job(WORK_JOB, 'completed', 'failure'), job("Delete the run's branch", 'queued')])).toEqual({ status: 'completed', conclusion: 'failure', updated_at: 'now' });
    expect(asWorked(run, [job(WORK_JOB, 'in_progress')])).toBe(run);
    expect(asWorked(run, [])).toBe(run);
    expect(workflow).toContain(`\n    name: ${WORK_JOB}\n`);
  });
});

describe('the workflow', () => {
  it('starts from a pushed run branch and from nothing else', () => {
    expect(/^on:\n([\s\S]*?)^permissions:/m.exec(workflow)![1]!.trim()).toBe("push:\n    branches: ['run/**']");
  });
  it('holds no secret, and writes only where the branch is deleted', () => {
    expect(workflow).not.toMatch(/\bsecrets\b\./);
    const [before, finish] = workflow.split(/^ {2}finish:$/m);
    expect(before).not.toMatch(/: write/);
    expect(finish!.match(/\w+: write/g)).toEqual(['contents: write']);
    expect(finish).not.toMatch(/uses:|repo\/|run\/runner/);
    expect(before!.match(/persist-credentials: false/g)).toHaveLength(before!.match(/actions\/checkout@/g)!.length);
  });
  it('keeps results for three days', () => {
    expect([...workflow.matchAll(/retention-days: (\d+)/g)].map(([, d]) => d)).toEqual(['3', '3']);
  });
  it('knows the names the command gives', () => {
    const pattern = /=~ (\^run\/\S+\$) \]\]/.exec(workflow)![1]!;
    const id = jobId('feat/Big_thing (2)', new Date('2026-12-22T00:40:36Z'), 'a1b2');
    expect(id).toBe('feat-Big_thing-2--20261222T004036-a1b2');
    expect(new RegExp(pattern).exec(`run/10/${id}`)?.[1]).toBe('20261222T004036');
  });
});

describe('how full GitHub is', () => {
  it('says how many runs wait, and never stops a job when it cannot', () => {
    expect(queueLine((s) => (s === 'queued' ? 18 : 9))).toBe('GitHub now: 18 runs wait for a machine, 9 are under way');
    expect(queueLine(() => { throw new Error('gh: no route'); })).toBe('GitHub now: the queue could not be read');
  });
});
