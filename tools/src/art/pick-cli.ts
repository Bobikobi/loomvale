/**
 * pnpm art:pick --from picks.json [--dry]
 * pnpm art:pick <pool> <name> <draft-id> [--by who] [--dry]
 *
 * Apply the owner's pick: see `pick.ts`. `--dry` prints what would change and writes nothing.
 */
import { onlyHere, saveJobs } from './jobs-home.js';
import { pickCli } from './pick.js';
import { PICKS_FILE } from './picks-home.js';
import { ROOT } from './queue.js';

try {
  const { text, code } = pickCli(process.argv.slice(2));
  process.stdout.write(text);
  process.exitCode = code;
  const dry = process.argv.includes('--dry');
  const here = dry ? null : onlyHere(ROOT, PICKS_FILE);
  if (here !== null) process.stdout.write(`${here}\n`);
  const saved = dry ? null : saveJobs('Jobs: a pick');
  if (saved !== null) process.stdout.write(`${saved.said}\n`);
  if (saved?.ok === false) process.exitCode = 1;
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
}
