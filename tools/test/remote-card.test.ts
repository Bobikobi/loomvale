import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fetchFor, parseCard, parseJob, planFor, readJobs, scriptFor, summary, type Placed } from '../src/remote/card';
import { checkout, fill, runPlan, type Plan, type Run } from '../src/remote/card-machine';
import { COULD_NOT_RUN } from '../src/remote/cli';
import type { Result } from '../src/remote/runner';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const place = (words: string[], over: Partial<Placed> = {}): Placed => ({ ask: parseJob(words), ref: 'feat/x', sha: A, ...over });
const plan = (placed: Placed[], width = 1) => planFor(placed, width, new Date('2026-12-23T10:00:00Z'), () => 'abcd');

describe('the words of a card job', () => {
  it('takes what `pnpm remote` takes for stills and tests', () => {
    expect(parseJob(['stills', '--scenes', 's.json', '--beside', 'develop', '--ref', 'feat/x'])).toMatchObject({ kind: 'stills', ref: 'feat/x', beside: 'develop', alone: false });
    expect(parseJob(['test', '--files', 'tools/test/a.test.ts'])).toMatchObject({ kind: 'test', alone: true });
  });
  it('compares pixels against develop unless another is named', () => {
    expect(parseJob(['pixels', '--scenes', 'a,b', '--controls', '3', '--freeze'])).toMatchObject({ beside: 'develop', words: ['--scenes', 'a,b', '--controls', '3', '--freeze'] });
    expect(parseJob(['counters'])).toMatchObject({ beside: undefined, alone: false });
  });
  it('runs a tracked file alone unless it says it may share', () => {
    expect(parseJob(['run', '--', 'tools/src/x.ts', '{dist}', '--out', '{out}'])).toMatchObject({ script: 'tools/src/x.ts', words: ['{dist}', '--out', '{out}'], alone: true });
    expect(parseJob(['run', '--shared', '--', 'tools/src/x.ts'])).toMatchObject({ alone: false });
  });
  it.each([
    [[]],
    [['speed']],
    [['stills']],
    [['stills', '--scenes', 's.json', '--wait']],
    [['pixels', '--b', 'x']],
    [['pixels', '--scenes', 'a;rm']],
    [['pixels', '--frames', '-1']],
    [['counters', '--update']],
    [['run']],
    [['run', '--', '../x.ts']],
    [['run', '--', '--eval']],
    [['counters', '--', 'x.ts']],
    [['counters', '--alone', '--shared']],
    [['counters', '--name', 'A b']],
  ])('refuses %j', (words) => {
    expect(() => parseJob(words)).toThrow(/usage/);
  });
});

describe('the command line of a run', () => {
  it('starts through cli.ts and answers 90 without a rental tool', () => {
    const r = spawnSync('node_modules/.bin/tsx', ['tools/src/remote/cli.ts', 'card', 'counters', '--cap', '0.05'], { cwd: join(import.meta.dirname, '../..'), encoding: 'utf8', env: { ...process.env, LOOMVALE_CARD_TOOL: '' } });
    expect(r.stderr).toContain('LOOMVALE_CARD_TOOL');
    expect(r.status).toBe(COULD_NOT_RUN);
  });
  it('needs the most it may cost', () => {
    expect(() => parseCard(['counters'])).toThrow(/--cap/);
    expect(parseCard(['counters', '--cap', '0.05'])).toMatchObject({ cap: 0.05, minutes: 35, width: 1, dry: false });
  });
  it('keeps the words after -- for the file', () => {
    const ask = parseCard(['run', '--cap', '0.05', '--dry', '--', 'x.ts', '--out', '{out}']);
    expect(ask.dry).toBe(true);
    expect(ask.out).toBeUndefined();
    expect(ask.jobs).toMatchObject([{ words: ['--out', '{out}'] }]);
  });
  it('takes a file of jobs and nothing beside it', () => {
    expect(parseCard(['--jobs', 'j.json', '--cap', '0.05']).jobs).toEqual({ file: 'j.json' });
    expect(() => parseCard(['counters', '--jobs', 'j.json', '--cap', '0.05'])).toThrow(/in the file/);
    expect(readJobs('[["counters"],["pixels","--ref","feat/y"]]').map((j) => j.kind)).toEqual(['counters', 'pixels']);
    expect(() => readJobs('[]')).toThrow(/word lists/);
    expect(() => readJobs('["counters"]')).toThrow(/word lists/);
  });
  it.each([[['--minutes', '5']], [['--minutes', 'x']], [['--side-by-side', '9']], [['--cap', '0']]])('refuses %j', (more) => {
    expect(() => parseCard(['counters', ...(more[0] === '--cap' ? more : ['--cap', '1', ...more])])).toThrow(/usage/);
  });
});

