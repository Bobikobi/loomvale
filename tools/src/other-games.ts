import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { Issue } from './load';
import { trackedFiles } from './private-strings';

export interface NameHashes {
  ci: readonly string[];
  cs: readonly string[];
  titleCase?: readonly string[];
  firstWord?: readonly string[];
}

interface AllowEntry {
  file: string;
  lineHash: string;
  reason: string;
}

type Baseline = Readonly<Record<string, number>>;

const roots = /^(?:(?:docs|content|game|kernel|tools|\.github)\/|schema\/src\/)/;
const extensions = new Set(['.md', '.html', '.txt', '.yml', '.yaml', '.json', '.ts', '.tsx', '.py', '.css']);
const word = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;

function digest(text: string): string {
  return hash('sha256', text);
}

function forbidden(file: string): boolean {
  return file.startsWith('docs/research/') || /^GAP_.*\.md$/.test(basename(file));
}

function inScope(file: string): boolean {
  if (file === 'CREDITS.md' || file.split('/').includes('node_modules') ||
      /^tools\/src\/other-games[^/]*\.json$/.test(file)) return false;
  return forbidden(file) || (roots.test(file) && extensions.has(extname(file))) || /^[^/]+\.md$/.test(file);
}

export function inspectOtherGames(
  files: Iterable<readonly [string, string]>,
  names: NameHashes,
  allow: readonly AllowEntry[],
  baseline: Baseline,
): { issues: Issue[]; counts: Map<string, number>; summary: string } {
  const ci = new Set(names.ci);
  const cs = new Set(names.cs);
  const titleCase = new Set(names.titleCase);
  const firstWord = new Set(names.firstWord);
  const testedFirstWords = new Map<string, boolean>();
  const issues: Issue[] = [];
  const counts = new Map<string, number>();
  const allowed = new Set<string>();
  for (const { file, lineHash, reason } of allow) {
    if (!reason?.trim() || !/^[a-f0-9]{64}$/.test(lineHash)) {
      issues.push({ file: 'tools/src/other-games-allow.json', where: '', level: 'error',
        message: 'Each entry requires a line hash and a licence or credit reason.' });
      continue;
    }
    allowed.add(`${file}\0${lineHash}`);
  }

  const cache = new Map<string, boolean>();
  function matches(text: string, singleWord: boolean): boolean {
    const known = cache.get(text);
    if (known !== undefined) return known;
    const lower = text.toLowerCase();
    const lowerHash = digest(lower);
    // Some full titles are ordinary phrases in lowercase.
    const hit = (ci.has(lowerHash) && (!titleCase.has(lowerHash) || /^\p{Lu}\S* \p{Lu}/u.test(text))) ||
      (singleWord && text !== lower && cs.has(digest(text)));
    if (cache.size < 150_000) cache.set(text, hit);
    return hit;
  }

  for (const [file, source] of files) {
    if (!inScope(file)) continue;
    if (forbidden(file)) {
      issues.push({ file, where: '', level: 'error', message: 'Private research path.' });
      continue;
    }

    const hitLines: number[] = [];
    source.split(/\r?\n/).forEach((line, index) => {
      const words = Array.from(line.matchAll(word));
      let hits = 0;
      for (let start = 0; start < words.length; start++) {
        const first = words[start]!;
        const firstToken = first[0].replace(/['’]s$/i, '');
        if (firstWord.size) {
          const lower = firstToken.toLowerCase();
          let startsName = testedFirstWords.get(lower);
          if (startsName === undefined) {
            startsName = firstWord.has(digest(lower));
            testedFirstWords.set(lower, startsName);
          }
          if (!startsName) continue;
        }
        let window = '';
        for (let end = start; end < words.length && end < start + 4; end++) {
          const last = words[end]!;
          window += end === start ? last[0] : ` ${last[0]}`;
          const normalized = window.replace(/['’]s$/i, '');
          const raw = line.slice(first.index, last.index + last[0].length).replace(/\s+/g, ' ').replace(/['’]s$/i, '');
          if (matches(normalized, start === end) || (raw !== normalized && matches(raw, false))) hits++;
        }
      }
      if (hits && !allowed.has(`${file}\0${digest(line)}`)) {
        for (let i = 0; i < hits; i++) hitLines.push(index + 1);
      }
    });

    if (hitLines.length) counts.set(file, hitLines.length);
    if (hitLines.length > (Object.hasOwn(baseline, file) ? baseline[file]! : 0)) {
      for (const line of new Set(hitLines)) {
        issues.push({ file, where: String(line), level: 'error', message: 'Other-game name.' });
      }
    }
  }

  const remaining = [...counts].filter(([file]) => Object.hasOwn(baseline, file));
  const hits = remaining.reduce((total, [, count]) => total + count, 0);
  const summary = `Other-game baseline: ${hits} hits in ${remaining.length} files.`;
  return { issues, counts, summary };
}

export function* otherGameSources(repo: string): IterableIterator<readonly [string, string]> {
  for (const file of new Set(trackedFiles(repo))) {
    if (!inScope(file)) continue;
    try {
      yield [file, readFileSync(join(repo, file), 'utf8')];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      // A tracked file may have been deleted in the working tree.
    }
  }
}

export function checkOtherGames(
  repo: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): ReturnType<typeof inspectOtherGames> {
  const config = (name: string) => JSON.parse(readFileSync(join(repo, 'tools/src', name), 'utf8'));
  const names = config('other-games.json') as NameHashes;
  const result = inspectOtherGames(otherGameSources(repo), names, config('other-games-allow.json'),
    config('other-games-baseline.json'));
  if (env.GITHUB_EVENT_NAME === 'pull_request' && env.GITHUB_EVENT_PATH) {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) as { pull_request?: { body?: string | null } };
    const body = event.pull_request?.body;
    if (body) result.issues.push(...inspectOtherGames([['<pull-request>.md', body]], names, [], {}).issues);
  }
  return result;
}

export function formatOtherGameIssue(issue: Issue): string | undefined {
  if (issue.message === 'Other-game name.') return `! other-game name: ${issue.file}:${issue.where}`;
  if (issue.message === 'Private research path.') return `! private research path: ${issue.file}`;
  return undefined;
}
