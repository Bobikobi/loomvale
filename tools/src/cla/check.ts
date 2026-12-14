/**
 * The CLA check of a pull request, run by the privileged `workflow_run` job (.github/workflows/cla-check.yml).
 * GitHub restricts `pull_request_target` on public repositories by default (the run page of 14.12: "To allow the event trigger,
 * configure an Actions policy"), so the check no longer runs on that event. It hangs on `workflow_run` of CI instead: the pull request
 * is found through the API from the run's head commit and the head repository's owner and branch (`workflow_run.pull_requests` is empty
 * for a fork), and its author and commits are read through the API too. Nothing a pull request uploads or writes is trusted, and its code
 * is never checked out or run. The commit status `CLA signed` is set on its head. Signing is still by comment (cla.yml's `issue_comment`
 * job, the action unchanged), and the signatures stay in signatures/v1/cla.json on the branch `cla-signatures`.
 */
import type { LoopClient } from '../loop/github';

/** The owner's two accounts: their pull requests carry only their own and their agents' work and need no signature (the owner's word of 1.11.2026, #535). */
export const OWNERS = ['Bobikobi', 'JustArandomGuyFromTheInternet'];
/** Every bot (the community loop, the dependency updates), as the action's allowlist had it. */
const BOT = /\[bot\]$/i;
export const SIGN_PHRASE = 'I have read the CLA Document and I hereby sign the CLA';
export const STATUS_CONTEXT = 'CLA signed';
export const MARKER = '<!-- cla-check -->';
export const SIGNATURES_PATH = 'signatures/v1/cla.json';
export const SIGNATURES_BRANCH = 'cla-signatures';

