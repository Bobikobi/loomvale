import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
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
let extraEnv: Record<string, string> = {};

const execute = promisify(execFile);
const COMMIT = ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'core.hooksPath=/dev/null'];
let bin: string;
let archive: string;
let remote: string;

async function git(...args: string[]): Promise<string> {
  const { stdout } = await execute('git', args, { cwd: repo });
  return stdout;
}

/** A `gh` that answers `pr list` with the file named by FAKE_GH_OUT (an empty list without one) and records its arguments in FAKE_GH_LOG. */
function fakeGh(): void {
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\necho "$@" >> "$FAKE_GH_LOG"\nif [ -n "$FAKE_GH_OUT" ]; then cat "$FAKE_GH_OUT"; else echo "[]"; fi\n');
  chmodSync(join(bin, 'gh'), 0o755);
}

async function retire(...args: string[]) {
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, WT_RETIRE_ARCHIVE_DIR: archive, FAKE_GH_LOG: join(root, 'gh.log'), ...extraEnv };
  try {
    const result = await execute(process.execPath, ['--import', import.meta.resolve('tsx'), cli, ...args], { cwd: repo, env });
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

function draftIndex(worktree: string, bytes: string): string {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const path = join(worktree, 'tools/kit-gen/drafts.jsonl');
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify({ id: sha256.slice(0, 16), files: { raw: { sha256 } }, sources: [] }) + '\n');
  return path;
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'wt-retire-'));
  repo = join(root, 'repo');
  plain = join(root, 'plain');
  link = join(root, 'linked worktree');
  real = join(root, 'real worktree');
  bin = join(root, 'bin');
  archive = join(root, 'archive');
  remote = join(root, 'remote.git');
  extraEnv = {};
  mkdirSync(bin);
  fakeGh();
  mkdirSync(repo);
  await git('init', '-q', '-b', 'main');
  writeFileSync(join(repo, '.gitignore'), '/.scratch/\n/tools/kit-gen/drafts.jsonl\nnode_modules/\ndist/\ndist-*/\n');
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
  expect(result.stderr).toContain('--archive-strays');
  expect(result.status).toBe(1);
  expect(existsSync(path)).toBe(true);
});

test('accepts indexed art and removes the symlinked worktree and its link, preserving the branch', async () => {
  picture(plain, 'another worktree has a stray');
  picture(real, 'indexed');
  draftIndex(repo, 'indexed');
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
  expect(await retire(plain)).toEqual({ status: 0, stdout: `Removed ${plain}\n`, stderr: '' });
  expect(existsSync(plain)).toBe(false);
  expect(existsSync(archive)).toBe(false);
  expect(await git('branch', '--list', 'plain')).toContain('plain');
});

test('batch continues after refusal and uses the worst folder exit code', async () => {
  const dirty = join(root, 'dirty');
  const stray = join(root, 'stray');
  await git('worktree', 'add', '-qb', 'dirty', dirty);
  await git('worktree', 'add', '-qb', 'stray', stray);
  writeFileSync(join(dirty, 'tracked.txt'), 'still working\n');
  const file = picture(stray, 'unindexed');

  const result = await retire(plain, dirty, stray, link);

  expect(result.status).toBe(2);
  expect(result.stderr).toContain(`${dirty}: Worktree has uncommitted tracked changes\n`);
  expect(result.stderr).toContain(file);
  expect(result.stdout).toBe(`Removed ${plain}\nRemoved ${link} (link) and ${real} (checkout)\n2 removed, 2 refused\n`);
  expect(existsSync(plain)).toBe(false);
  expect(existsSync(real)).toBe(false);
  expect(readFileSync(join(dirty, 'tracked.txt'), 'utf8')).toBe('still working\n');
  expect(existsSync(file)).toBe(true);
});

