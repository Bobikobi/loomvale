/**
 * decisions-entry-cap: a DECISIONS.md entry the base does not hold has at most 6 body lines and 150 words.
 * Over that and up to twice it (12 lines, 300 words) the entry is a notice, not a failure: its size is a fault of
 * form, and a red run for form alone holds a finished change. Over twice the cap it is refused: an essay is not an entry.
 *
 * An entry is a `## ` heading and what follows it up to the next one. The body counts its non-blank lines
 * and its words (a word has a letter or a digit, so a table's bars and a bullet's dash are free). An entry
 * the base already holds is never measured, so the long entries of the past stay as they are and an edit
 * to one is not refused: it is the base's when its body is the same (a retitle) or when its heading is
 * the same up to the status mark (the flip from chosen to superseded the log asks for), each base entry
 * counting once, so a new entry under an old heading is measured. Without a base nothing is measured
 * (the base check says so itself).
 *
 * decisions-place: a new entry is a file of its own in decisions/ (tools/src/decisions/files.ts), not an addition
 * to DECISIONS.md. An entry the release's fold brought from that folder is not new.
 */
import type { Issue } from '../load';

const CHECK = '[decisions-entry-cap]';
const PLACE_CHECK = '[decisions-place]';
export const DECISIONS_FILE = 'DECISIONS.md';
/** One file is one entry here, until a release's prep pull request folds them into DECISIONS.md (`pnpm decisions:fold`). */
export const DECISIONS_DIR = 'decisions';
/**
 * From this day (UTC) a new entry written straight into DECISIONS.md fails the check; before it, the check only warns,
 * so the pull requests open on 2026-12-22 land as they are. Set to fall after the release that follows v0.1.22: move
 * it if that release moves.
 */
export const LOG_APPEND_REFUSED_FROM = '2026-12-29';
export const MAX_BODY_LINES = 6;
export const MAX_BODY_WORDS = 150;
/** Up to this many times the cap an entry is a notice; over it the check fails. */
export const REFUSED_OVER = 2;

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

/** The entries of `head` that `base` does not hold (both texts of DECISIONS.md). */
export function newEntries(head: string, base: string): Entry[] {
  const bodies = new Set<string>();
  const titles = new Map<string, number>();
  for (const e of readEntries(base)) {
    bodies.add(e.lines.join('\n'));
    titles.set(titleKey(e.heading), (titles.get(titleKey(e.heading)) ?? 0) + 1);
  }
  return readEntries(head).filter((entry) => {
    const key = titleKey(entry.heading);
    const left = titles.get(key) ?? 0;
    if (left > 0) titles.set(key, left - 1);
    return left === 0 && !bodies.has(entry.lines.join('\n'));
  });
}

function shortTitle(entry: Entry): string {
  return entry.heading.length > 70 ? `${entry.heading.slice(0, 67)}...` : entry.heading;
}

/** What is wrong with the entry's size and how much it weighs, or null when it is within the cap. */
export function overCap(entry: Entry): { message: string; level: Issue['level'] } | null {
  const words = wordsOf(entry.lines);
  if (entry.lines.length <= MAX_BODY_LINES && words <= MAX_BODY_WORDS) return null;
  const refused = entry.lines.length > MAX_BODY_LINES * REFUSED_OVER || words > MAX_BODY_WORDS * REFUSED_OVER;
  const weight = refused
    ? `over twice that (${MAX_BODY_LINES * REFUSED_OVER} lines, ${MAX_BODY_WORDS * REFUSED_OVER} words) it is refused`
    : `a notice up to twice that, refused beyond`;
  return {
    message: `a new entry has ${entry.lines.length} body lines and ${words} words; the most is ${MAX_BODY_LINES} lines and ${MAX_BODY_WORDS} words (${weight}): say what was tried, the result with its number, why, and when to retry, and put the rest in the pull request ${CHECK}`,
    level: refused ? 'error' : 'warning',
  };
}

/** `head` and `base` are the texts of DECISIONS.md; `base` is null when no base could be read. */
export function checkDecisionsCap(head: string | null, base: string | null): Issue[] {
  if (head === null || base === null) return [];
  return newEntries(head, base).flatMap((entry) => {
    const over = overCap(entry);
    return over === null ? [] : [{ file: DECISIONS_FILE, where: shortTitle(entry), ...over }];
  });
}

/** `folder` holds the texts of the base's files in decisions/: what the fold moves into the log is not a new entry. */
export function checkDecisionsPlace(head: string | null, base: string | null, folder: readonly string[], now = new Date()): Issue[] {
  if (head === null || base === null) return [];
  const refused = now.getTime() >= Date.parse(`${LOG_APPEND_REFUSED_FROM}T00:00:00Z`);
  const same = (e: Entry): string => [e.heading, ...e.lines].join('\n');
  const folded = new Set(folder.flatMap(readEntries).map(same));
  return newEntries(head, base)
    .filter((entry) => !folded.has(same(entry)))
    .map((entry) => ({
      file: DECISIONS_FILE,
      where: shortTitle(entry),
      message: `a new entry is a file of its own, ${DECISIONS_DIR}/YYYY-MM-DD-<slug>.md, so two pull requests never conflict here: move it there and leave ${DECISIONS_FILE} as develop has it${refused ? '' : ` (a warning until ${LOG_APPEND_REFUSED_FROM}, an error from that day on)`} ${PLACE_CHECK}`,
      level: refused ? 'error' as const : 'warning' as const,
    }));
}
