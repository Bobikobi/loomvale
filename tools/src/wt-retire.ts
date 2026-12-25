import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, rmdirSync, statfsSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

import { findStrays } from './art/stray.js';
import { heldBy } from './wt-held.js';
import { LOCAL_INDEX } from './art/drafts-home.js';
import { indexedHashes, ownRows } from './wt-retire-index.js';

const execute = promisify(execFile);

/** A file list or a tar listing of a whole checkout is far past the default 1 MiB of a child's output. */
const OUTPUT = 512 * 1024 * 1024;

/** The restore tar of a worktree may not pass this many bytes (WT_RETIRE_TAR_CAP_BYTES moves it, tests only): a bigger one is archived by hand and retired with --no-tar. */
const TAR_CAP = Number(process.env.WT_RETIRE_TAR_CAP_BYTES) || 1024 ** 3;
const PICTURE_RESERVE = 2n * 1024n ** 3n;
const pictureTarEnv = { ...process.env, TAR_OPTIONS: '' };

/** What a build or an install can make again, so the restore tar leaves it out: any folder on the path with one of these names, a `dist-<x>` folder, a TypeScript build record. */
const REMADE = new Set(['node_modules', 'dist', 'build', 'coverage', '.vite', '.vitest', '.cache', '.turbo', 'test-results', 'playwright-report']);

async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    const { stdout } = await execute('git', ['--no-optional-locks', ...args], { cwd, maxBuffer: OUTPUT });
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

/**
 * A branch whose remote copy was deleted after its pull request merged: its HEAD is on no remote branch, but it can sit inside the head
 * `gh` records for a merged pull request of that branch (fetched from `refs/pull/N/head` when this clone lacks it). Returns that pull's number.
 */
async function mergedPullHolding(repo: string, path: string): Promise<number | undefined> {
  const branch = (await git(path, 'branch', '--show-current')).trim();
  if (!branch) return undefined;
  let pulls: unknown;
  try {
    const { stdout } = await execute('gh', ['pr', 'list', '--state', 'merged', '--head', branch, '--limit', '20', '--json', 'number,headRefOid'], { cwd: repo });
    pulls = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(pulls)) return undefined;
  for (const pull of pulls as { number?: unknown; headRefOid?: unknown }[]) {
    const { number, headRefOid } = pull;
    if (typeof number !== 'number' || !Number.isInteger(number) || typeof headRefOid !== 'string' || !/^[0-9a-f]{40}$/.test(headRefOid)) continue;
    let head = headRefOid;
    try {
      await git(repo, 'cat-file', '-e', `${head}^{commit}`);
    } catch {
      try {
        await git(repo, 'fetch', '--quiet', 'origin', `refs/pull/${number}/head`);
        head = (await git(repo, 'rev-parse', 'FETCH_HEAD')).trim();
      } catch {
        continue;
      }
    }
    try {
      await git(path, 'merge-base', '--is-ancestor', 'HEAD', head);
      return number;
    } catch {
      // HEAD has a commit this pull request never carried
    }
  }
  return undefined;
}

/** The untracked and the ignored files of a worktree, minus what a build or an install makes again. */
async function archivable(path: string, pictures: ReadonlySet<string>): Promise<string[]> {
  const listed = [
    ...(await git(path, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard')).split('\0'),
    ...(await git(path, 'ls-files', '-z', '--others', '--exclude-standard')).split('\0'),
  ];
  const kept = [...new Set(listed)].filter((file) => file && !pictures.has(file) && !file.split('/').some((part) => REMADE.has(part) || part.startsWith('dist-')) && !file.endsWith('.tsbuildinfo'));
  if (kept.some((file) => file.includes('\n'))) throw new Error('A file name holds a line break, so the restore tar cannot be read back: archive by hand, then retire with --no-tar');
  return kept.sort();
}

/** A lane's live log (STATE*.md, HANDOVER*.md) written less than this long ago means the worktree still has an owner at work. */
const LIVE_MS = 24 * 3600 * 1000;

/** The live logs of a worktree: every STATE*.md and HANDOVER*.md under its `.scratch`, modified in the last 24 hours (a lane keeps one while it works; 14.12: a retire took depth-light's). */
function liveLogs(path: string, now = Date.now()): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > 6) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!REMADE.has(entry.name)) walk(file, depth + 1);
      } else if (entry.isFile() && /^(STATE|HANDOVER)[^/]*\.md$/.test(entry.name) && now - statSync(file).mtimeMs < LIVE_MS) {
        found.push(file);
      }
    }
  };
  const scratch = join(path, '.scratch');
  if (existsSync(scratch) && lstatSync(scratch).isDirectory()) walk(scratch, 0);
  return found.sort();
}

