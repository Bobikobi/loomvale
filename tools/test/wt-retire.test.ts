import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { afterEach, beforeEach, expect, test } from 'vitest';

const cli = fileURLToPath(new URL('../src/wt-retire.ts', import.meta.url));
let root: string;
let repo: string;
let plain: string;
let link: string;
let real: string;

const execute = promisify(execFile);

async function git(...args: string[]): Promise<string> {
  const { stdout } = await execute('git', args, { cwd: repo });
  return stdout;
}

async function retire(...args: string[]) {
  try {
    const result = await execute(process.execPath, ['--import', import.meta.resolve('tsx'), cli, ...args], { cwd: repo });
    return { ...result, status: 0 };
  } catch (error) {
    const { code, stdout, stderr } = error as { code: number; stdout: string; stderr: string };
    return { status: code, stdout, stderr };
  }
}

function picture(worktree: string, bytes: string): string {
  const dir = join(worktree, '.scratch', 'study');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'draft.png');
  writeFileSync(path, bytes);
  return path;
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'wt-retire-'));
  repo = join(root, 'repo');
  plain = join(root, 'plain');
  link = join(root, 'linked worktree');
  real = join(root, 'real worktree');
  mkdirSync(repo);
  await git('init', '-q', '-b', 'main');
  writeFileSync(join(repo, '.gitignore'), '/.scratch/\n/tools/kit-gen/drafts.jsonl\n');
  writeFileSync(join(repo, 'tracked.txt'), 'landed\n');
  await git('add', '.');
  await git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'landed');
  await git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
  await git('worktree', 'add', '-qb', 'plain', plain);
  await git('worktree', 'add', '-qb', 'linked', link);
  renameSync(link, real);
  symlinkSync(real, link);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('refuses stray art and names its file and the backfill command', async () => {
  const path = picture(plain, 'unindexed');
  const result = await retire(plain);
  expect(result.stderr).toContain('.scratch/study/draft.png');
  expect(result.stderr).toContain('pnpm art:drafts push <folder> --label <source> --backfill');
  expect(result.status).toBe(1);
  expect(existsSync(path)).toBe(true);
});

test('accepts indexed art and removes the symlinked worktree and its link, preserving the branch', async () => {
  picture(plain, 'another worktree has a stray');
  picture(real, 'indexed');
  const sha256 = createHash('sha256').update('indexed').digest('hex');
  mkdirSync(join(repo, 'tools/kit-gen'), { recursive: true });
  writeFileSync(join(repo, 'tools/kit-gen/drafts.jsonl'), JSON.stringify({
    id: sha256.slice(0, 16),
    files: { raw: { sha256 } },
    sources: [],
  }) + '\n');
  const result = await retire(real);
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(real);
  expect(result.stdout).toContain(link);
  expect(existsSync(real)).toBe(false);
  expect(() => lstatSync(link)).toThrow(/ENOENT/);
  expect(await git('worktree', 'list', '--porcelain')).not.toContain(link);
  expect(await git('branch', '--list', 'linked')).toContain('linked');
});

test('removes an ordinary clean worktree and leaves its branch', async () => {
  expect(await retire(plain)).toMatchObject({ status: 0, stdout: `Removed ${plain}\n` });
  expect(existsSync(plain)).toBe(false);
  expect(await git('branch', '--list', 'plain')).toContain('plain');
});

test('dry run retains the registration, link and checkout', async () => {
  const before = await git('worktree', 'list', '--porcelain');
  const result = await retire(link, '--dry');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Would remove');
  expect(result.stdout).toContain(link);
  expect(result.stdout).toContain(real);
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  expect(existsSync(join(real, 'tracked.txt'))).toBe(true);
  expect(await git('worktree', 'list', '--porcelain')).toBe(before);
});

test('refuses staged and unstaged tracked changes', async () => {
  writeFileSync(join(plain, 'tracked.txt'), 'changed\n');
  for (const staged of [false, true]) {
    if (staged) await git('-C', plain, 'add', 'tracked.txt');
    const result = await retire(plain);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('uncommitted tracked changes');
    expect(existsSync(plain)).toBe(true);
  }
});

test('refuses the main checkout, an unregistered path and a head absent from remote refs', async () => {
  expect(await retire(repo)).toMatchObject({ status: 2, stderr: expect.stringContaining('main checkout') });
  expect(await retire(root)).toMatchObject({ status: 2, stderr: expect.stringContaining('registered worktree') });
  await git('update-ref', '-d', 'refs/remotes/origin/develop');
  expect(await retire(plain)).toMatchObject({ status: 2, stderr: expect.stringContaining('remote branch') });
  expect(existsSync(plain)).toBe(true);
});