test('batch reads the draft indexes once and refreshes the worktree list for each path', async () => {
  const survivor = join(root, 'survivor');
  await git('worktree', 'add', '-qb', 'survivor', survivor);
  const source = draftIndex(repo, 'indexed');
  const duplicate = draftIndex(survivor, 'indexed');
  picture(plain, 'indexed');
  picture(real, 'indexed');
  const preload = join(root, 'index-count.cjs');
  const reads = join(root, 'index-reads');
  const gitBin = (await execute('which', ['git'])).stdout.trim();
  const gitSpy = join(bin, 'git');
  writeFileSync(gitSpy, `#!/bin/sh
if [ "$2" = worktree ] && [ "$3" = list ]; then echo worktrees >> "$INDEX_READS"; fi
exec "${gitBin}" "$@"
`);
  chmodSync(gitSpy, 0o755);
  writeFileSync(preload, `
const fs = require('node:fs');
const log = (line) => fs.appendFileSync(process.env.INDEX_READS, line + '\\n');
const readFileSync = fs.readFileSync;
fs.readFileSync = (file, ...args) => {
  if (typeof file === 'string' && file.endsWith('/tools/kit-gen/drafts.jsonl')) log(file);
  return readFileSync(file, ...args);
};
require('node:module').syncBuiltinESMExports();
const parse = JSON.parse;
JSON.parse = (text, ...args) => {
  if (text === ${JSON.stringify(readFileSync(source, 'utf8').trimEnd())}) log('parsed');
  return parse(text, ...args);
};
`);
  extraEnv = { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${preload}`, INDEX_READS: reads };

  const result = await retire(plain, real, '--dry', '--no-tar');

  expect(result).toMatchObject({ status: 0, stderr: '' });
  expect(result.stdout).toBe([
    'Would skip the restore tar (--no-tar)',
    `Would remove ${plain}`,
    'Would skip the restore tar (--no-tar)',
    `Would remove ${link} (link) and ${real} (checkout)`,
    '2 would be removed, 0 refused',
    '',
  ].join('\n'));
  const events = readFileSync(reads, 'utf8').trimEnd().split('\n');
  expect(events[0]).toBe('worktrees');
  expect(events.slice(-2)).toEqual(['worktrees', 'worktrees']);
  expect(events.slice(1, -2).sort()).toEqual([source, duplicate, 'parsed'].sort());
  expect(existsSync(plain)).toBe(true);
  expect(existsSync(real)).toBe(true);
});

test('batch excludes the local index of a target named by the real path of its registered link', async () => {
  const index = draftIndex(real, 'indexed only in the linked worktree');
  const file = picture(plain, 'indexed only in the linked worktree');
  // A non-target's index link also depends on the file inside the batch.
  mkdirSync(join(repo, 'tools/kit-gen'), { recursive: true });
  symlinkSync(index, join(repo, 'tools/kit-gen/drafts.jsonl'));
  expect(await retire(plain, '--dry', '--no-tar')).toEqual({
    status: 0, stderr: '', stdout: `Would skip the restore tar (--no-tar)\nWould remove ${plain}\n`,
  });

  const result = await retire(real, plain, '--no-tar');

  expect(result.status).toBe(1);
  expect(result.stderr).toContain(`${plain}: Worktree has drafts missing from the batch draft index\n`);
  expect(result.stderr).toContain(file);
  expect(result.stdout).toContain('1 removed, 1 refused\n');
  expect(existsSync(real)).toBe(false);
  expect(existsSync(file)).toBe(true);
});

test('--owner-ok is refused for a batch before either worktree is retired', async () => {
  expect(await retire(plain, link, '--owner-ok', 'lane')).toEqual({
    status: 2, stdout: '', stderr: '--owner-ok <lane> applies to one worktree only\n',
  });
  expect(existsSync(plain)).toBe(true);
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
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

async function commitIn(dir: string, file: string, text: string): Promise<string> {
  writeFileSync(join(dir, file), text);
  await execute('git', ['-C', dir, 'add', file]);
  await execute('git', ['-C', dir, ...COMMIT, 'commit', '-qm', file]);
  return (await execute('git', ['-C', dir, 'rev-parse', 'HEAD'])).stdout.trim();
}

/** A worktree on its own branch whose one commit sits only in the remote's `refs/pull/<n>/head`, as after a merged pull request whose branch was deleted. */
async function pulled(n: number): Promise<{ pr: string; head: string }> {
  const pr = join(root, 'pr');
  await git('worktree', 'add', '-qb', 'prbranch', pr);
  const head = await commitIn(pr, 'work.txt', 'landed through a pull request\n');
  await git('init', '-q', '--bare', remote);
  await git('remote', 'add', 'origin', remote);
  await execute('git', ['-C', pr, 'push', '-q', 'origin', `HEAD:refs/pull/${n}/head`]);
  return { pr, head };
}

function answer(...pulls: { number: number; headRefOid: string }[]): void {
  writeFileSync(join(root, 'gh.json'), JSON.stringify(pulls));
  extraEnv = { FAKE_GH_OUT: join(root, 'gh.json') };
}

test('a branch whose pull request merged and whose remote copy is gone is retired when HEAD is inside that pull request\'s head', async () => {
  const { pr, head } = await pulled(7);
  answer({ number: 7, headRefOid: head });
  const result = await retire(pr);
  expect(result).toMatchObject({ status: 0, stderr: '' });
  expect(result.stdout).toContain('merged pull request #7');
  expect(existsSync(pr)).toBe(false);
  expect(readFileSync(join(root, 'gh.log'), 'utf8')).toContain('pr list --state merged --head prbranch');
});

test('the pull request\'s head is fetched from refs/pull/N/head when this clone does not have it', async () => {
  const { pr } = await pulled(8);
  const other = join(root, 'other');
  await execute('git', ['clone', '-q', remote, other]);
  await execute('git', ['-C', other, 'fetch', '-q', 'origin', 'refs/pull/8/head']);
  await execute('git', ['-C', other, 'checkout', '-q', '-b', 'later', 'FETCH_HEAD']);
  const later = await commitIn(other, 'later.txt', 'a commit made after, on the pull request\n');
  await execute('git', ['-C', other, 'push', '-q', 'origin', 'HEAD:refs/pull/8/head']);
  await expect(git('cat-file', '-e', `${later}^{commit}`)).rejects.toThrow();
  answer({ number: 8, headRefOid: later });
  const result = await retire(pr);
  expect(result).toMatchObject({ status: 0, stderr: '' });
  expect(result.stdout).toContain('merged pull request #8');
  expect(existsSync(pr)).toBe(false);
});

test('a HEAD with a commit the merged pull request never carried, or no merged pull request at all, is refused', async () => {
  const { pr, head } = await pulled(9);
  answer({ number: 9, headRefOid: head });
  await commitIn(pr, 'extra.txt', 'work after the pull request merged\n');
  expect(await retire(pr)).toMatchObject({ status: 2, stderr: expect.stringContaining('remote branch') });
  expect(existsSync(pr)).toBe(true);
  writeFileSync(join(root, 'gh.json'), '[]');
  expect(await retire(pr)).toMatchObject({ status: 2, stderr: expect.stringContaining('remote branch') });
  expect(existsSync(pr)).toBe(true);
});

function keep(worktree: string): void {
  mkdirSync(join(worktree, '.scratch', 'notes'), { recursive: true });
  writeFileSync(join(worktree, '.scratch', 'notes', 'log.txt'), 'ignored by git, not lost\n');
  for (const made of ['node_modules/pkg/index.js', 'dist/bundle.js', 'dist-pix/page.js']) {
    mkdirSync(join(worktree, made, '..'), { recursive: true });
    writeFileSync(join(worktree, made), 'made again by a build\n');
  }
}

const tars = (): string[] => (existsSync(archive) ? readdirSync(archive).flatMap((day) => readdirSync(join(archive, day)).map((file) => join(archive, day, file))) : []);

test('archives the strays by relative path and retires with a separate capped restore tar', async () => {
  picture(plain, 'unindexed screenshot'.repeat(100));
  const name = `.scratch/study/${'long name '.repeat(12)}\nsecond.png`;
  writeFileSync(join(plain, name), 'another screenshot');
  keep(plain);
  extraEnv = { WT_RETIRE_TAR_CAP_BYTES: '100' };

  const result = await retire(plain, '--archive-strays');

  expect(result).toMatchObject({ status: 0, stderr: '' });
  const [pictures, restore] = tars().sort();
  expect(result.stdout).toContain(`Archived 2 pictures (1 MB) to ${pictures}`);
  expect((await execute('tar', ['-xOf', pictures!, '.scratch/study/draft.png'])).stdout).toBe('unindexed screenshot'.repeat(100));
  expect((await execute('tar', ['-xOf', pictures!, name])).stdout).toBe('another screenshot');
  expect((await execute('tar', ['-tf', restore!])).stdout).toBe('.scratch/notes/log.txt\n');
  expect(existsSync(plain)).toBe(false);
});

test('an existing picture tar refuses retirement and remains intact', async () => {
  const photo = picture(plain, 'new screenshot');
  mkdirSync(archive);
  const tar = join(archive, 'plain-pictures.tar');
  writeFileSync(tar, 'existing archive');

  expect(await retire(plain, '--archive-strays', archive)).toMatchObject({ status: 2, stderr: expect.stringContaining(`already exists, move it first: ${tar}`) });
  expect(readFileSync(tar, 'utf8')).toBe('existing archive');
  expect(existsSync(photo)).toBe(true);
});

test('rejects relative, missing, and inside-worktree picture archive folders, including through a symlink', async () => {
  const photo = picture(plain, 'screenshot');
  const alias = join(root, 'alias');
  symlinkSync(real, alias);
  for (const [folder, warning] of [
    ['relative', 'must be absolute'],
    [join(root, 'missing'), 'must be an existing directory'],
    [repo, 'must be outside every worktree'],
    [alias, 'must be outside every worktree'],
  ] as const) {
    expect(await retire(plain, '--archive-strays', folder)).toMatchObject({ status: 2, stderr: expect.stringContaining(warning) });
  }
  expect(existsSync(photo)).toBe(true);
  expect(tars()).toEqual([]);
});

test('dry run counts pictures and removals for multiple targets without writing any archive', async () => {
  picture(plain, 'first screenshot');
  picture(real, 'second screenshot');

  const result = await retire(plain, real, '--dry', '--archive-strays', '--no-tar');

  expect(result).toMatchObject({ status: 0, stderr: '' });
  expect(result.stdout.match(/Would archive 1 picture \(1 MB\)/g)).toHaveLength(2);
  expect(result.stdout).toContain('2 would be removed, 0 refused');
  expect(existsSync(archive)).toBe(false);
  expect(existsSync(plain)).toBe(true);
  expect(existsSync(real)).toBe(true);
});

test('one run archives and removes several worktrees with --no-tar while refusing a target with a live log', async () => {
  const active = join(root, 'active');
  await git('worktree', 'add', '-qb', 'active', active);
  picture(active, 'active screenshot');
  const log = liveLog(active, 'STATE.md');
  picture(plain, 'first screenshot');
  picture(real, 'second screenshot');
  mkdirSync(archive);

  const result = await retire(plain, active, real, '--no-tar', '--archive-strays', archive);

  expect(result).toMatchObject({ status: 2, stderr: expect.stringContaining(log) });
  expect(result.stdout).toContain('2 removed, 1 refused');
  expect(readdirSync(archive).sort()).toEqual(['linked worktree-pictures.tar', 'plain-pictures.tar']);
  expect(existsSync(plain)).toBe(false);
  expect(existsSync(real)).toBe(false);
  expect(existsSync(log)).toBe(true);
});

test('refuses a picture tar when free space covers the reserve but falls short of the tar size', async () => {
  const photo = picture(plain, 'screenshot');
  const preload = join(root, 'nearly-full.cjs');
  writeFileSync(preload, `
require('node:fs').statfsSync = () => ({ bavail: 2n * 1024n ** 3n + 10239n, bsize: 1n });
require('node:module').syncBuiltinESMExports();
`);
  extraEnv = { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require=${preload}` };

  expect(await retire(plain, '--archive-strays')).toMatchObject({ status: 2, stderr: expect.stringContaining('10240 bytes needed for the tar plus 2 GiB') });
  expect(existsSync(photo)).toBe(true);
  expect(existsSync(archive)).toBe(false);
});

