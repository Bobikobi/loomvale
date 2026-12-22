import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

import { foldIndex, isAmendment, parseIndex, sha256Hex } from './art/drafts.js';
import { PUBLIC_INDEX, indexHome } from './art/drafts-home.js';

function isWithin(root: string, path: string): boolean {
  const child = relative(root, path);
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

/** The working copies can hold draft entries that are absent from Git. Fold each distinct file only once. */
export function indexedHashes(worktrees: readonly string[], retiring: readonly string[] = []): Set<string> {
  const hashes = new Set<string>();
  const seen = new Set<string>();
  for (const worktree of worktrees) {
    const path = join(worktree, 'tools/kit-gen/drafts.jsonl');
    if (!existsSync(path)) continue;
    if (retiring.length > 0) {
      const root = realpathSync(worktree);
      const file = realpathSync(path);
      if (retiring.some((target) => isWithin(target, root) || isWithin(target, file))) continue;
    }
    const bytes = readFileSync(path);
    const hash = sha256Hex(bytes);
    if (seen.has(hash)) continue;
    seen.add(hash);
    for (const draft of foldIndex(parseIndex(bytes.toString('utf8'))).values()) {
      for (const ref of Object.values(draft.files)) if (ref) hashes.add(ref.sha256);
    }
  }
  // the private rows belong to no worktree, so they still answer for the pictures of one that goes
  const { record, write } = indexHome(join(worktrees[0] ?? '/', PUBLIC_INDEX));
  if (record !== null && existsSync(write)) {
    for (const line of parseIndex(readFileSync(write, 'utf8'))) {
      if (!isAmendment(line)) for (const ref of Object.values(line.files)) if (ref) hashes.add(ref.sha256);
    }
  }
  return hashes;
}
