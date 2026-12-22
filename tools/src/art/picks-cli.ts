/** pnpm art:picks move [--all] [manifest...]: see `picks-home.ts`. Without `--all` only the lines this branch adds. */
import { resolveBase } from '../decisions/base.js';
import { jobsFile, saveJobs } from './jobs-home.js';
import { PICKS_FILE, movePicks } from './picks-home.js';
import { ROOT } from './queue.js';

const [verb, ...rest] = process.argv.slice(2);
const files = rest.filter((a) => a !== '--all');
if (verb !== 'move' || files.some((f) => f.startsWith('--'))) {
  process.stderr.write('Usage: pnpm art:picks move [--all] [manifest...]\n');
  process.exit(2);
}
try {
  const base = rest.includes('--all') ? null : resolveBase(process.env, ROOT);
  if (base !== null && base.ref === null) throw new Error(base.issues[0]?.message ?? 'no base to tell the new lines by; --all takes every line');
  const moved = movePicks(ROOT, base?.ref ?? null, files);
  for (const [file, n] of moved) process.stdout.write(`${file}: ${n} line${n === 1 ? '' : 's'} moved to ${jobsFile(ROOT, PICKS_FILE)}\n`);
  if (moved.size === 0) process.stdout.write('nothing to move\n');
  else {
    const saved = saveJobs('Jobs: how picked draws were made');
    if (saved !== null) process.stdout.write(`${saved.said}\n`);
    if (saved?.ok === false) process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
}