test('the ignored files go into a restore tar first, read back, without what a build makes again', async () => {
  keep(plain);
  const result = await retire(plain);
  expect(result).toMatchObject({ status: 0, stderr: '' });
  const [tar, ...more] = tars();
  expect(more).toEqual([]);
  expect(tar).toMatch(/wt-retire-\d{4}\/plain\.tar$/);
  expect(result.stdout).toContain(`Archived 1 untracked and ignored files`);
  expect(result.stdout).toContain(tar!);
  expect((await execute('tar', ['-tf', tar!])).stdout).toBe('.scratch/notes/log.txt\n');
  expect(existsSync(plain)).toBe(false);
});

test('a dry run names the tar it would write and writes nothing', async () => {
  keep(plain);
  const result = await retire(plain, '--dry');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('Would archive 1 untracked and ignored files');
  expect(result.stdout).toContain('Would remove');
  expect(tars()).toEqual([]);
  expect(existsSync(join(plain, '.scratch', 'notes', 'log.txt'))).toBe(true);
});

test('a tar over the size cap refuses the retire; --no-tar retires without one', async () => {
  extraEnv = { WT_RETIRE_TAR_CAP_BYTES: '10' };
  mkdirSync(join(plain, '.scratch'), { recursive: true });
  writeFileSync(join(plain, '.scratch', 'big.bin'), 'x'.repeat(100));
  expect(await retire(plain)).toMatchObject({ status: 2, stderr: expect.stringContaining('over the cap') });
  expect(existsSync(plain)).toBe(true);
  expect(tars()).toEqual([]);
  const result = await retire(plain, '--no-tar');
  expect(result).toMatchObject({ status: 0, stderr: '' });
  expect(result.stdout).toContain('Restore tar skipped (--no-tar)');
  expect(existsSync(plain)).toBe(false);
  expect(tars()).toEqual([]);
});

