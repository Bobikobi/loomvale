/**
 * decisions-entry-cap: a DECISIONS.md entry the base does not hold has at most 6 body lines and 150 words.
 *
 * An entry is a `## ` heading and what follows it up to the next one. The body counts its non-blank lines
 * and its words (a word has a letter or a digit, so a table's bars and a bullet's dash are free). An entry
 * the base already holds is never measured, so the long entries of the past stay as they are and an edit
 * to one is not refused: it is the base's when its body is the same (a retitle) or when its heading is
 * the same up to the status mark (the flip from chosen to superseded the log asks for), each base entry
 * counting once, so a new entry under an old heading is measured. Without a base nothing is measured
 * (the base check says so itself).
 */
import type { Issue } from '../load';

const CHECK = '[decisions-entry-cap]';
export const DECISIONS_FILE = 'DECISIONS.md';
export const MAX_BODY_LINES = 6;
export const MAX_BODY_WORDS = 150;

export interface Entry {
  heading: string;
  /** the non-blank lines under the heading */
  lines: string[];
}

/** The entries of a DECISIONS.md text, in order; a fenced block is body, not a heading. */
export function readEntries(text: string): Entry[] {
  const entries: Entry[] = [];
  let fence: { char: string; length: number } | undefined;
  for (const line of text.split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      // a closing fence is the same character, at least as long as the opener, and nothing after it
      if (mark && mark[1]![0] === fence.char && mark[1]!.length >= fence.length && mark[2]!.trim() === '') fence = undefined;
    } else if (mark && !(mark[1]![0] === '`' && mark[2]!.includes('`'))) {
      fence = { char: mark[1]![0]!, length: mark[1]!.length };
    } else if (line.startsWith('## ')) {
      entries.push({ heading: line.slice(3).trim(), lines: [] });
      continue;
    }
    if (entries.length > 0 && line.trim() !== '') entries.at(-1)!.lines.push(line);
  }
  return entries;
}

/** A word has a letter or a digit in it: a table's bars and a bullet's dash are not words. */
export function wordsOf(lines: readonly string[]): number {
  return lines.join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** The heading without its status mark, to match an entry whose status was flipped. */
function titleKey(heading: string): string {
  return heading.replace(/^(\d{4}-\d{2}-\d{2})\s+\S+(?:\s+superseded)?\s+/u, '$1 ').trim();
}

/** `head` and `base` are the texts of DECISIONS.md; `base` is null when no base could be read. */
export function checkDecisionsCap(head: string | null, base: string | null): Issue[] {
  if (head === null || base === null) return [];
  const bodies = new Set<string>();
  const titles = new Map<string, number>();
  for (const e of readEntries(base)) {
    bodies.add(e.lines.join('\n'));
    titles.set(titleKey(e.heading), (titles.get(titleKey(e.heading)) ?? 0) + 1);
  }
  const issues: Issue[] = [];
  for (const entry of readEntries(head)) {
    const key = titleKey(entry.heading);
    const left = titles.get(key) ?? 0;
    if (bodies.has(entry.lines.join('\n'))) {
      if (left > 0) titles.set(key, left - 1);
      continue;
    }
    if (left > 0) {
      titles.set(key, left - 1);
      continue;
    }
    const words = wordsOf(entry.lines);
    if (entry.lines.length <= MAX_BODY_LINES && words <= MAX_BODY_WORDS) continue;
    const title = entry.heading.length > 70 ? `${entry.heading.slice(0, 67)}...` : entry.heading;
    issues.push({
      file: DECISIONS_FILE,
      where: title,
      message: `a new entry has ${entry.lines.length} body lines and ${words} words; the most is ${MAX_BODY_LINES} lines and ${MAX_BODY_WORDS} words: say what was tried, the result with its number, why, and when to retry, and put the rest in the pull request ${CHECK}`,
      level: 'error',
    });
  }
  return issues;
}
