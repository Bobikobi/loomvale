/**
 * Where a draft's row goes. The rows are production records, so they are kept in the private record repo (`record-home.ts`): the public
 * `tools/kit-gen/drafts.jsonl` is still read, and nothing is added to it any more.
 *
 *   read    the public file, then the private rows, folded in that order;
 *   written the private rows alone: `drafts/drafts.jsonl` in the record repo, or, on a machine without it, `.scratch/art-drafts/index.jsonl`
 *           of the same checkout (a person outside the team keeps their own rows there, and every command works the same). Rows there are read on
 *           a machine with the record too, and `pnpm art:drafts move` takes them into it.
 *
 * A command that wrote private rows saves the record (commit and push) once, as it ends. A record that cannot be reached loses nothing: the rows are
 * in the file on this disk, the command says so and ends as it would have, and the next save carries them.
 *
 * Any other path (a test's, a copy's, `ART_DRAFTS_INDEX`) is one plain file, read and written.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { recordHome } from '../record-home.js';

export const PUBLIC_INDEX = 'tools/kit-gen/drafts.jsonl';
export const PRIVATE_INDEX = 'drafts/drafts.jsonl';
export const LOCAL_INDEX = '.scratch/art-drafts/index.jsonl';

export interface IndexHome {
  /** The files read, in the order they are folded. */
  read: string[];
  write: string;
  /** The record repo the written file is in, when it is in one. */
  record: string | null;
}

export function indexHome(path: string): IndexHome {
  if (!path.endsWith(`/${PUBLIC_INDEX}`)) return { read: [path], write: path, record: null };
  const named = recordHome();
  const record = named !== null && existsSync(join(named, 'tools/save.sh')) ? named : null; // a mistyped folder is no record: a row put there would be lost
  const local = join(path.slice(0, -PUBLIC_INDEX.length), LOCAL_INDEX);
  return record === null ? { read: [path, local], write: local, record } : { read: [path, join(record, PRIVATE_INDEX), local], write: join(record, PRIVATE_INDEX), record };
}

const waiting = new Set<string>();

/** When this process ends, once, however many rows it wrote: commit and push the record, or say where the rows are kept without one. */
export function saveAtExit(home: IndexHome): void {
  if (waiting.has(home.write)) return;
  waiting.add(home.write);
  const { record } = home;
  process.once('exit', () => { process.stderr.write(`drafts: ${record === null ? `no private record on this machine (LOOMVALE_RECORD_DIR or its usual folder); the rows are kept in ${home.write}` : saveRecord(record)}\n`); });
}

/** `message` is the commit's, `file` the one to name when the save does not go through. */
export function saveRecord(record: string, message = 'Drafts: new rows', file = PRIVATE_INDEX): string {
  return trySave(record, message, file).said;
}

/** The same, with whether the rows reached the private repo. */
export function trySave(record: string, message: string, file: string): { ok: boolean; said: string } {
  const script = join(record, 'tools/save.sh');
  const kept = `the rows are kept in ${join(record, file)} and go with the next save`;
  if (!existsSync(script)) return { ok: false, said: `no ${script}; ${kept}` };
  const run = spawnSync('bash', [script, message], { cwd: dirname(script), encoding: 'utf8', timeout: 180_000, env: { ...process.env, LOOMVALE_RECORD_DIR: record } });
  const said = run.stdout.trim().split('\n').at(-1) ?? '';
  if (run.status === 0) return { ok: true, said };
  return { ok: false, said: `${said === '' ? `the save did not end (${run.error?.message ?? run.signal ?? run.status})` : said}; ${kept}` };
}
