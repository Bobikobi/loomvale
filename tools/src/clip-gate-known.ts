/**
 * The walk sheets whose planted foot is known to slide more than the bar of `step-slip` and is shown all the same. A decision entry names each of them, with the most it may slide, in one line
 * of its own, and nothing else does: no flag and no meta can excuse a clip.
 *
 *   - **Known slip:** `human_slow_walk_left` at most 1.5 art px, `human_sneak_left` at most 2.5 art px.
 *
 * The number is a ceiling that may only fall: of two entries that name one sheet the lower holds. The name stands for the kit's own picture of today: cells that are not that picture, byte for
 * byte, are held to the bar. A redraw keeps the number of the drawing before it: it may not slide further, and an entry that is failed or superseded names nothing.
 *
 * An entry is a file of decisions/ until a release folds it into DECISIONS.md (`pnpm decisions:fold`), so both are read and a named sheet stays named after the fold.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DECISIONS_DIR, DECISIONS_FILE, readEntries } from './decisions/entry-cap';
import { decisionFiles } from './decisions/files';

export interface KnownSlip { at_most: number; entry: string }

/** An entry as the log holds it: what to call it, its heading and the lines under it. */
export interface NamedEntry { path: string; heading: string; lines: readonly string[] }

/** A line that sets out to name a slip, however it is written. */
const MEANT = /^\s*(?:[-*+]\s+)?\*\*Known slips?\b/i;
const LINE = /^- \*\*Known slip:\*\* (.+)$/;
/** A sheet of another creator than core is named with the creator before it: `someone/their_walk_left`. */
const ONE = /^`((?:[a-z0-9_-]+\/)?[a-z0-9_-]+)` at most (\d+(?:\.\d+)?) art px$/;
/** Only a choice that stands excuses anything: an entry marked failed or superseded has withdrawn its sheets. */
const STANDS = /^\d{4}-\d{2}-\d{2} \u2705/u;

/** The lines outside a fenced block: an example of the form names nothing. */
function* unfenced(lines: readonly string[]): Generator<string> {
  let fence = false;
  for (const line of lines) {
    if (/^ {0,3}(?:`{3,}|~{3,})/.test(line)) fence = !fence;
    else if (!fence) yield line;
  }
}

/** The sheets the entries name, by their file name. Throws on a line it cannot read: a slip of the pen may not pass for no exception, nor for a wider one. */
export function knownSlips(entries: readonly NamedEntry[]): Map<string, KnownSlip> {
  const known = new Map<string, KnownSlip>();
  for (const { path, heading, lines } of entries) {
    if (!STANDS.test(heading)) continue;
    for (const line of unfenced(lines)) {
      if (!MEANT.test(line)) continue;
      const list = LINE.exec(line)?.[1];
      if (list === undefined) throw new Error(`${path}: "${line.trim()}" is not "- **Known slip:** \`sheet_name\` at most N art px"`);
      for (const part of list.trim().replace(/\.$/, '').split(', ')) {
        const [, sheet, most] = ONE.exec(part) ?? [];
        if (sheet === undefined) throw new Error(`${path}: "${part}" is not \`sheet_name\` at most N art px`);
        const at_most = Number(most);
        if (at_most < (known.get(sheet)?.at_most ?? Infinity)) known.set(sheet, { at_most, entry: path });
      }
    }
  }
  return known;
}

/** Every entry of the repository at `root`: the files of decisions/ by their path, those of DECISIONS.md by their heading. */
export function entriesOf(root: string): NamedEntry[] {
  const log = join(root, DECISIONS_FILE);
  return [
    ...decisionFiles(root).flatMap(({ name, text }) => readEntries(text).map((e) => ({ path: `${DECISIONS_DIR}/${name}`, ...e }))),
    ...(existsSync(log) ? readEntries(readFileSync(log, 'utf8')) : []).map((e) => ({ path: `${DECISIONS_FILE}, "${e.heading}"`, ...e })),
  ];
}

/** What `step-slip` asks for the sheet of a take (`core/base-kit:chars/human_sneak_left`) and its cells. */
export function knownSlipOf(root: string, cells: Buffer | undefined): (tex: string) => KnownSlip | undefined {
  return (tex) => {
    const [, creator, sheet] = /^([a-z0-9_-]+)\/[a-z0-9_-]+:chars\/([a-z0-9_-]+)$/.exec(tex) ?? [];
    if (sheet === undefined || cells === undefined) return undefined;
    const picture = join(root, 'content/kit', creator!, 'chars', `${sheet}.png`);
    if (!existsSync(picture) || !readFileSync(picture).equals(cells)) return undefined;
    return knownSlips(entriesOf(root)).get(creator === 'core' ? sheet : `${creator}/${sheet}`);
  };
}