/** `<archive>/wt-retire-<month><day>`: beside the repo's other archives on the data disk when there is one (WT_RETIRE_ARCHIVE_DIR moves it). */
function archiveFolder(main: string): string {
  const now = new Date();
  const day = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const base = process.env.WT_RETIRE_ARCHIVE_DIR ?? (existsSync('/mnt/data/archive') ? join('/mnt/data/archive', basename(main)) : join(homedir(), 'archive', basename(main)));
  return join(base, `wt-retire-${day}`);
}

async function writeTar(path: string, files: readonly string[], tar: string, pictures = false): Promise<void> {
  const scratch = mkdtempSync(join(pictures ? dirname(tar) : tmpdir(), 'wt-retire-list-'));
  try {
    const list = join(scratch, 'files');
    writeFileSync(list, files.map((file) => `${file}\0`).join(''));
    const options = pictures ? ['--format=gnu', '--blocking-factor=20', '--hard-dereference'] : [];
    await execute('tar', [...options, '--null', '--no-recursion', '-C', path, '-T', list, '-cf', tar], { maxBuffer: OUTPUT, env: pictures ? pictureTarEnv : undefined });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** Writes the tar, lists it and compares it with the folder; a tar that fails either is deleted and nothing is removed. */
async function archive(path: string, files: string[], tar: string): Promise<void> {
  mkdirSync(dirname(tar), { recursive: true });
  try {
    await writeTar(path, files, tar);
    const { stdout } = await execute('tar', ['-tf', tar], { maxBuffer: OUTPUT });
    const held = stdout.split('\n').filter(Boolean);
    if (held.length !== files.length || !files.every((file, i) => held[i] === file)) throw new Error(`the tar lists ${held.length} files, the folder has ${files.length}`);
    await execute('tar', ['--no-recursion', '-C', path, '-df', tar], { maxBuffer: OUTPUT });
  } catch (error) {
    rmSync(tar, { force: true });
    throw new Error(`The restore tar could not be read back (${(error as Error).message.split('\n')[0]}); nothing was removed: ${tar}`, { cause: error });
  }
}

/** The default can be created later. Resolve its existing parent now to check the actual destination and disk. */
async function pictureDestination(folder: string, worktreePaths: string[], mustExist: boolean): Promise<{ folder: string; disk: string }> {
  let parent = folder;
  while (!lstatSync(parent, { throwIfNoEntry: false }) && !mustExist) parent = dirname(parent);
  if (!statSync(parent, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`The picture archive folder must be an existing directory: ${folder}`);
  const disk = realpathSync(parent);
  const destination = resolve(disk, relative(parent, folder));
  const registered = worktreePaths.some((path) => {
    const below = relative(realpathSync(path), destination);
    return below === '' || (!isAbsolute(below) && below !== '..' && !below.startsWith(`..${sep}`));
  });
  // This also catches checkouts belonging to another repository.
  if (registered || (await git(disk, 'rev-parse', '--is-inside-work-tree').catch(() => '')).trim() === 'true') {
    throw new Error(`The picture archive folder must be outside every worktree: ${folder}`);
  }
  return { folder: destination, disk };
}

function planPictures(path: string, files: string[], destination: { folder: string; disk: string }) {
  const tar = join(destination.folder, `${basename(path)}-pictures.tar`);
  if (lstatSync(tar, { throwIfNoEntry: false })) throw new Error(`The picture tar already exists, move it first: ${tar}`);
  const blocks = (bytes: bigint) => (bytes + 511n) / 512n;
  // GNU tar uses 512-byte blocks, a long-name record above 100 bytes, and 20-block output records.
  let tarBlocks = 2n;
  let bytes = 0n;
  for (const file of files) {
    const entry = lstatSync(join(path, file), { bigint: true, throwIfNoEntry: false });
    if (!entry?.isFile()) throw new Error(`Picture is missing or is no longer a regular file: ${file}`);
    bytes += entry.size;
    tarBlocks += 1n + blocks(entry.size);
    const nameBytes = Buffer.byteLength(file);
    if (nameBytes > 100) tarBlocks += 1n + blocks(BigInt(nameBytes + 1));
  }
  const tarBytes = ((tarBlocks + 19n) / 20n) * 10240n;
  const { bavail, bsize } = statfsSync(destination.disk, { bigint: true });
  if (bavail * bsize < tarBytes + PICTURE_RESERVE) {
    throw new Error(`The picture archive disk has less than the ${tarBytes} bytes needed for the tar plus 2 GiB free: ${tar}`);
  }
  const mb = (bytes + (2n ** 20n - 1n)) / 2n ** 20n;
  return { tar, description: `${files.length} ${files.length === 1 ? 'picture' : 'pictures'} (${mb} MB) to ${tar}` };
}

/** GNU tar streams each regular member to stdin. Only names and hashes are returned to Node. */
async function verifyPictures(path: string, files: string[], tar: string): Promise<void> {
  const hashMember = 'hash=$(sha256sum) || exit 1; printf \'%s\\0%s\\0\' "$TAR_FILENAME" "${hash%% *}"';
  let output: string;
  let readError: unknown;
  try {
    ({ stdout: output } = await execute('tar', ['-xf', tar, '--to-command', hashMember], { maxBuffer: OUTPUT, env: pictureTarEnv }));
  } catch (error) {
    readError = error;
    output = (error as { stdout?: string }).stdout ?? '';
  }
  const hashes = new Map<string, string>();
  const fields = output.split('\0');
  for (let i = 0; i + 2 < fields.length; i += 2) {
    const file = fields[i]!;
    if (hashes.has(file)) throw new Error(`Duplicate picture in the tar: ${file}`);
    hashes.set(file, fields[i + 1]!);
  }
  for (const file of files) {
    if (!hashes.has(file)) throw new Error(`Missing picture in the tar: ${file}`);
    const hash = createHash('sha256');
    try {
      for await (const chunk of createReadStream(join(path, file))) hash.update(chunk);
    } catch (error) {
      throw new Error(`Could not read picture on disk: ${file}`, { cause: error });
    }
    if (hash.digest('hex') !== hashes.get(file)) throw new Error(`Picture contents differ: ${file}`);
    hashes.delete(file);
  }
  for (const file of hashes.keys()) throw new Error(`Unexpected picture in the tar: ${file}`);
  if (readError) throw readError;
}

async function archivePictures(path: string, files: string[], tar: string): Promise<void> {
  mkdirSync(dirname(tar), { recursive: true });
  const archiveFile = await open(tar, 'wx').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'EEXIST') throw new Error(`The picture tar already exists, move it first: ${tar}`, { cause: error });
    throw error;
  });
  try {
    await writeTar(path, files, tar, true);
    await archiveFile.sync();
    await verifyPictures(path, files, tar);
  } catch (error) {
    rmSync(tar, { force: true });
    throw new Error(`The picture tar failed verification or writing (${errorText(error)}); nothing was removed: ${tar}`, { cause: error });
  } finally {
    await archiveFile.close();
  }
}

