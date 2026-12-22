/**
 * One temp folder per test run. `/tmp` is memory on some machines, and folders the tests made there piled up: a test that forgot to remove its own, and
 * every run that was killed before its clean-up (22.12: about 4,600 of them). `os.tmpdir()` and Python's `tempfile` read TMPDIR, and the workers and what
 * they start inherit it, so whatever a test makes lands in the run's folder and goes with it at the end, whether the run passed or failed. A killed run
 * cannot clean up; the next run removes the folder of any run whose process is gone.
 */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = /^loomvale-run-(\d+)-/;

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

const remove = (dir: string): void => rmSync(dir, { recursive: true, force: true, maxRetries: 3 });

/** Removes the folders of runs whose process is gone. One that cannot be removed (another user's) is left. */
export function sweepDeadRuns(base: string): string[] {
  const gone = readdirSync(base).filter((f) => { const m = NAME.exec(f); return m !== null && !alive(Number(m[1])); });
  return gone.filter((f) => { try { remove(join(base, f)); return true; } catch { return false; } });
}

/** Makes the run's folder and points TMPDIR at it; the answer puts both back. */
export function openRunTmp(base: string = tmpdir()): { dir: string; close: () => void } {
  sweepDeadRuns(base);
  const before = process.env.TMPDIR;
  const dir = mkdtempSync(join(base, `loomvale-run-${process.pid}-`));
  // tsx keeps its compiled files in the temp folder; they are worth keeping between runs
  const cache = `tsx-${process.getuid?.() ?? 'user'}`;
  try { mkdirSync(join(base, cache), { recursive: true }); symlinkSync(join(base, cache), join(dir, cache)); } catch { /* no link: tsx compiles again */ }
  process.env.TMPDIR = dir;
  let open = true;
  const close = (): void => {
    if (!open) return;
    open = false;
    if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before;
    remove(dir);
  };
  return { dir, close };
}

export default function setup(): () => void {
  const { close } = openRunTmp();
  // a run that ends without its teardown (an error in the start, an interrupt that still exits)
  process.once('exit', close);
  return close;
}
