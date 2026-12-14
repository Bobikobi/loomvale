/**
 * `pnpm cla:check --head <sha> <head repository owner> <head branch>` (the workflow_run of CI) or `pnpm cla:check --pull <number>` (a signing
 * comment, whose number GitHub gives in the event): the CLA check of that pull request (check.ts). Both come from GitHub's own payload,
 * never from a file a pull request wrote; the branch name is a pull request author's string, so it is only ever sent as a query value.
 */
import { GitHubClient } from '../loop/github';
import { findPull, run } from './check';

const args = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;
const usage = 'usage: GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/name pnpm cla:check (--pull <number> | --head <sha> <owner> <branch>) [--dry-run]';
if (!token || !repository) fail(usage);

try {
  const client = new GitHubClient(token, args.includes('--dry-run'));
  let number: number | undefined;
  if (args[0] === '--pull' && /^[1-9][0-9]{0,8}$/.test(args[1] ?? '')) number = Number(args[1]);
  else if (args[0] === '--head' && /^[0-9a-f]{40}$/.test(args[1] ?? '') && args[2] && args[3]) number = await findPull(client, repository, { sha: args[1] as string, owner: args[2], branch: args[3] });
  else fail(usage);
  if (number === undefined) console.log('No open pull request has this head: nothing to check.');
  else {
    const verdict = await run(client, repository, number);
    console.log(`#${number} ${verdict.state}: ${verdict.description}`);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