describe('the plan', () => {
  it('builds each commit once, whatever number of jobs read it', () => {
    const p = plan([place(['pixels'], { beside: B }), place(['counters'])]);
    expect(p.builds).toEqual([A, B]);
    expect(p.jobs.map((j) => j.dir)).toEqual(['1-pixels', '2-counters']);
    expect(p.jobs[0]!.steps[0]!.args).toEqual(['pixel:compare', '--a', `{dist:${B}}`, '--b', `{dist:${A}}`, '--out', '{out}/pixels', '--max-load', '999']);
  });
  it('leaves the build out of a test job, which the plan makes itself', () => {
    const names = plan([place(['test', '--files', 'tools/test/a.test.ts'])]).jobs[0]!.steps.map((s) => s.name);
    expect(names).toEqual(['typecheck', 'test']);
  });
  it('takes stills from the second build alone when --of names it', () => {
    const args = plan([place(['stills', '--scenes', 's.json', '--of', 'develop'], { beside: B })]).jobs[0]!.steps[0]!.args;
    expect(args.slice(0, 3)).toEqual(['stills', '--dist', `{dist:${B}}`]);
    expect(args).not.toContain('--beside');
  });
  it('counts the base too when --beside is given', () => {
    expect(plan([place(['counters', '--beside', 'develop'], { beside: B })]).jobs[0]!.steps.map((s) => s.name)).toEqual(['counters', 'counters-beside']);
  });
  it('fills a file’s placeholders with the builds', () => {
    const p = plan([place(['run', '--', 'tools/src/x.ts', '{dist}', '{beside}', '{out}/x'], { beside: B })]);
    const args = fill(p.jobs[0]!.steps[0]!.args, '/w', '/o');
    expect(args).toEqual(['exec', 'tsx', 'tools/src/x.ts', join(checkout('/w', A), 'game/dist'), join(checkout('/w', B), 'game/dist'), '/o/x']);
    expect(() => plan([place(['run', '--', 'x.ts', '{beside}'])])).toThrow(/--beside/);
  });
  it('asks for the named commits alone, without history unless a test job needs it', () => {
    expect(fetchFor(plan([place(['pixels'], { beside: B }), place(['counters'])]))).toEqual(['--no-tags', '--depth', '1', 'origin', A, B]);
    const tests = fetchFor(plan([place(['counters']), place(['test'])]));
    expect(tests).not.toContain('--depth');
    expect(tests.at(-1)).toBe('+refs/heads/develop:refs/remotes/origin/develop');
  });
  it('sends one script that holds the plan and the machine’s half', () => {
    const p = plan([place(['counters'])]);
    const script = scriptFor(p, { repo: 'o/n', node: '24', pnpm: 'pnpm@1.0.0', seconds: 1 }, 'MACHINE', '# boot');
    const files = /FILES = (\{.*\})/.exec(script)![1]!;
    const read = (name: string) => Buffer.from((JSON.parse(files) as Record<string, string>)[name]!, 'base64').toString('utf8');
    expect(read('card-machine.ts')).toBe('MACHINE');
    expect(JSON.parse(read('plan.json'))).toEqual(JSON.parse(JSON.stringify(p)));
    expect(script.endsWith('# boot')).toBe(true);
  });
});