/** The real tar, then a spoiler on whatever file `-cf` wrote: cut short, one content byte flipped (names and headers intact), or emptied. */
const spoilers: Record<string, string> = {
  'cut short': 'truncate -s 600 "$a"',
  'one content byte changed': 'printf Z | dd of="$a" bs=1 seek=512 conv=notrunc 2>/dev/null',
  emptied: '',
};

async function spoilTar(how: string, spoil: string): Promise<void> {
  const real = (await execute('which', ['tar'])).stdout.trim();
  const body = how === 'emptied' ? `${real} --null --no-recursion -T /dev/null -cf "$a"` : spoil;
  writeFileSync(join(bin, 'tar'), `#!/bin/sh\n${real} "$@"\nrc=$?\nprev=\nfor a in "$@"; do if [ "$prev" = "-cf" ]; then ${body}; fi; prev=$a; done\nexit $rc\n`);
  chmodSync(join(bin, 'tar'), 0o755);
}

for (const [how, spoil] of Object.entries(spoilers)) {
  test(`a tar that comes back ${how} is deleted and nothing is removed`, async () => {
    await spoilTar(how, spoil);
    keep(plain);
    expect(await retire(plain)).toMatchObject({ status: 2, stderr: expect.stringContaining('could not be read back') });
    expect(existsSync(join(plain, '.scratch', 'notes', 'log.txt'))).toBe(true);
    expect(tars()).toEqual([]);
  });

  test(`a picture tar that comes back ${how} names the picture and leaves the worktree`, async () => {
    await spoilTar(how, spoil);
    const photo = picture(plain, 'screenshot bytes'.repeat(100));
    const result = await retire(plain, '--archive-strays');
    expect(result).toMatchObject({ status: 2, stderr: expect.stringContaining('.scratch/study/draft.png') });
    if (how === 'one content byte changed') expect(result.stderr).toContain('Picture contents differ');
    if (how === 'emptied') expect(result.stderr).toContain('Missing picture in the tar');
    expect(existsSync(photo)).toBe(true);
    expect(tars()).toEqual([]);
  });
}

