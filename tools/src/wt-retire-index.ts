import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

import { foldIndex, isAmendment, parseIndex, sha256Hex } from './art/drafts.js';
import { LOCAL_INDEX, PUBLIC_INDEX, indexHome } from './art/drafts-home.js';

function isWithin(root: string, path: string): boolean {
  const child = relative(root, path);
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

/** The working copies can hold draft entries that are absent from Git. Fold each distinct file only once. */
export function indexedHashes(worktrees: readonly string[], retiring: readonly string[] = []): Set<string> {
  const hashes = new Set<string>();
  const seen = new Set<string>();
  const goes = (path: string): boolean => {
    const real = retiring.length > 0 ? realpathSync(path) : path;
    return retiring.some((target) => isWithin(target, real));
  };
  for (const worktree of worktrees) {
    const path = join(worktree, PUBLIC_INDEX);
    if (!existsSync(path) || goes(worktree) || goes(path)) continue;
    const bytes = readFileSync(path);
    const hash = sha256Hex(bytes);
    if (seen.has(hash)) continue;
    seen.add(hash);
    for (const draft of foldIndex(parseIndex(bytes.toString('utf8'))).values()) {
      for (const ref of Object.values(draft.files)) if (ref) hashes.add(ref.sha256);
    }
  }
  // the private rows belong to no worktree, so they still answer for the pictures of one that goes; without a record each checkout that stays has rows of its own
  const { record, write } = indexHome(join(worktrees[0] ?? '/', PUBLIC_INDEX));
  const local = worktrees.map((worktree) => join(worktree, LOCAL_INDEX)).filter((path) => existsSync(path) && !goes(path));
  for (const path of record !== null && existsSync(write) ? [write, ...local] : local) {
    for (const line of parseIndex(readFileSync(path, 'utf8'))) {
      if (!isAmendment(line)) for (const ref of Object.values(line.files)) if (ref) hashes.add(ref.sha256);
    }
  }
  return hashes;
}

/** The draft rows that only this checkout holds: they would go with it. */
export function ownRows(worktree: string): number {
  const path = join(worktree, LOCAL_INDEX);
  return existsSync(path) ? parseIndex(readFileSync(path, 'utf8')).length : 0;
}
