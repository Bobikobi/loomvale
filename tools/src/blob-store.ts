/**
 * One store of files for every checkout and downloaded build of a machine: `<store>/<sha256>`, read-only, and each place that needs the
 * file is a hard link to it, so two builds that share a picture hold it once. On only where `LOOMVALE_BLOB_DIR` names a folder.
 *
 * A linked file is never written into: a write there would reach every other folder. The mode (0444) refuses it, and the tools here give a
 * changed file by a new one that takes the name (replaceFile). A copy of a build made with `cp -r` is read-only too: to lay another picture
 * over it, `cp --remove-destination`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { accessSync, chmodSync, constants, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const BLOB_SHA = /^[0-9a-f]{64}$/;
const TEMP = /^\.loomvale-part-[0-9a-f-]{36}$/;
const DAY = 24 * 60 * 60 * 1000;

export function sha256(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

function code(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

/** The disk of a path, or of the nearest folder above it that is there. */
function diskOf(path: string): number {
  for (let at = resolve(path); ; at = dirname(at)) {
    const info = statSync(at, { throwIfNoEntry: false });
    if (info || at === dirname(at)) return info?.dev ?? -1;
  }
}

/**
 * The store's folder, or undefined when none is named, this one cannot be used, or `beside` (where the files are wanted) is on another disk,
 * which no hard link reaches: the caller then does what it does without a store, and the store takes no copy of its own.
 */
export function writableBlobStore(dir: string | undefined, beside: string): string | undefined {
  if (!dir) return undefined;
  try {
    if (diskOf(dir) !== diskOf(beside)) return undefined;
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
    return dir;
  } catch {
    return undefined;
  }
}

/** Writes a file of its own beside `path` and gives it the name: what `path` was linked to keeps its bytes. */
export function replaceFile(path: string, write: (temp: string) => void): void {
  const temp = join(dirname(path), `.loomvale-part-${randomUUID()}`);
  try {
    write(temp);
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

/**
 * Puts bytes in the store under their sum (the caller has made or checked it) and names the file. Nothing is reserved: a writer that is
 * killed leaves a temporary file (sweepBlobs takes it) and the next one publishes. The first of two writers wins, by the link that refuses
 * an existing name. A stored file whose bytes or mode are no longer right is replaced; the folders linked to the old one keep it.
 */
export function putBlob(dir: string, sum: string, bytes: Uint8Array): string {
  const path = join(dir, sum);
  const matches = (): boolean => {
    const info = lstatSync(path, { throwIfNoEntry: false });
    return !!info?.isFile() && (info.mode & 0o777) === 0o444 && info.size === bytes.length && readFileSync(path).equals(bytes);
  };
  if (matches()) return path;
  const temp = join(dir, `.loomvale-part-${randomUUID()}`);
  try {
    writeFileSync(temp, bytes, { flag: 'wx' });
    chmodSync(temp, 0o444);
    try {
      linkSync(temp, path);
    } catch (error) {
      if (code(error) !== 'EEXIST') throw error;
      if (!matches()) renameSync(temp, path);
    }
    return path;
  } finally {
    rmSync(temp, { force: true });
  }
}

/** Makes `path` a hard link to the stored file. Throws where it cannot (another disk, no links there), and `path` is as it was. */
export function placeBlob(blob: string, path: string): void {
  const from = lstatSync(blob, { bigint: true });
  const to = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (to?.dev === from.dev && to.ino === from.ino) return;
  replaceFile(path, (temp) => linkSync(blob, temp));
}

/** Removes what no folder links to and is older than 7 days, and a killed writer's temporary file after one. `dry` only counts. */
export function sweepBlobs(dir: string, dry: boolean): { count: number; bytes: number } {
  const swept = { count: 0, bytes: 0 };
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch (error) {
    if (code(error) === 'ENOENT') return swept;
    throw error;
  }
  for (const name of names) {
    const temp = TEMP.test(name);
    if (!temp && !BLOB_SHA.test(name)) continue;
    const path = join(dir, name);
    const info = lstatSync(path, { throwIfNoEntry: false });
    // a writer killed between its link and its tidying left two names on one file: the temporary one goes whatever it is linked to
    if (!info?.isFile() || (!temp && info.nlink !== 1) || Date.now() - info.mtimeMs <= (temp ? 1 : 7) * DAY) continue;
    if (!dry) {
      try {
        unlinkSync(path);
      } catch (error) {
        if (code(error) === 'ENOENT') continue;
        throw error;
      }
    }
    swept.count++;
    if (info.nlink === 1) swept.bytes += info.size;
  }
  return swept;
}