describe('the machine', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'card-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const result = (p: Plan, i: number): Result => JSON.parse(readFileSync(join(dir, p.jobs[i]!.dir, 'result.json'), 'utf8')) as Result;
  const go = (p: Plan, run: Run, seconds = 3600, held = () => 5) => runPlan(p, { work: join(dir, 'work'), out: dir }, Date.now() + seconds * 1000, run, held);

  it('builds once, runs the shared jobs side by side and the others after, one at a time', async () => {
    const p = plan([place(['test', '--files', 'tools/test/a.test.ts']), place(['counters']), place(['counters'])], 2);
    const seen: string[] = [];
    let now = 0;
    let most = 0;
    await go(p, async (bin, args) => {
      seen.push(`${bin} ${args[0]}`);
      if (args[0] === 'counter:gate') most = Math.max(most, (now += 1));
      await new Promise((ok) => setTimeout(ok, 5));
      if (args[0] === 'counter:gate') now -= 1;
      return { exit: 0 };
    });
    expect(seen.filter((s) => s === 'pnpm bundle')).toHaveLength(1);
    expect(most).toBe(2);
    expect(seen.indexOf('pnpm typecheck')).toBeGreaterThan(seen.lastIndexOf('pnpm counter:gate'));
    expect(summary(p, [result(p, 0), result(p, 1), result(p, 2)]).code).toBe(0);
  });
  it('reads a failed build as that job’s failure and runs none of its steps', async () => {
    const p = plan([place(['counters'])]);
    const seen: string[] = [];
    await go(p, async (_, args) => {
      seen.push(args[0]!);
      return { exit: args[0] === 'bundle' ? 2 : 0 };
    });
    expect(seen).not.toContain('counter:gate');
    expect(summary(p, [result(p, 0)])).toMatchObject({ code: 2 });
  });
  it.each([['checkout', 'worktree'], ['install', 'install']])('reads a failed %s as no answer, not as a red branch', async (_, word) => {
    const p = plan([place(['counters'])]);
    await go(p, async (_bin, args) => ({ exit: args[0] === word ? 128 : 0 }));
    expect(summary(p, [result(p, 0)]).code).toBe(COULD_NOT_RUN);
  });
  it('reads a reference that does not build as no answer', async () => {
    const p = plan([place(['pixels'], { beside: B })]);
    await go(p, async (_, args, cwd) => ({ exit: args[0] === 'bundle' && cwd === checkout(join(dir, 'work'), B) ? 2 : 0 }));
    expect(summary(p, [result(p, 0)]).code).toBe(COULD_NOT_RUN);
  });
  it('reads a tool without a verdict as no answer, and counts the reference without judging it', async () => {
    const p = plan([place(['counters', '--beside', 'develop'], { beside: B })]);
    const gate = (own: number, other: number): Run => async (_, args) => ({ exit: args[0] !== 'counter:gate' ? 0 : args[2]!.includes(A.slice(0, 12)) ? own : other });
    await go(p, gate(3, 0));
    expect(summary(p, [result(p, 0)]).code).toBe(COULD_NOT_RUN);
    await go(p, gate(0, 1));
    expect(summary(p, [result(p, 0)]).code).toBe(0);
    await go(p, gate(1, 0));
    expect(summary(p, [result(p, 0)]).code).toBe(1);
  });
  it('reads a build without painted pictures as red', async () => {
    const p = plan([place(['counters'])]);
    await go(p, async () => ({ exit: 0 }), 3600, () => 0);
    expect(summary(p, [result(p, 0)]).code).toBe(1);
  });
  it('says "could not run" for what the time did not hold, and keeps what was done', async () => {
    const p = plan([place(['counters', '--beside', 'develop'], { beside: B })]);
    await go(p, async () => ({ exit: 0 }), 10);
    const r = result(p, 0);
    expect(r.exit).toBeNull();
    expect(r.steps.some((s) => s.why === 'no time left on the machine')).toBe(true);
    expect(summary(p, [r]).code).toBe(COULD_NOT_RUN);
  });
  it('has a result for every job before the first step, so a machine that is cut off reads as no answer', async () => {
    const p = plan([place(['counters'])]);
    let early: Result | undefined;
    await go(p, async () => {
      early ??= result(p, 0);
      return { exit: 0 };
    });
    expect(early!.exit).toBeNull();
    expect(summary(p, [undefined]).code).toBe(COULD_NOT_RUN);
  });
  it('writes a job’s scene list beside its result', async () => {
    const p = plan([place(['stills', '--scenes', 's.json'], { scenes: [{ name: 'n' }] })]);
    await go(p, async () => ({ exit: 0 }));
    expect(JSON.parse(readFileSync(join(dir, '1-stills/scenes.json'), 'utf8'))).toEqual([{ name: 'n' }]);
  });
});

describe('the browser of the rented machine', () => {
  const boot = resolve(import.meta.dirname, '../src/remote/card-boot.py');
  /** what the boot script answers to a page the probe wrote: undefined when jobs may run */
  const said = (dom: string): string | undefined => {
    const py = 'import sys;ns={"__name__":"test"};exec(open(sys.argv[1]).read(),ns);print(ns["refusal"](*ns["read_probe"](sys.argv[2])) or "")';
    return execFileSync('python3', ['-c', py, boot, dom], { encoding: 'utf8' }).trim() || undefined;
  };
  const NVIDIA = 'PROBE renderer=[ANGLE (NVIDIA, Vulkan 1.4.351 (NVIDIA NVIDIA GeForce RTX 5070 (0x00002F04)), NVIDIA)]';
  it('runs jobs when the canvas is painted on the card', () => {
    expect(said(`${NVIDIA} lost=false canvas_ms=1.7 END`)).toBeUndefined();
  });
  it('refuses when the canvas goes through the processor’s memory, as with the flags of 23-27.12', () => {
    expect(said(`${NVIDIA} lost=false canvas_ms=146.0 END`)).toContain('processor');
    expect(said(`${NVIDIA} lost=true canvas_ms=1.0 END`)).toContain('lost the card');
  });
  it('refuses a software renderer and a page without a timing', () => {
    expect(said('PROBE renderer=[ANGLE (Google, Vulkan (SwiftShader))] lost=false canvas_ms=3.0 END')).toContain('does not draw with the card');
    expect(said(`${NVIDIA} lost=false canvas_ms=-1.0 END`)).toContain('no canvas timing');
    expect(said('')).toContain('does not draw with the card');
  });
  it('starts the browser without the flags that take the canvas off the card', () => {
    expect(readFileSync(boot, 'utf8')).not.toMatch(/enable-features=Vulkan|disable-vulkan-surface/);
  });
});