interface RetireOptions {
  dry: boolean;
  noTar: boolean;
  ownerOk: string | undefined;
  archiveStrays: true | string | undefined;
}

interface BatchIndex {
  hashes: ReadonlySet<string>;
  targetRoot: string | undefined;
}

async function retireOne(repo: string, target: string, { dry, noTar, ownerOk, archiveStrays }: RetireOptions, batch?: BatchIndex): Promise<number> {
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
  if (batch && batch.targetRoot !== real) throw new Error('Worktree path changed since the batch draft index was read');
  const checkout = (await git(path, 'rev-parse', '--show-toplevel')).trimEnd();
  const targetCommonDir = (await git(path, 'rev-parse', '--path-format=absolute', '--git-common-dir')).trimEnd();
  const repoCommonDir = (await git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir')).trimEnd();
  if (realpathSync(checkout) !== real || realpathSync(targetCommonDir) !== realpathSync(repoCommonDir)) {
    throw new Error('Registered path does not point to a checkout of this repository');
  }

  const held = heldBy([path, real]);
  if (held.length > 0) throw new Error(`A job on this machine needs this folder, it is named by ${held.join('; ')}: change the job first, then retire`);

  const status = (await git(path, 'status', '--porcelain=v1', '-z', '--untracked-files=normal', '--ignore-submodules=none'))
    .split('\0').filter(Boolean);
  if (status.some((entry) => !entry.startsWith('?? '))) throw new Error('Worktree has uncommitted tracked changes');
  let landed = '';
  if (!(await git(path, 'for-each-ref', '--contains=HEAD', 'refs/remotes/')).trim()) {
    const pull = await mergedPullHolding(repo, path);
    if (!pull) throw new Error("Worktree HEAD is not on any remote branch nor inside a merged pull request's head");
    landed = `HEAD is inside the head of merged pull request #${pull}\n`;
  }

  const own = ownRows(path);
  if (own > 0) throw new Error(`Worktree holds ${own} draft rows of its own (${LOCAL_INDEX}): run pnpm art:drafts move there, or without the private record add them to the same file of another checkout`);

  const strays = findStrays([path], batch?.hashes ?? indexedHashes(available.map((entry) => entry.path)));
  if (strays.length > 0 && archiveStrays === undefined) {
    if (batch) writeSync(2, `${target}: Worktree has drafts missing from the batch draft index\n`);
    for (const stray of strays) writeSync(2, join(path, stray.file) + '\n');
    writeSync(2, 'Run pnpm art:drafts push <folder> --label <source> --backfill for each folder:\n');
    for (const folder of new Set(strays.map((stray) => stray.folder))) writeSync(2, join(path, folder) + '\n');
    writeSync(2, 'For landed worktree screenshots, use --archive-strays [<absolute folder>] to keep a verified tar on disk.\n');
    return 1;
  }

  if (worktree.locked) throw new Error('Worktree is locked');
  const live = liveLogs(path);
  if (live.length > 0 && ownerOk === undefined) {
    throw new Error(`A lane is still writing here (a STATE or HANDOVER log changed in the last 24 hours): ${live.join(' ')}. Ask its lane, then retire with --owner-ok <lane>`);
  }
  if (live.length > 0) writeSync(1, `Live log of ${ownerOk} overridden: ${live.join(' ')}\n`);
  if (status.length > 0) throw new Error('Worktree has untracked files');
  const entry = lstatSync(path);
  const linked = entry.isSymbolicLink();
  const paths = linked ? `${path} (link) and ${real} (checkout)` : path;
  const restoreFolder = archiveFolder(main);
  const pictures = strays.map((stray) => stray.file);
  const customFolder = typeof archiveStrays === 'string';
  const destination = customFolder || pictures.length > 0
    ? await pictureDestination(customFolder ? archiveStrays : resolve(restoreFolder), available.map((entry) => entry.path), customFolder)
    : undefined;
  const picturePlan = destination && pictures.length > 0 ? planPictures(path, pictures, destination) : undefined;
  const files = noTar ? [] : await archivable(path, new Set(pictures));
  const bytes = files.reduce((sum, file) => sum + (lstatSync(join(path, file), { throwIfNoEntry: false })?.size ?? 0), 0);
  if (bytes > TAR_CAP) {
    throw new Error(`The restore tar would hold ${Math.ceil(bytes / 2 ** 20)} MB, over the cap of ${Math.floor(TAR_CAP / 2 ** 20)} MB: archive it by hand, then retire with --no-tar`);
  }
  const tar = join(restoreFolder, `${basename(path)}.tar`);
  if (files.length > 0 && existsSync(tar)) throw new Error(`The restore tar already exists, move it first: ${tar}`);
  if (dry) {
    writeSync(1, landed);
    if (picturePlan) writeSync(1, `Would archive ${picturePlan.description}\n`);
    if (noTar) writeSync(1, 'Would skip the restore tar (--no-tar)\n');
    else if (files.length > 0) writeSync(1, `Would archive ${files.length} untracked and ignored files (${bytes} bytes) to ${tar}\n`);
    writeSync(1, `Would remove ${paths}\n`);
    return 0;
  }
  writeSync(1, landed);
  if (picturePlan) {
    await archivePictures(path, pictures, picturePlan.tar);
    writeSync(1, `Archived ${picturePlan.description}\n`);
  }
  if (noTar) writeSync(1, 'Restore tar skipped (--no-tar)\n');
  else if (files.length > 0) {
    await archive(path, files, tar);
    writeSync(1, `Archived ${files.length} untracked and ignored files (${bytes} bytes) to ${tar}\n`);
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

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s*\r?\n\s*/g, ' ');
}

function targetRoot(target: string): string | undefined {
  try {
    return realpathSync(resolve(target));
  } catch {
    // retireOne reports unavailable paths with the fresh registration list.
    return undefined;
  }
}

async function retireBatch(repo: string, targets: string[], options: RetireOptions): Promise<number> {
  const roots = targets.map(targetRoot);
  let hashes: ReadonlySet<string>;
  try {
    const available = (await worktrees(repo)).map(({ path }) => path).filter((path) => existsSync(path));
    hashes = indexedHashes(available, roots.filter((root) => root !== undefined));
  } catch (error) {
    for (const target of targets) writeSync(2, `${target}: Could not read the batch draft index: ${errorText(error)}\n`);
    writeSync(1, `0 removed, ${targets.length} refused\n`);
    return 2;
  }

  let worst = 0;
  let removed = 0;
  for (const [i, target] of targets.entries()) {
    try {
      const code = await retireOne(repo, target, options, { hashes, targetRoot: roots[i] });
      worst = Math.max(worst, code);
      if (code === 0) removed++;
    } catch (error) {
      writeSync(2, `${target}: ${errorText(error)}\n`);
      worst = 2;
    }
  }
  writeSync(1, `${removed} ${options.dry ? 'would be removed' : 'removed'}, ${targets.length - removed} refused\n`);
  return worst;
}

async function retire(args: string[]): Promise<number> {
  const usage = 'Usage: pnpm wt:retire <worktree path> [<worktree path>...] [--dry] [--no-tar] [--archive-strays [<absolute folder>]] [--owner-ok <lane>]';
  const [first, ...rest] = args;
  if (!first || first.startsWith('--')) throw new Error(usage);
  const targets = [first];
  const flags = new Set<string>();
  let ownerOk: string | undefined;
  let archiveStrays: true | string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] ?? '';
    if (arg === '--owner-ok') {
      const lane = rest[++i];
      if (!lane || lane.startsWith('--') || ownerOk !== undefined) throw new Error(usage);
      ownerOk = lane;
    } else if (arg === '--archive-strays') {
      if (archiveStrays !== undefined) throw new Error(usage);
      const folder = rest[i + 1];
      if (folder !== undefined && !folder.startsWith('-')) {
        if (!isAbsolute(folder)) throw new Error(`The picture archive folder must be absolute: ${folder}`);
        archiveStrays = folder;
        i++;
      } else {
        archiveStrays = true;
      }
    } else if (arg === '--dry' || arg === '--no-tar') {
      if (flags.has(arg)) throw new Error(usage);
      flags.add(arg);
    } else if (arg && !arg.startsWith('-')) {
      targets.push(arg);
    } else {
      throw new Error(usage);
    }
  }
  if (targets.length > 1 && ownerOk !== undefined) throw new Error('--owner-ok <lane> applies to one worktree only');
  const options = { dry: flags.has('--dry'), noTar: flags.has('--no-tar'), ownerOk, archiveStrays };
  const repo = process.cwd();
  return targets.length === 1 ? retireOne(repo, first, options) : retireBatch(repo, targets, options);
}

try {
  process.exitCode = await retire(process.argv.slice(2));
} catch (error) {
  writeSync(2, errorText(error) + '\n');
  process.exitCode = 2;
}
