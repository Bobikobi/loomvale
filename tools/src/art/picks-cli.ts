/** pnpm art:picks move [--all] [--local] [manifest...]: see `picks-home.ts`. Without `--all` only the lines this branch adds. `--local`: there is no private record here, keep the rows in this checkout. */
import { resolveBase } from '../decisions/base.js';
import { jobsFile, onlyHere, saveJobs } from './jobs-home.js';
import { PICKS_FILE, movePicks } from './picks-home.js';
import { ROOT } from './queue.js';

const [verb, ...rest] = process.argv.slice(2);
const files = rest.filter((a) => a !== '--all' && a !== '--local');
if (verb !== 'move' || files.some((f) => f.startsWith('--'))) {
  process.stderr.write('Usage: pnpm art:picks move [--all] [--local] [manifest...]\n');
  process.exit(2);
}
try {
  const here = onlyHere(ROOT, PICKS_FILE);
  if (here !== null && !rest.includes('--local')) throw new Error(`${here}. Nothing was moved; --local moves them all the same`);
  const base = rest.includes('--all') ? null : resolveBase(process.env, ROOT);
  if (base !== null && base.ref === null) throw new Error(base.issues[0]?.message ?? 'no base to tell the new lines by; --all takes every line');
  const moved = movePicks(ROOT, base?.ref ?? null, files);
  for (const [file, n] of moved) process.stdout.write(`${file}: ${n} line${n === 1 ? '' : 's'} moved to ${jobsFile(ROOT, PICKS_FILE)}\n`);
  if (moved.size === 0) process.stdout.write('nothing to move\n');
  if (here !== null && moved.size > 0) process.stdout.write(`${here}\n`);
  const saved = saveJobs('Jobs: how picked draws were made'); // also with nothing moved: an earlier save may have failed
  if (saved !== null) process.stdout.write(`${saved.said}\n`);
  if (saved?.ok === false) process.exitCode = 1;
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
}
