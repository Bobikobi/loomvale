import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placeBlob, putBlob, sweepBlobs } from '../src/blob-store';
import { fetchPainted, type Manifest, placeRooms, sha256 } from '../src/painted-store';
import { shareGameDist } from '../src/remote/cli';

let root: string;
let store: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'blob-store-'));
  store = join(root, 'blobs');
  vi.stubEnv('LOOMVALE_BLOB_DIR', store);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it('replaces a linked room file without writing through to the store or another folder', () => {
  const old = Buffer.from('old room');
  const blob = join(store, sha256(old));
  const from = join(root, 'painted');
  const out = join(root, 'first');
  const first = join(out, 'rooms', 'house.png');
  const second = join(root, 'second.png');
  mkdirSync(store);
  writeFileSync(blob, old);
  mkdirSync(join(out, 'rooms'), { recursive: true });
  linkSync(blob, first);
  linkSync(blob, second);
  mkdirSync(join(from, 'rooms'), { recursive: true });
  writeFileSync(join(from, 'rooms', 'house.png'), 'new room');

  placeRooms(from, out);

  expect(readFileSync(first, 'utf8')).toBe('new room');
  expect(readFileSync(second)).toEqual(old);
  expect(readFileSync(blob)).toEqual(old);
  expect(statSync(first).ino).toBe(statSync(join(store, sha256(Buffer.from('new room')))).ino);
});

async function fetchPicture(folder: string, source: () => Promise<Uint8Array> = async () => picture): Promise<string> {
  const out = join(root, folder, 'public', 'painted');
  const cache = join(root, folder, 'cache');
  await fetchPainted(manifest, { out, cache, source });
  return join(out, manifest.scene, 'picture.png');
}

const picture = Buffer.alloc(4200, 5);
const sum = sha256(picture);
const manifest: Manifest = {
  format: 1, scene: 'land', files: [{ path: 'picture.png', bytes: picture.length, sha256: sum }],
};

it('shares the verified picture inode across output and cache folders', async () => {
  vi.stubEnv('LOOMVALE_BLOB_DIR', undefined);
  const first = await fetchPicture('first');
  const original = statSync(first).ino;
  vi.stubEnv('LOOMVALE_BLOB_DIR', store);
  const noSource = async (): Promise<never> => { throw new Error('source should already be shared'); };
  await fetchPicture('first', noSource);
  const second = await fetchPicture('second', noSource);
  const blob = statSync(join(store, sum));
  expect(statSync(first).ino).not.toBe(original);
  expect(statSync(first).ino).toBe(blob.ino);
  expect(statSync(second).ino).toBe(blob.ino);
  expect(statSync(join(root, 'first', 'cache', sum)).ino).toBe(blob.ino);
  expect(statSync(join(root, 'second', 'cache', sum)).ino).toBe(blob.ino);
  expect(blob.mode & 0o777).toBe(0o444);
});

it('falls back to independent copies when the store path is refused', async () => {
  writeFileSync(store, 'occupied');
  const first = await fetchPicture('first');
  const second = await fetchPicture('second');
  expect(statSync(first).ino).not.toBe(statSync(second).ino);
  expect(readFileSync(first)).toEqual(picture);
  expect(readFileSync(second)).toEqual(picture);
  expect(readFileSync(store, 'utf8')).toBe('occupied');
});

it('places plain copies with no store setting', async () => {
  vi.stubEnv('LOOMVALE_BLOB_DIR', undefined);
  const first = await fetchPicture('first');
  const second = await fetchPicture('second');
  expect(existsSync(store)).toBe(false);
  expect(statSync(first).nlink).toBe(1);
  expect(statSync(second).nlink).toBe(1);
  expect(statSync(first).ino).not.toBe(statSync(second).ino);
  expect(readFileSync(first)).toEqual(picture);
  expect(readFileSync(second)).toEqual(picture);
});

it('sweeps only old blobs with no remaining links', () => {
  mkdirSync(store);
  const add = (text: string, ageDays: number): string => {
    const bytes = Buffer.from(text);
    const blob = putBlob(store, sha256(bytes), bytes);
    const age = new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000);
    utimesSync(blob, age, age);
    return blob;
  };
  const linked = add('linked', 8);
  linkSync(linked, join(root, 'used.png'));
  const young = add('young', 6);
  const old = add('old', 8);
  expect(sweepBlobs(store, true)).toEqual({ count: 1, bytes: 3 });
  expect(existsSync(old)).toBe(true);
  expect(sweepBlobs(store, false)).toEqual({ count: 1, bytes: 3 });
  expect(existsSync(old)).toBe(false);
  expect(existsSync(linked)).toBe(true);
  expect(existsSync(young)).toBe(true);
});

