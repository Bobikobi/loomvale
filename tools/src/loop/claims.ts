/**
 * The developers' area's taken tasks, on GitHub (public issue 727, stage 2, PR4). The site holds no GitHub write right: the hourly loop
 * reads the claims from the site's Redis with the READ-ONLY token and writes two kinds of note on the pull request a claim is on,
 * with the loop's own token:
 *   - "taking part": once, when the claim is first seen. It names the taker as they chose on the site (GitHub login, display name
 *     or "a developer"), which the confirm step of the site told them is public.
 *   - "back in the pool": once, when the claim has run out and the pull request is still open.
 * Each note carries a marker with the claim's time, so a second run posts nothing, and a task taken again later has new markers.
 * Only pull request tasks are noted: a gap line has no GitHub page to put a note on, and the site says so in its confirm step.
 * Whether a claim has run out is `clockOf` of tools/src/hub/claims.ts, the same function the site uses, fed the pull request's newest
 * commit date (not `updated_at`: these notes move that).
 */
import { clockOf, type Claim } from '../hub/claims';
import { cappedPush, headCommitDate } from '../hub/feed';
import type { LoopClient } from './github';
import type { Comment, PullRequest } from './types';

/** What the loop needs of the site's Redis: set members and values. Reads only. */
export interface ClaimReader {
  smembers(key: string): Promise<string[]>;
  mget(keys: string[]): Promise<(string | null)[]>;
}

/** The reader from the environment: the Upstash REST pair, with the read-only token. Null (and the loop says why) when not given. */
export function claimReader(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): ClaimReader | null {
  const url = env['UPSTASH_REDIS_REST_URL'] || env['KV_REST_API_URL'];
  // the loop holds only the read-only token: a token that can write is never used here
  const token = env['KV_REST_API_READ_ONLY_TOKEN'];
  if (!url || !token) return null;
  const base = url.replace(/\/+$/, '');
  const ask = async <T>(command: string[]): Promise<T> => {
    const res = await fetcher(base, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`the claims store answered ${res.status}`);
    return ((await res.json()) as { result: T }).result;
  };
  return {
    smembers: (key) => ask<string[]>(['SMEMBERS', key]),
    mget: (keys) => (keys.length ? ask<(string | null)[]>(['MGET', ...keys]) : Promise.resolve([])),
  };
}

/** The store's keys, as web/src/dev/claim-data.ts writes them. */
export const CLAIMS_SET = 'dev:claims';
export const claimKey = (item: string): string => `dev:claim:${item}`;

const parse = (text: string | null): Claim | null => {
  if (!text) return null;
  try {
    const c = JSON.parse(text) as Claim;
    return c && typeof c.item === 'string' && typeof c.at === 'string' && typeof c.who === 'string' ? c : null;
  } catch {
    return null;
  }
};

export const takenMark = (c: Pick<Claim, 'item' | 'at'>): string => `<!-- loomvale-claim:${c.item}:${c.at} -->`;
export const expiredMark = (c: Pick<Claim, 'item' | 'at'>): string => `<!-- loomvale-claim-ran-out:${c.item}:${c.at} -->`;

/** A name safe to print in a public comment: letters, digits, space, _ and - only (no @, no markup, no dots, so no address turns into a link, no line breaks), 40 characters. */
export function safeWho(who: string): string {
  const clean = who.normalize('NFKC').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return clean || 'a developer';
}

const day = (iso: string): string => iso.slice(0, 10);

export function takenNote(c: Claim, expiresAt: string): string {
  const who = safeWho(c.who);
  const subject = who === 'a developer' ? 'A developer' : `**${who}**`;
  return `${takenMark(c)}\n${subject} is taking part in this pull request (since ${day(c.at)}). The claim runs until ${day(expiresAt)}; commits here start the seven days again.`;
}

export function expiredNote(c: Claim): string {
  return `${expiredMark(c)}\nThe claim on this pull request ran out. It is back in the pool: anyone can take part.`;
}

export interface Note {
  pr: number;
  body: string;
}

/**
 * The notes to post, given the claims, the open pull requests with their newest commit dates, the notes already there (the bodies of
 * the pull request's comments) and the time. Pure: a second run over the same inputs after the first one posted gives nothing.
 */
export function planNotes(claims: readonly Claim[], open: ReadonlyMap<number, { pushedAt: string | null; comments: readonly string[] }>, nowMs: number): Note[] {
  const out: Note[] = [];
  for (const c of claims) {
    const n = /^pr:([1-9]\d{0,8})$/.exec(c.item);
    const pr = n ? open.get(Number(n[1])) : undefined;
    if (!n || !pr) continue;
    const clock = clockOf(c, { activity: pr.pushedAt }, nowMs);
    const said = pr.comments.some((b) => b.includes(takenMark(c)));
    if (clock.state !== 'expired') {
      if (!said) out.push({ pr: Number(n[1]), body: takenNote(c, clock.expiresAt) });
    } else if (said && !pr.comments.some((b) => b.includes(expiredMark(c)))) {
      out.push({ pr: Number(n[1]), body: expiredNote(c) });
    }
  }
  return out;
}

export interface ClaimRun {
  client: LoopClient;
  repository: string;
  reader: ClaimReader | null;
  now: Date;
  log?: (line: string) => void;
}

/** Read the claims, look at the pull requests they are on, post the notes that are due. Returns how many it posted. */
export async function runClaims(run: ClaimRun): Promise<number> {
  const log = run.log ?? console.log;
  if (!run.reader) {
    log('note: task claims not read: the Redis URL and read-only token are not given');
    return 0;
  }
  const items = (await run.reader.smembers(CLAIMS_SET)).filter((i) => /^pr:[1-9]\d{0,8}$/.test(i)).slice(0, 200);
  const claims = (await run.reader.mget(items.map(claimKey))).map(parse).filter((c): c is Claim => c !== null);
  if (claims.length === 0) return 0;
  const pulls = await run.client.list<PullRequest>(`/repos/${run.repository}/pulls?state=open&per_page=100`);
  const wanted = new Set(claims.map((c) => Number(c.item.slice(3))));
  const open = new Map<number, { pushedAt: string | null; comments: string[] }>();
  for (const pr of pulls) {
    if (pr.state !== 'open' || !wanted.has(pr.number)) continue;
    const comments = await run.client.list<Comment>(`/repos/${run.repository}/issues/${pr.number}/comments?per_page=100`);
    // the commit's own date is typed by its author: it is cut to GitHub's updated_at, as the feed does
    const commit = await headCommitDate(run.client, run.repository, pr.head?.sha);
    open.set(pr.number, { pushedAt: commit ? cappedPush(commit, pr.updated_at ?? pr.created_at) : null, comments: comments.map((c) => c.body) });
  }
  const notes = planNotes(claims, open, run.now.getTime());
  for (const note of notes) await run.client.write('POST', `/repos/${run.repository}/issues/${note.pr}/comments`, { body: note.body });
  log(`task claims: ${claims.length} read, ${notes.length} note${notes.length === 1 ? '' : 's'} posted`);
  return notes.length;
}
