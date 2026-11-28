/**
 * Near-duplicate groups: drafts with the same subject, verb and view whose pictures look alike. A group is a label, never a
 * merge: every take stays a draft of its own (memory "keep similar takes"), the group only says which ones are the same take
 * redrawn. The group's id is its first member's id, compared against the first member only (no chaining, so a slow drift of
 * looks cannot pull two different takes into one group).
 *
 * The picture's difference hash (`tools/art/phash.py`, 64 bits) comes from the library page's thumbnails. A draft with no
 * thumbnail has no hash and no group.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { ROOT } from './queue.js';

/** A group takes a draft when its first member's hash is at most this many bits away (of 64). Chosen by eye on contact sheets of pairs (28.11): 0-2 bits are the same picture (a redraw, a re-save), 3-5 are neighbouring frames of one clip with a different pose, 6-8 are different looks (another outfit, another plant). See DECISIONS. */
export const GROUP_BITS = 2;

export function hamming(a: string, b: string): number {
  let diff = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (diff > 0n) {
    n += Number(diff & 1n);
    diff >>= 1n;
  }
  return n;
}

export const PHASH_SCRIPT = join(ROOT, 'tools/art/phash.py');

/** The hash of each id's thumbnail that exists in `dir`; an id with no thumbnail, or a failed read, is left out. */
export function phashesOf(ids: readonly string[], dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const paths = ids.map((id) => [id, join(dir, `${id}.webp`)] as const).filter(([, p]) => existsSync(p));
  if (paths.length === 0) return out;
  const run = spawnSync('python3', ['-I', PHASH_SCRIPT], { input: paths.map(([, p]) => p).join('\n'), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status !== 0) throw new Error(`phash.py failed: ${run.stderr.trim().slice(0, 300)} (it needs python3 and Pillow)`);
  const byPath = new Map(paths.map(([id, p]) => [p, id]));
  for (const line of run.stdout.split('\n')) {
    const [path, hash] = line.split('\t');
    const id = path === undefined ? undefined : byPath.get(path);
    if (id !== undefined && hash !== undefined && /^[0-9a-f]{16}$/.test(hash)) out.set(id, hash);
  }
  return out;
}

export interface Candidate { id: string; key: string; hash: string }

/**
 * The group of each candidate. `seeds` are the first members the index already holds, per key (`id` and `hash` of each); a
 * candidate joins the first seed within `bits`, else becomes a seed itself. Candidates are taken in id order, so the result
 * does not depend on the order the index lists them.
 */
export function assignGroups(candidates: readonly Candidate[], seeds: ReadonlyMap<string, readonly { id: string; hash: string }[]>, bits = GROUP_BITS): Map<string, string> {
  const pool = new Map<string, { id: string; hash: string }[]>([...seeds].map(([k, v]) => [k, [...v]]));
  const out = new Map<string, string>();
  for (const c of [...candidates].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const list = pool.get(c.key) ?? [];
    const seed = list.find((s) => hamming(s.hash, c.hash) <= bits);
    if (seed !== undefined) out.set(c.id, seed.id);
    else {
      list.push({ id: c.id, hash: c.hash });
      pool.set(c.key, list);
      out.set(c.id, c.id);
    }
  }
  return out;
}
