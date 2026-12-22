/**
 * Where the production records are: a private repo checked out beside the public one. The public tree never needs it: a check, a test or a build
 * that reads a record says so and goes on without it, and a command that writes one stops with one line.
 *
 * `LOOMVALE_RECORD_DIR` names the checkout; without it the usual folder, `~/Projects/loomvale-record`, is used when it is there. Under the tests only
 * the variable counts, so a test reads the same on every machine.
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function recordHome(env: NodeJS.ProcessEnv = process.env): string | null {
  const named = env['LOOMVALE_RECORD_DIR'];
  if (named !== undefined && named !== '') return named;
  if (env['VITEST'] !== undefined) return null;
  const usual = join(homedir(), 'Projects/loomvale-record');
  return existsSync(usual) ? usual : null;
}

export class RecordMissing extends Error {
  constructor(what: string) {
    super(`${what} is kept in the private production record, which is not on this machine: set LOOMVALE_RECORD_DIR to its checkout`);
  }
}

/** A path inside the record, or the one-line refusal. */
export function inRecord(what: string, ...parts: string[]): string {
  const home = recordHome();
  if (home === null) throw new RecordMissing(what);
  const path = join(home, ...parts);
  if (!existsSync(path)) throw new RecordMissing(`${what} (${path} is not there)`); // a mistyped folder must not read as an empty record
  return path;
}

/** For a command: run it, or stop with that one line and exit 2. */
export function orStop<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (!(e instanceof RecordMissing)) throw e;
    console.error(e.message);
    return process.exit(2);
  }
}
