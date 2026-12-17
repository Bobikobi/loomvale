/**
 * decisions-entry-cap: a DECISIONS.md entry the base does not hold has at most 6 body lines and 150 words.
 *
 * An entry is a `## ` heading and what follows it up to the next one. The body counts its non-blank lines
 * and its words. An entry whose heading the base already holds is never measured, so the long entries of
 * the past stay as they are and an edit to one is not refused. Without a base nothing is measured (the
 * base check says so itself).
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
  let fence: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && !fence) fence = marker;
    else if (fence && line.trim() === fence) fence = undefined;
    if (!fence && !marker && line.startsWith('## ')) {
      entries.push({ heading: line.slice(3).trim(), lines: [] });
    } else if (entries.length > 0 && line.trim() !== '') {
      entries.at(-1)!.lines.push(line);
    }
  }
  return entries;
}

export function wordsOf(lines: readonly string[]): number {
  return lines.join(' ').split(/\s+/).filter(Boolean).length;
}

/** `head` and `base` are the texts of DECISIONS.md; `base` is null when no base could be read. */
export function checkDecisionsCap(head: string | null, base: string | null): Issue[] {
  if (head === null || base === null) return [];
  const had = new Set(readEntries(base).map((e) => e.heading));
  const issues: Issue[] = [];
  for (const entry of readEntries(head)) {
    if (had.has(entry.heading)) continue;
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
