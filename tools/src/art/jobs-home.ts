/**
 * Where the records of the paid and nightly drawing jobs are: the ledger, the job specs, the account pool, the night's queue and log, who may
 * pick, and the picks that closed. They are production records, so they live in `jobs/` of the private record repo (`record-home.ts`). A machine
 * without it keeps its own in `.scratch/art-jobs/` of the checkout, under the same names: put your own `pixellab/pool.json` there to use the route.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { recordHome } from '../record-home.js';
import { trySave } from './drafts-home.js';

export const LEDGER = 'pixellab-ledger.jsonl';
export const POOL = 'pixellab/pool.json';
export const QUEUE = 'pixellab/daily-queue.json';
export const NIGHTS = 'pixellab/nightly-log.jsonl';
export const PICKERS = 'pickers/owner.json';
export const CLOSES = 'prune/pick-closes.json';

/** The record's checkout, or null without one. A folder with no `tools/save.sh` is a mistyped name, not a record. */
function record(): string | null {
  const named = recordHome();
  return named !== null && existsSync(join(named, 'tools/save.sh')) ? named : null;
}

/** The folders of the record whose files count as the repo's own when a draft's uses are looked for: the job files, and `public/`, the files that moved from here. */
export function recordFolders(): string[] {
  const home = record();
  return home === null ? [] : [join(home, 'jobs'), join(home, 'public')];
}

export function jobsFile(root: string, name: string): string {
  const home = record();
  return home === null ? join(root, '.scratch/art-jobs', name) : join(home, 'jobs', name);
}

/** The same, for a file the command cannot go on without: one line says where it was looked for. */
export function neededJobsFile(root: string, name: string, what: string): string {
  const path = jobsFile(root, name);
  if (!existsSync(path)) throw new Error(`${what} is not at ${path} (docs/art/DRAWERS.md, "Where the job files are")`);
  return path;
}

/** The warning a command prints when what it writes stays on this machine, or null with a record. */
export function onlyHere(root: string, name: string): string | null {
  return record() === null ? `ONLY HERE: no private record on this machine (LOOMVALE_RECORD_DIR), so ${jobsFile(root, name)} is the one copy; it goes when this checkout is removed` : null;
}

/** Commit and push what a job wrote: whether it got there, and the line to print. Without a record there is nothing to save. */
export function saveJobs(message: string): { ok: boolean; said: string } | null {
  const home = record();
  return home === null ? null : trySave(home, message, 'jobs/');
}
