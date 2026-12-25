/**
 * A picks manifest (`tools/kit-gen/*.manifest.jsonl`) is public: which draw a sprite came from, who picked it and when, and `kit.json` cites its
 * lines by number. How the draw was made, its prompt, seed and note, is a production record and is kept in `picks.jsonl` of the job files
 * (`jobs-home.ts`), one row a line.
 *
 * The public line names its row by a random id (`record`), so a merge that renumbers the lines or an edit of the public text loses nothing.
 *
 *   pnpm art:picks move [--all] [manifest...]   takes the private fields of the branch's new lines over (`--all`: of every line)
 *
 * Without the private repo the rows stay in the checkout's own job files (`.scratch/art-jobs/`), and the commands say so.
 */
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { gitReader } from '../decisions/base.js';
import { jobsFile, onlyHere } from './jobs-home.js';
import { ROOT } from './queue.js';

export const PICKS_FILE = 'picks.jsonl';
export const PICKS_MANIFESTS = /^tools\/kit-gen\/[a-z0-9-]+\.manifest\.jsonl$/;
export const PRIVATE_FIELDS = ['prompt', 'seed', 'note'] as const;

type Line = Record<string, unknown>;
export interface HeldRow { manifest: string; id: string; name?: unknown; held: Line }

/** The private fields a line holds; a null or an empty one says nothing and is not one. */
export function heldOf(line: Line): Line {
  return Object.fromEntries(PRIVATE_FIELDS.filter((k) => line[k] !== undefined && line[k] !== null && line[k] !== '').map((k) => [k, line[k]]));
}

export function openOf(line: Line): Line {
  const held = heldOf(line);
  return Object.fromEntries(Object.entries(line).filter(([k]) => !(k in held)));
}

export function readHeld(root: string): HeldRow[] {
  const path = jobsFile(root, PICKS_FILE);
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l) as HeldRow) : [];
}

/** What the job files hold of a line: undefined when it names no row, null when it names one that is not here. The last row of an id wins. */
function rowOf(line: Line, rows: readonly HeldRow[]): HeldRow | null | undefined {
  return typeof line['record'] === 'string' ? rows.findLast((r) => r.id === line['record']) ?? null : undefined;
}

/** The line with its private fields put back; `away` when it names a row this machine does not hold. */
export function withHeld<T extends object>(line: T, rows: readonly HeldRow[]): T & { away?: true } {
  const row = rowOf(line as Line, rows);
  return row === undefined ? line : row === null ? { ...line, away: true } : { ...line, ...row.held };
}

/** Write the private fields of these lines down, read them back, and answer the public lines: a line may lose its fields only after this returned. */
function hold(root: string, manifest: string, lines: readonly Line[]): Line[] {
  if (resolve(root) !== ROOT && onlyHere(root, PICKS_FILE) === null) throw new Error(`${root} is a copy, not this checkout: its rows do not go to the private record`);
  const path = jobsFile(root, PICKS_FILE);
  const had = readHeld(root);
  const rows: HeldRow[] = [];
  const open = lines.map((line) => {
    const fresh = heldOf(line);
    if (Object.keys(fresh).length === 0) return line;
    const old = rowOf(line, had);
    if (old === null) throw new Error(`${manifest}: ${String(line['name'])} names the row ${String(line['record'])}, which is not in ${path}: move it where that row is`);
    const id = old?.id ?? randomBytes(6).toString('hex');
    rows.push({ manifest, id, name: line['name'], held: { ...old?.held, ...fresh } });
    return { ...openOf(line), record: id };
  });
  mkdirSync(dirname(path), { recursive: true });
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  appendFileSync(path, `${text === '' || text.endsWith('\n') ? '' : '\n'}${rows.map((r) => `${JSON.stringify(r)}\n`).join('')}`);
  const back = readHeld(root);
  lines.forEach((line, i) => {
    const got = withHeld(open[i] as Line, back) as Line;
    for (const [k, v] of Object.entries(line)) if (!isDeepStrictEqual(got[k], v)) throw new Error(`${manifest}: ${k} of ${String(line['name'])} did not read back from ${path}; the manifest is left as it was`);
  });
  return open;
}

/** Add a picked line: the public part to the manifest, the rest to the job files. The answer is its line number. */
export function appendPick(root: string, manifest: string, line: Line): number {
  const path = join(root, manifest);
  const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const lead = before === '' || before.endsWith('\n') ? '' : '\n';
  const number = (before + lead).split('\n').length;
  const clean = JSON.parse(JSON.stringify(line)) as Line; // as a file gives it back: no undefined
  appendFileSync(path, `${lead}${JSON.stringify(hold(root, manifest, [clean])[0])}\n`);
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
      return Object.keys(heldOf(line)).length === 0 ? [] : [{ at: i, line }];
    });
    if (take.length === 0) continue;
    hold(root, file, take.map((t) => t.line)).forEach((open, i) => { lines[take[i]!.at] = JSON.stringify(open); });
    writeFileSync(join(root, file), lines.join('\n'));
    moved.set(file, take.length);
  }
  return moved;
}