it('joins a downloaded build\'s pictures over 4 KB, leaves its code plain, and a file that cannot be linked as it was', async () => {
  const first = await fetchPicture('first');
  const dist = join(root, 'game-dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  const shared = join(dist, 'picture.png');
  const small = join(dist, 'small.png');
  const failed = join(dist, 'failed.png');
  const script = join(dist, 'assets', 'index.js');
  const other = Buffer.alloc(4200, 8);
  writeFileSync(shared, picture);
  writeFileSync(small, picture.subarray(0, 4096));
  writeFileSync(failed, other);
  writeFileSync(script, picture);
  mkdirSync(join(store, sha256(other)));
  const failedInode = statSync(failed).ino;

  expect(shareGameDist(dist, store)).toEqual({ linked: 1, plain: 1 });
  expect(statSync(shared).ino).toBe(statSync(first).ino);
  expect(statSync(small).nlink).toBe(1);
  expect(statSync(script).nlink).toBe(1);
  expect(statSync(failed).ino).toBe(failedInode);
  expect(readFileSync(failed)).toEqual(other);
  expect(readdirSync(dist).sort()).toEqual(['assets', 'failed.png', 'picture.png', 'small.png']);
});

it('a build is left whole and writable when the store is refused', () => {
  writeFileSync(store, 'occupied');
  const dist = join(root, 'game-dist');
  mkdirSync(dist);
  writeFileSync(join(dist, 'picture.png'), picture);
  expect(shareGameDist(dist, store)).toEqual({ linked: 0, plain: 1 });
  writeFileSync(join(dist, 'picture.png'), 'mine');
});

// the store on a memory disk, the folder on another: a hard link cannot cross
const shm = '/dev/shm';
const otherDisk = existsSync(shm) && statSync(shm).dev !== statSync(tmpdir()).dev;
it.skipIf(!otherDisk)('a store on another disk leaves plain, writable files', async () => {
  const far = mkdtempSync(join(shm, 'blob-store-'));
  try {
    vi.stubEnv('LOOMVALE_BLOB_DIR', far);
    const placed = await fetchPicture('first');
    expect(readFileSync(placed)).toEqual(picture);
    expect(statSync(placed).nlink).toBe(1);
    expect(statSync(placed).mode & 0o200).toBe(0o200);
    expect(shareGameDist(join(root, 'first', 'public'), far)).toEqual({ linked: 0, plain: 1 });
    expect(readFileSync(placed)).toEqual(picture);
    expect(readdirSync(far)).toEqual([]);
  } finally {
    rmSync(far, { recursive: true, force: true });
  }
});

it('a writer killed before it published stops nobody: the next one publishes and links', async () => {
  mkdirSync(store);
  const name = '.loomvale-part-00000000-0000-4000-8000-000000000000';
  const left = join(store, name);
  writeFileSync(left, picture.subarray(0, 100));
  const first = await fetchPicture('first');
  const second = await fetchPicture('second');
  expect(statSync(first).ino).toBe(statSync(join(store, sum)).ino);
  expect(statSync(second).ino).toBe(statSync(first).ino);
  // nothing stays behind but what the killed one left, and the sweep takes that after a day
  expect(readdirSync(store).sort()).toEqual([name, sum]);
  expect(sweepBlobs(store, false).count).toBe(0);
  const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  utimesSync(left, old, old);
  expect(sweepBlobs(store, false)).toEqual({ count: 1, bytes: 100 });
  expect(existsSync(left)).toBe(false);
  // killed between the link and the tidying: two names on one file
  linkSync(join(store, sum), left);
  utimesSync(left, old, old);
  sweepBlobs(store, false);
  expect(readdirSync(store)).toEqual([sum]);
});

it.skipIf(process.getuid?.() === 0)('a write into a linked file is refused, and an edit or an unpack over it lands in a file of its own', () => {
  mkdirSync(store);
  const blob = putBlob(store, sum, picture);
  const mine = join(root, 'mine');
  const theirs = join(root, 'theirs.png');
  mkdirSync(mine);
  placeBlob(blob, theirs);
  const at = join(mine, 'picture.png');
  const fresh = join(root, 'picture.png');
  writeFileSync(fresh, 'another picture');
  const intact = (): void => {
    expect(readFileSync(blob)).toEqual(picture);
    expect(readFileSync(theirs)).toEqual(picture);
  };

  placeBlob(blob, at);
  for (const write of [
    () => writeFileSync(at, 'x'),
    () => writeFileSync(at, 'x', { flag: 'r+' }),
    () => appendFileSync(at, 'x'),
    () => copyFileSync(fresh, at),
  ]) expect(write).toThrow(/EACCES/);
  expect(() => execFileSync('cp', [fresh, at], { stdio: 'pipe' })).toThrow(/ermission denied/);
  expect(readFileSync(at)).toEqual(picture);
  intact();

  execFileSync('sed', ['-i.bak', '1s/^/x/', at]);
  expect(readFileSync(at)).not.toEqual(picture);
  intact();

  rmSync(at, { force: true });
  placeBlob(blob, at);
  execFileSync('tar', ['-cf', join(root, 'a.tar'), '-C', root, 'picture.png']);
  execFileSync('tar', ['-xf', join(root, 'a.tar'), '-C', mine]);
  expect(readFileSync(at, 'utf8')).toBe('another picture');
  intact();
});

it('bytes forced into a linked file are found: the store and the placed lands take the right ones again', async () => {
  const first = await fetchPicture('first');
  await fetchPicture('second');
  chmodSync(first, 0o644);
  writeFileSync(first, Buffer.alloc(4200, 6));
  expect(readFileSync(join(store, sum))).not.toEqual(picture);
  const second = await fetchPicture('second');
  expect(readFileSync(second)).toEqual(picture);
  expect(readFileSync(join(store, sum))).toEqual(picture);
  expect(statSync(second).ino).toBe(statSync(join(store, sum)).ino);
  expect(statSync(second).mode & 0o777).toBe(0o444);
});