export interface PullCommit { author: { login: string } | null }
export interface Verdict {
  state: 'success' | 'failure';
  description: string;
  /** logins that must sign, in the order the commits name them */
  unsigned: string[];
  /** commits GitHub could not tie to an account: their author must set the git e-mail to one */
  unlinked: number;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function judge(opener: string, commits: PullCommit[], signed: string[]): Verdict {
  if (OWNERS.some((owner) => same(owner, opener))) return { state: 'success', description: "The owner's own pull request needs no signature", unsigned: [], unlinked: 0 };
  const unsigned: string[] = [];
  let unlinked = 0;
  const needs = (login: string): boolean => !OWNERS.some((owner) => same(owner, login)) && !BOT.test(login) && !signed.some((name) => same(name, login)) && !unsigned.some((name) => same(name, login));
  // The opener signs whatever the commits say: a commit's author is only what git's e-mail claims (an e-mail of an owner's or a bot's
  // noreply address maps to that account), while the opener is the account that really opened the pull request.
  if (needs(opener)) unsigned.push(opener);
  for (const { author } of commits) {
    if (!author) unlinked++;
    else if (needs(author.login)) unsigned.push(author.login);
  }
  if (unsigned.length === 0 && unlinked === 0) return { state: 'success', description: 'Every contributor has signed the CLA', unsigned, unlinked };
  const parts = [unsigned.length > 0 ? `Not yet signed: ${unsigned.join(', ')}` : '', unlinked > 0 ? `${unlinked} commit(s) not tied to a GitHub account` : ''].filter(Boolean);
  return { state: 'failure', description: parts.join('; ').slice(0, 140), unsigned, unlinked };
}

/** The comment the pull request carries, kept in one place by its marker (it is edited, never repeated). */
export function comment(verdict: Verdict, claUrl: string): string {
  if (verdict.state === 'success') return `${MARKER}\nEvery contributor on this pull request has signed the [contributor agreement](${claUrl}), or needs no signature. Thank you.`;
  const lines = [MARKER, `Thank you for your pull request. Before we can take it, the [contributor agreement](${claUrl}) has to be signed once by ${verdict.unsigned.length > 0 ? verdict.unsigned.map((name) => `@${name}`).join(', ') : 'each contributor'}.`];
  if (verdict.unsigned.length > 0) lines.push('', 'You sign it by posting one comment on this pull request, exactly:', '', `**${SIGN_PHRASE}**`, '', 'Comment `recheck` after that to look again.');
  if (verdict.unlinked > 0) lines.push('', `${verdict.unlinked} commit(s) are not tied to a GitHub account: set the e-mail of your git author (\`git config user.email\`) to one that your account lists, then push again.`);
  return lines.join('\n');
}

/** The names that signed: signatures/v1/cla.json on the signatures branch; a missing file is no signatures. */
export async function signedNames(client: LoopClient, repository: string): Promise<string[]> {
  let file: { content?: string; encoding?: string };
  try {
    file = await client.get(`/repos/${repository}/contents/${SIGNATURES_PATH}?ref=${SIGNATURES_BRANCH}`);
  } catch (error) {
    if (error instanceof Error && / failed with 404/.test(error.message)) return [];
    throw error;
  }
  if (file.encoding !== 'base64' || typeof file.content !== 'string') throw new Error('The signatures file is not readable through the contents API');
  const parsed = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')) as { signedContributors?: { name?: unknown }[] };
  return (parsed.signedContributors ?? []).map((entry) => entry.name).filter((name): name is string => typeof name === 'string');
}

/**
 * The open pull request whose head is this commit, from the head repository's owner and branch (a fork's branch included): the list is
 * asked for that head and then filtered by the exact commit, so a stale run of an older head, or another pull request that reuses the
 * branch name, is never judged as this one. `undefined` when CI ran for something that is not an open pull request (a push to main).
 */
export async function findPull(client: LoopClient, repository: string, head: { sha: string; owner: string; branch: string }): Promise<number | undefined> {
  const found = await client.list<{ number: number; head: { sha: string } }>(`/repos/${repository}/pulls?state=open&per_page=100&head=${encodeURIComponent(`${head.owner}:${head.branch}`)}`);
  return found.find((pull) => pull.head.sha === head.sha)?.number;
}

/**
 * An opener who authored none of the commits cannot sign through the action (it records only a commenter it counts among the commits'
 * authors), and judge() asks the opener to sign whatever the commits say. So the opener's own comment of the exact words on this pull
 * request, which GitHub ties to their account, counts here; it is read per pull request and written nowhere.
 */
export function signedInComments(opener: string, comments: { user?: { login: string } | null; body: string }[]): boolean {
  return comments.some((entry) => entry.user != null && same(entry.user.login, opener) && entry.body.trim().toLowerCase() === SIGN_PHRASE.toLowerCase());
}

export async function run(client: LoopClient, repository: string, number: number): Promise<Verdict> {
  const pull = await client.get<{ user: { login: string }; head: { sha: string } }>(`/repos/${repository}/pulls/${number}`);
  const comments = await client.list<{ id: number; body: string; user?: { login: string } | null }>(`/repos/${repository}/issues/${number}/comments?per_page=100`);
  const signed = await signedNames(client, repository);
  if (signedInComments(pull.user.login, comments)) signed.push(pull.user.login);
  const verdict = judge(pull.user.login, await client.list<PullCommit>(`/repos/${repository}/pulls/${number}/commits?per_page=100`), signed);
  const claUrl = `https://github.com/${repository}/blob/develop/CLA.md`;
  await write(client, 'POST', `/repos/${repository}/statuses/${pull.head.sha}`, { state: verdict.state, context: STATUS_CONTEXT, description: verdict.description, target_url: claUrl });
  const mine = comments.find((entry) => entry.body.includes(MARKER));
  // no comment for a pull request that never needed one; an earlier one is edited to say it is signed now
  if (mine) await write(client, 'PATCH', `/repos/${repository}/issues/comments/${mine.id}`, { body: comment(verdict, claUrl) });
  else if (verdict.state === 'failure') await write(client, 'POST', `/repos/${repository}/issues/${number}/comments`, { body: comment(verdict, claUrl) });
  return verdict;
}

async function write(client: LoopClient, method: 'POST' | 'PATCH', path: string, body: unknown): Promise<void> {
  const done = await client.write(method, path, body);
  // the client swallows a 403 as "read-only": for a check that must set a status that is a failure, not a pass
  if (done === undefined && !client.dryRun) throw new Error(`${method} ${path} was refused: the job's token cannot write here`);
}
