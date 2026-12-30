import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Result } from './remote/runner';

function recordedCommit(dist: string): string | undefined {
  // The remote downloader puts the successful game-dist beside its existing result.
  if (basename(dist) !== 'game-dist') return;
  try {
    const result = JSON.parse(readFileSync(join(dirname(dist), 'result.json'), 'utf8')) as Result;
    if (result.kind === 'test' && /^[a-f0-9]{40}$/i.test(result.sha) &&
        result.steps.some((step) => step.name === 'build' && step.exit === 0)) return result.sha;
  } catch {
    // A copied build can travel on its own, without remote metadata.
  }
}

/** Check every input before opening any of them, and report each distinct build once. */
export function reportBuilds(...dirs: (string | undefined)[]): boolean {
  const lines: string[] = [];
  for (const dist of new Set(dirs.filter((dir): dir is string => dir !== undefined).map((dir) => resolve(dir)))) {
    const index = join(dist, 'index.html');
    let fd: number;
    try {
      fd = openSync(index, 'r');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      console.error(`No index.html in the build folder ${dist}.`);
      return false;
    }
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile()) {
        console.error(`No index.html file in the build folder ${dist}.`);
        return false;
      }
      const hash = createHash('sha256').update(readFileSync(fd)).digest('hex').slice(0, 12);
      const commit = recordedCommit(dist);
      lines.push(`Build ${dist} · index ${hash} · built ${stat.mtime.toISOString()} (index mtime)${commit ? ` · commit ${commit}` : ''}`);
    } finally {
      closeSync(fd);
    }
  }
  for (const line of lines) console.log(line);
  return true;
}
