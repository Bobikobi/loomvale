/**
 * One temp folder per test run. `/tmp` is memory on some machines, and folders the tests made there piled up: a test that forgot to remove its own, and
 * every run that was killed before its clean-up (22.12: about 4,600 of them). `os.tmpdir()` and Python's `tempfile` read TMPDIR, and the workers and what
 * they start inherit it, so whatever a test makes lands in the run's folder and goes with it at the end, whether the run passed or failed. A killed run
 * cannot clean up; the next run removes the folder of any run whose process is gone. A sandbox may share the temp folder and number its processes apart,
 * so the name carries the process namespace too: a run of another one cannot be asked whether it lives, and its folder goes only after a day.
 */
import { mkdirSync, mkdtempSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = /^loomvale-run-(\d+)-(\d+)-/;
const DAY_MS = 86_400_000;

/** The process namespace's number; 0 where the system has none to tell. */
export const NAMESPACE = ((): string => { try { return /\d+/.exec(readlinkSync('/proc/self/ns/pid'))?.[0] ?? '0'; } catch { return '0'; } })();

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

const remove = (dir: string): void => rmSync(dir, { recursive: true, force: true, maxRetries: 3 });

/** Removes the folders of runs whose process is gone. One that cannot be removed (another user's) is left. */
export function sweepDeadRuns(base: string): string[] {
  const dead = (f: string): boolean => {
    const m = NAME.exec(f);
    if (m === null) return false;
    return m[1] === NAMESPACE ? !alive(Number(m[2])) : Date.now() - statSync(join(base, f)).mtimeMs > DAY_MS;
  };
  return readdirSync(base).filter((f) => { try { if (!dead(f)) return false; remove(join(base, f)); return true; } catch { return false; } });
}

/** Makes the run's folder and points TMPDIR at it; the answer puts both back. */
export function openRunTmp(base: string = tmpdir()): { dir: string; close: () => void } {
  sweepDeadRuns(base);
  const before = process.env.TMPDIR;
  const dir = mkdtempSync(join(base, `loomvale-run-${NAMESPACE}-${process.pid}-`));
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
  // a shell that names the private record must not have a test read it or write to it; a test that needs one names its own
  process.env['LOOMVALE_RECORD_DIR'] = '';
  const { close } = openRunTmp();
  // a run that ends without its teardown (an error in the start, an interrupt that still exits)
  process.once('exit', close);
  return close;
}