test('a tar of the same name already in the archive is never overwritten', async () => {
  keep(plain);
  expect(await retire(plain)).toMatchObject({ status: 0 });
  await git('worktree', 'add', '-q', plain, 'plain');
  keep(plain);
  expect(await retire(plain)).toMatchObject({ status: 2, stderr: expect.stringContaining('already exists') });
  expect(existsSync(plain)).toBe(true);
  expect(tars()).toHaveLength(1);
});

/** A lane's live log: a STATE*.md or HANDOVER*.md in the worktree's `.scratch`, `ageHours` old (a lane keeps writing it while it works; incident of 14.12: a retire took depth-light's live log). */
function liveLog(worktree: string, name: string, ageHours = 0): string {
  const file = join(worktree, '.scratch', ...name.split('/'));
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, 'next step: ...\n');
  const when = new Date(Date.now() - ageHours * 3600_000);
  utimesSync(file, when, when);
  return file;
}

for (const name of ['STATE.md', 'STATE-feed.md', 'HANDOVER.md', 'HANDOVER-1214.md', 'fix/STATE.md', 'lane/deep/HANDOVER-x.md']) {
  test(`refuses a worktree holding ${name} written in the last 24 hours, and says how to override`, async () => {
    const file = liveLog(plain, name, 3);
    for (const args of [[plain], [plain, '--dry']]) {
      const result = await retire(...args);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain(file);
      expect(result.stderr).toContain('--owner-ok <lane>');
      expect(existsSync(file)).toBe(true);
    }
    expect(existsSync(archive)).toBe(false);
  });
}

