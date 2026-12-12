import { execFile } from 'node:child_process';
import { existsSync, lstatSync, realpathSync, rmdirSync, statSync, unlinkSync, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

import { findStrays, indexedHashes } from './art/stray.js';

const execute = promisify(execFile);

async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    const { stdout } = await execute('git', ['--no-optional-locks', ...args], { cwd });
    return stdout;
  } catch (error) {
    const failure = error as Error & { stderr?: string };
    throw new Error(failure.stderr?.trim() || failure.message, { cause: error });
  }
}

async function worktrees(repo: string) {
  const list = await git(repo, 'worktree', 'list', '--porcelain', '-z');
  return list.split('\0\0').filter(Boolean).map((record) => {
    const [path = '', ...fields] = record.split('\0');
    return { path: path.slice('worktree '.length), locked: fields.some((field) => field === 'locked' || field.startsWith('locked ')) };
  });
}

async function retire(args: string[]): Promise<number> {
  const [target, option] = args;
  if (!target || target.startsWith('--') || args.length > 2 || (option !== undefined && option !== '--dry')) {
    throw new Error('Usage: pnpm wt:retire <worktree path> [--dry]');
  }

  const repo = process.cwd();
  const registered = await worktrees(repo);
  const main = registered[0]?.path;
  if (!main) throw new Error('No worktree list from git');
  const requested = resolve(target);
  const available = registered.filter(({ path }) => existsSync(path));
  if (!existsSync(requested)) throw new Error('Path does not identify a registered worktree of this repository');
  const requestedReal = realpathSync(requested);
  const matches = available.filter(({ path }) => path === requested || realpathSync(path) === requestedReal);
  const worktree = matches.find(({ path }) => path === requested) ?? (matches.length === 1 ? matches[0] : undefined);
  if (!worktree) throw new Error('Path does not identify a registered worktree of this repository');
  const { path } = worktree;
  if (path === main) throw new Error('Cannot retire the main checkout');

  const real = realpathSync(path);
  const checkout = (await git(path, 'rev-parse', '--show-toplevel')).trimEnd();
  const targetCommonDir = (await git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir')).trimEnd();
  const repoCommonDir = (await git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir')).trimEnd();
  if (realpathSync(checkout) !== real || realpathSync(targetCommonDir) !== realpathSync(repoCommonDir)) {
    throw new Error('Registered path does not point to a checkout of this repository');
  }

  const status = (await git(path, 'status', '--porcelain=v1', '-z', '--untracked-files=normal', '--ignore-submodules=none'))
    .split('\0').filter(Boolean);
  if (status.some((entry) => !entry.startsWith('?? '))) throw new Error('Worktree has uncommitted tracked changes');
  if (!(await git(path, 'for-each-ref', '--contains=HEAD', 'refs/remotes/')).trim()) {
    throw new Error('Worktree HEAD is not on any remote branch');
  }

  const strays = findStrays([path], indexedHashes(available.map((entry) => entry.path)));
  if (strays.length > 0) {
    for (const stray of strays) writeSync(2, join(path, stray.file) + '\n');
    writeSync(2, 'Run pnpm art:drafts push <folder> --label <source> --backfill for each folder:\n');
    for (const folder of new Set(strays.map((stray) => stray.folder))) writeSync(2, join(path, folder) + '\n');
    return 1;
  }

  if (worktree.locked) throw new Error('Worktree is locked');
  if (status.length > 0) throw new Error('Worktree has untracked files');
  const entry = lstatSync(path);
  const linked = entry.isSymbolicLink();
  const paths = linked ? `${path} (link) and ${real} (checkout)` : path;
  if (option === '--dry') {
    writeSync(1, `Would remove ${paths}\n`);
    return 0;
  }

  const originalDirectory = linked ? statSync(real) : undefined;
  try {
    await git(main, 'worktree', 'remove', '--', path);
  } catch (error) {
    // Git can clear a symlinked checkout and deregister it, then fail to rmdir the link.
    if (!linked || (await worktrees(main)).some((worktree) => worktree.path === path)) throw error;
  }
  if (originalDirectory) {
    // Only remove an empty remainder. A failed Git cleanup must never become a recursive delete.
    const remainder = lstatSync(real, { throwIfNoEntry: false });
    if (remainder) {
      if (remainder.dev !== originalDirectory.dev || remainder.ino !== originalDirectory.ino) {
        throw new Error(`Worktree directory changed during retirement: ${real}`);
      }
      rmdirSync(real);
    }
    const current = lstatSync(path, { throwIfNoEntry: false });
    if (current) {
      if (current.dev !== entry.dev || current.ino !== entry.ino) throw new Error(`Worktree link changed during retirement: ${path}`);
      unlinkSync(path);
    }
  }
  writeSync(1, `Removed ${paths}\n`);
  return 0;
}

try {
  process.exitCode = await retire(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  writeSync(2, message.replace(/\s*\r?\n\s*/g, ' ') + '\n');
  process.exitCode = 2;
}
