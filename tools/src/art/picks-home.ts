/**
 * A picks manifest (`tools/kit-gen/*.manifest.jsonl`) is public: which draw a sprite came from, who picked it and when, and `kit.json` cites its
 * lines by number. How the draw was made, its prompt, seed and note, is a production record and is kept in `picks.jsonl` of the job files
 * (`jobs-home.ts`), one row a line.
 *
 * A row finds its line by the line's own public text, so a line that got another number in a merge keeps its row; lines whose public text is
 * the same (candidates of one entry) are told apart by their number.
 *
 *   pnpm art:picks move [--all] [manifest...]   takes the private fields of the branch's new lines over (`--all`: of every line)
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { gitReader } from '../decisions/base.js';
import { jobsFile } from './jobs-home.js';

export const PICKS_FILE = 'picks.jsonl';
export const PICKS_MANIFESTS = /^tools\/kit-gen\/[a-z0-9-]+\.manifest\.jsonl$/;
export const PRIVATE_FIELDS = ['prompt', 'seed', 'note'] as const;

type Line = Record<string, unknown>;
export interface HeldRow { manifest: string; line: number; key: string; name?: unknown; held: Line }

/** The private fields a line holds; a null or an empty one says nothing and is not one. */
export function heldOf(line: Line): Line {
  return Object.fromEntries(PRIVATE_FIELDS.filter((k) => line[k] !== undefined && line[k] !== null && line[k] !== '').map((k) => [k, line[k]]));
}

export function openOf(line: Line): Line {
  const held = heldOf(line);
  return Object.fromEntries(Object.entries(line).filter(([k]) => !(k in held)));
}

/** The public text's own mark, whatever the order of its fields. */
function keyOf(line: Line): string {
  const open = openOf(line);
  return createHash('sha256').update(JSON.stringify(Object.keys(open).sort().map((k) => [k, open[k]]))).digest('hex').slice(0, 16);
}

export function readHeld(root: string): HeldRow[] {
  const path = jobsFile(root, PICKS_FILE);
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as HeldRow) : [];
}

/** The line with its private fields put back; as it stands when there is no row for it here. The last row written for a line wins. */
export function withHeld<T extends object>(line: T, manifest: string, number: number, rows: readonly HeldRow[]): T {
  const key = keyOf(line as Line);
  const same = rows.filter((r) => r.manifest === manifest && r.key === key);
  const row = same.findLast((r) => r.line === number) ?? (new Set(same.map((r) => r.line)).size === 1 ? same.at(-1) : undefined);
  return row === undefined ? line : { ...line, ...row.held };
}

/** Write the private fields of these lines down and read them back: a line may lose them only after this returned. */
function hold(root: string, manifest: string, lines: readonly { number: number; line: Line }[]): void {
  const had = new Set(readHeld(root).map((r) => JSON.stringify(r)));
  const rows = lines.filter(({ line }) => Object.keys(heldOf(line)).length > 0)
    .map(({ number, line }) => JSON.stringify({ manifest, line: number, key: keyOf(line), name: line['name'], held: heldOf(line) } satisfies HeldRow));
  const path = jobsFile(root, PICKS_FILE);
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, rows.filter((r) => !had.has(r)).map((r) => `${r}\n`).join(''));
  const back = readHeld(root);
  for (const { number, line } of lines) {
    if (!isDeepStrictEqual(withHeld(openOf(line), manifest, number, back), line)) throw new Error(`${manifest}:${number}: its private fields did not read back from ${path}; the line is left as it was`);
  }
}

/** Add a picked line: the public part to the manifest, the rest to the job files. The answer is its line number. */
export function appendPick(root: string, manifest: string, line: Line): number {
  const path = join(root, manifest);
  const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const lead = before === '' || before.endsWith('\n') ? '' : '\n';
  const number = (before + lead).split('\n').length;
  const clean = JSON.parse(JSON.stringify(line)) as Line; // as a file gives it back: no undefined
  hold(root, manifest, [{ number, line: clean }]);
  appendFileSync(path, `${lead}${JSON.stringify(openOf(clean))}\n`);
  return number;
}

/** Take the private fields out of the manifests' lines: of those `base` does not hold, or of all of them with no base. Returns the lines changed, by manifest. */
export function movePicks(root: string, base: string | null, only: readonly string[] = []): Map<string, number> {
  const all = readdirSync(join(root, 'tools/kit-gen')).map((f) => `tools/kit-gen/${f}`).filter((f) => PICKS_MANIFESTS.test(f)).sort();
  const names = only.map((f) => relative(root, join(root, f)));
  for (const f of names) if (!all.includes(f)) throw new Error(`${f} is no picks manifest here`);
  const files = names.length === 0 ? all : names;
  const old = base === null ? new Map<string, string | null>() : gitReader(base, files, root);
  const moved = new Map<string, number>();
  for (const file of files) {
    const had = new Set((old.get(file) ?? '').split('\n'));
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    const take = lines.flatMap((text, i) => {
      if (text.trim() === '' || had.has(text)) return [];
      const line = JSON.parse(text) as Line;
      return Object.keys(heldOf(line)).length === 0 ? [] : [{ number: i + 1, line }];
    });
    if (take.length === 0) continue;
    hold(root, file, take);
    for (const { number, line } of take) lines[number - 1] = JSON.stringify(openOf(line));
    writeFileSync(join(root, file), lines.join('\n'));
    moved.set(file, take.length);
  }
  return moved;
}