test('a STATE or HANDOVER file older than 24 hours, or one that is not a STATE or HANDOVER log, does not stop a retire', async () => {
  liveLog(plain, 'STATE.md', 25);
  liveLog(plain, 'HANDOVER-old.md', 72);
  liveLog(plain, 'STATEMENT.txt');
  liveLog(plain, 'notes/restate.md');
  const result = await retire(plain, '--no-tar');
  expect(result).toMatchObject({ status: 0 });
  expect(existsSync(plain)).toBe(false);
});

test('--owner-ok <lane> retires over a live log and says whose it was', async () => {
  liveLog(plain, 'STATE.md', 1);
  const result = await retire(plain, '--owner-ok', 'depth-light', '--no-tar');
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('depth-light');
  expect(existsSync(plain)).toBe(false);
});

test('--owner-ok needs a lane name', async () => {
  liveLog(plain, 'STATE.md', 1);
  for (const args of [['--owner-ok'], ['--owner-ok', '--no-tar'], ['--owner-ok', '']]) {
    const result = await retire(plain, ...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage');
    expect(existsSync(plain)).toBe(true);
  }
});

/** A folder of the kind a machine keeps its timers in: a unit, the env file it names, a script, and a plain list of held folders. */
function timers(): string {
  const dir = join(root, 'timers');
  mkdirSync(dir);
  return dir;
}

test('a worktree named by a systemd unit, its env file, a maintenance script or the holds list is refused, naming the file (16.12: two nightly jobs lost their folders)', async () => {
  const dir = timers();
  writeFileSync(join(dir, 'nightly.service'), `[Service]\nEnvironmentFile=-${join(dir, 'nightly.env')}\nExecStart=/bin/true\n`);
  writeFileSync(join(dir, 'nightly.env'), `JOB_REPO=${plain}\n`);
  writeFileSync(join(dir, 'backup.sh'), `#!/bin/sh\ncd ${link} || exit 1\n`);
  writeFileSync(join(dir, 'holds.txt'), `# folder, then the job that needs it\n${join(root, 'held by list')} the-list-job.service\n`);
  const held = join(root, 'held by list');
  await git('worktree', 'add', '-qb', 'held', held);
  extraEnv = { WT_HELD_DIRS: dir };
  for (const [target, file, job] of [[plain, 'nightly.env', 'nightly.service'], [link, 'backup.sh', 'backup.sh'], [held, 'holds.txt', 'the-list-job.service']] as const) {
    const result = await retire(target, '--dry');
    expect(result.status, `${target}: ${result.stderr}`).toBe(2);
    expect(result.stderr).toContain('named by');
    expect(result.stderr).toContain(join(dir, file));
    expect(result.stderr).toContain(job);
    expect(existsSync(target)).toBe(true);
  }
  // a folder none of them names is still retired
  await git('worktree', 'add', '-qb', 'plain-two', join(root, 'plain-two'));
  expect((await retire(join(root, 'plain-two'), '--dry')).status).toBe(0);
});

test('a finished-run JSONL ledger does not hold a worktree but Markdown and JSON job files do', async () => {
  const dir = timers();
  extraEnv = { WT_HELD_DIRS: dir };
  const row = JSON.stringify({ folder: plain, at: '2026-12-28T13:03:00Z', usd: 1 });
  writeFileSync(join(dir, 'modal-runs.jsonl'), row + '\n');
  const free = await retire(plain, '--dry');
  expect(free.status, free.stderr).toBe(0);

  for (const name of ['job.md', 'job.json']) {
    const file = join(dir, name);
    writeFileSync(file, row + '\n');
    const held = await retire(plain, '--dry');
    expect(held.status, held.stderr).toBe(2);
    expect(held.stderr).toContain(file);
    rmSync(file);
  }
});

test('a job file that is a link, one in a drop-in folder, one that cannot be read: the first two hold, the third and a commented-out line, a longer sibling name or a longer path around the folder do not stop a retire', async () => {
  const dir = timers();
  const elsewhere = join(root, 'dotfiles');
  mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, 'job.service'), `[Service]\nWorkingDirectory=${plain}\n`);
  symlinkSync(join(elsewhere, 'job.service'), join(dir, 'job.service'));
  mkdirSync(join(dir, 'other.service.d'));
  writeFileSync(join(dir, 'other.service.d', 'override.conf'), `[Service]\nWorkingDirectory=${real}\n`);
  extraEnv = { WT_HELD_DIRS: dir };
  for (const [target, file] of [[plain, join(dir, 'job.service')], [real, join(dir, 'other.service.d', 'override.conf')]] as const) {
    const result = await retire(target, '--dry');
    expect(result.status, `${target}: ${result.stderr}`).toBe(2);
    expect(result.stderr).toContain(file);
  }
  rmSync(join(dir, 'job.service'));
  rmSync(join(dir, 'other.service.d'), { recursive: true });
  await git('worktree', 'add', '-qb', 'plain-two', join(root, 'plain-two'));
  const two = join(root, 'plain-two');
  writeFileSync(join(dir, 'sibling.sh'), `cd ${two}-extra\ncd /backup${two}\n# cd ${two}\n`);
  writeFileSync(join(dir, 'locked.sh'), `cd ${two}\n`);
  chmodSync(join(dir, 'locked.sh'), 0);
  symlinkSync(join(dir, 'nowhere'), join(dir, 'dangling.service'));
  expect((await retire(two, '--dry')).status).toBe(0);
});
