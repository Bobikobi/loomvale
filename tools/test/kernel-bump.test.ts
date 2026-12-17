/** The kernel's version moves with its shape (tools/src/kernel-bump.ts, DECISIONS 2026-12-14). */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { declarations, kernelBumpProblem, kernelVersion, noBumpReason, shapeChanges, stripComments, type KernelFiles } from '../src/kernel-bump';

const root = fileURLToPath(new URL('../..', import.meta.url));
/** the kernel's two files as they stand in this checkout */
const real: KernelFiles = {
  state: readFileSync(join(root, 'kernel/src/state.ts'), 'utf8'),
  step: readFileSync(join(root, 'kernel/src/step.ts'), 'utf8'),
};
const tree = 'Tree: none: tooling';

/** a copy with one planted change */
const with_ = (change: Partial<{ [K in keyof KernelFiles]: (s: string) => string }>): KernelFiles => ({
  state: (change.state ?? ((s) => s))(real.state),
  step: (change.step ?? ((s) => s))(real.step),
});
const newField = (s: string) => s.replace('export interface State {', 'export interface State {\n  planted: number;');
const newAction = (s: string) => s.replace('export type Action =', "export type Action =\n  | { t: 'planted' }");
const bumped = (s: string) => s.replace(/(KERNEL_VERSION = ')[^']+/, '$19.9.9');

describe('the kernel version rule', () => {
  it('reads the shape of the real kernel: State and what it is made of, and the Action union', () => {
    const names = [...declarations(real.state).keys()];
    expect(names).toEqual(expect.arrayContaining(['State', 'Player', 'PublicState']));
    expect(declarations(real.step).get('Action')).toMatch(/\{ t: 'arrange'; from: Tile; to: Tile \}/);
    expect(kernelVersion(real.state)).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('is quiet when nothing of the shape changed, and when only comments, spacing or a function body did', () => {
    expect(shapeChanges(real, real)).toEqual([]);
    const noise = with_({
      state: (s) => s.replace('export interface State {', '/** a note */\nexport interface State {   // and another\n'),
      step: (s) => `${s}\nexport function planted(): number { return 1; }\n`,
    });
    expect(kernelBumpProblem(real, noise, `${tree}\n`)).toBeUndefined();
  });

  it('fails a new field of the state that leaves the version where it was', () => {
    const problem = kernelBumpProblem(real, with_({ state: newField }), tree);
    expect(problem).toMatch(/state\.ts State/);
    expect(problem).toMatch(/Kernel: no bump: <why>/);
  });

  it('fails a field added deep in a type the state is made of (the player)', () => {
    const deep = with_({ state: (s) => s.replace('export interface Player {', 'export interface Player {\n  planted?: number;') });
    expect(kernelBumpProblem(real, deep, tree)).toMatch(/state\.ts Player/);
  });

  it('fails a new action, and a removed one', () => {
    expect(kernelBumpProblem(real, with_({ step: newAction }), tree)).toMatch(/step\.ts Action/);
    expect(kernelBumpProblem(real, with_({ step: (s) => s.replace("  | { t: 'sort' }\n", '') }), tree)).toMatch(/step\.ts Action/);
  });

  it('passes the same changes when the version moved', () => {
    expect(kernelBumpProblem(real, with_({ state: (s) => bumped(newField(s)), step: newAction }), tree)).toBeUndefined();
  });

  it('passes a named no-bump, and only one with a reason of words', () => {
    const planted = with_({ state: newField });
    expect(kernelBumpProblem(real, planted, `${tree}\nKernel: no bump: the field is read by no save and no server\n`)).toBeUndefined();
    expect(kernelBumpProblem(real, planted, `${tree}\nKernel: no bump:\n`)).toBeDefined();
    expect(kernelBumpProblem(real, planted, `${tree}\nKernel: no bump: <why>\n`)).toBeDefined();
    expect(kernelBumpProblem(real, planted, `${tree}\nKernel: bumped it\n`)).toBeDefined();
    expect(noBumpReason('Kernel: No bump: a type only\n')).toBe('a type only');
  });

  it('keeps a // inside a string, which is not a comment', () => {
    expect(stripComments("const u = 'http://x'; // gone\nconst v = 1;")).toBe("const u = 'http://x'; \nconst v = 1;");
  });
});

/** the whole path: a temporary repository with an origin/develop, the two files, a planted change, and the script that CI runs */
describe('the rule as CI runs it', () => {
  const run = (cwd: string, ...args: string[]) => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
  const script = fileURLToPath(new URL('../src/pr-rules-cli.ts', import.meta.url));
  /** the script runs in the temporary repository, so tsx is named by its place in this checkout */
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm')).href;

  const ci = (change: (s: KernelFiles) => KernelFiles, body: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'kernel-bump-'));
    try {
      mkdirSync(join(dir, 'kernel/src'), { recursive: true });
      const write = (f: KernelFiles) => {
        writeFileSync(join(dir, 'kernel/src/state.ts'), f.state);
        writeFileSync(join(dir, 'kernel/src/step.ts'), f.step);
      };
      run(dir, 'init', '-q', '-b', 'work');
      run(dir, 'config', 'user.email', 'test@example.com');
      run(dir, 'config', 'user.name', 'test');
      write(real);
      run(dir, 'add', 'kernel');
      run(dir, 'commit', '-q', '-m', 'base');
      run(dir, 'update-ref', 'refs/remotes/origin/develop', 'HEAD');
      write(change(real));
      run(dir, 'add', 'kernel');
      run(dir, 'commit', '-q', '--allow-empty', '-m', 'change');
      const diff = run(dir, 'diff', '--name-status', 'origin/develop...HEAD');
      const result = spawnSync(process.execPath, ['--import', tsx, script], {
        cwd: dir,
        input: diff,
        encoding: 'utf8',
        env: { ...process.env, BASE: 'develop', HEAD_REF: 'work', HEAD_REPOSITORY: 'a/b', GITHUB_REPOSITORY: 'a/b', PR_NUMBER: '7', PR_BODY: `${body}\nCode review: high #7 - clean` },
      });
      return { status: result.status, out: result.stdout + result.stderr };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('goes red on a planted new field with no bump', () => {
    const r = ci((f) => ({ ...f, state: newField(f.state) }), tree);
    expect(r.out).toMatch(/::error::This pull request changes the kernel's shape \(state\.ts State\)/);
    expect(r.status).toBe(1);
  });
  it('goes red on a planted new action with no bump', () => {
    const r = ci((f) => ({ ...f, step: newAction(f.step) }), tree);
    expect(r.out).toMatch(/step\.ts Action/);
    expect(r.status).toBe(1);
  });
  it('is green with the bump, and with the named no-bump', () => {
    expect(ci((f) => ({ state: bumped(newField(f.state)), step: f.step }), tree).status).toBe(0);
    expect(ci((f) => ({ ...f, step: newAction(f.step) }), `${tree}\nKernel: no bump: the action is only read by a test double\n`).status).toBe(0);
  });
  it('is green when the pull request touches no kernel file', () => {
    expect(ci((f) => f, tree).status).toBe(0);
  });
});
