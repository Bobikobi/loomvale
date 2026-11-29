/**
 * A claim on a task of the developers' area (public issue 727, stage 2, PR4), as a pure function of the claim and of the hub data,
 * so the site (which shows the countdown and frees the task) and the community loop (which comments on the issue) read the same
 * answer from the same two inputs, and neither has to write anything for a claim to run out.
 *
 *   expires = max(the time it was taken, the newest commit of the pull request that answers the task) + 7 days
 *
 * A claim is `active`, `warning` in its last 24 hours, or `expired`; an expired claim is as good as free: the next person to take
 * the task replaces it. Progress is read, never typed: taken, a pull request is open for it, or done (the gap is closed in the
 * content, or the pull request is no longer open).
 */
import type { HubData } from '@game/schema/hub';
import { gapItem, prItem } from './items';

export const CLAIM_DAYS = 7;
export const CLAIM_WARN_HOURS = 24;
/** how many tasks one account holds at a time */
export const MAX_OPEN_CLAIMS = 3;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface Claim {
  item: string;
  uid: string;
  /** ISO time the task was taken (a renewal by activity is never written: it is read from the hub data) */
  at: string;
  /** the line the task had when it was taken (a pull request's title, a gap's line), so My work can still name it after it is gone */
  label: string;
  /** how the taker is named on the public GitHub issue: their GitHub login or their display name, or "a developer" */
  who: string;
}

/** What the hub data says about the task of an item. */
export interface Link {
  /** the task is still in the feed of this build (a pull request still open, a gap still found) */
  present: boolean;
  /** the open pull request that answers it: the item itself, or the one whose changed files carry the gap */
  pr: number | null;
  /** ISO time of that pull request's newest commit (`pushed_at`), or null when the feed has none: a comment or a label is not work */
  activity: string | null;
}

export function linkOf(item: string, hub: Pick<HubData, 'feed' | 'gaps'>): Link {
  const feed = hub.feed ?? [];
  if (item.startsWith('pr:')) {
    const own = feed.find((i) => prItem(i.number) === item);
    return { present: Boolean(own), pr: own ? own.number : null, activity: own?.pushed_at ?? null };
  }
  const present = (hub.gaps ?? []).some((g) => gapItem(g) === item);
  const answering = feed
    .filter((i) => i.missing.some((g) => gapItem(g) === item))
    .sort((a, b) => Date.parse(b.pushed_at ?? b.updated_at) - Date.parse(a.pushed_at ?? a.updated_at))[0];
  return { present, pr: answering ? answering.number : null, activity: answering?.pushed_at ?? null };
}

export type Progress = 'taken' | 'pr' | 'done';

/** Where the work stands: a pull request is open for it, or it is finished (a gap closed, or a pull request no longer open). */
export function progressOf(item: string, link: Link): Progress {
  if (!link.present) return 'done';
  return item.startsWith('gap:') && link.pr !== null ? 'pr' : item.startsWith('pr:') ? 'pr' : 'taken';
}

export interface Clock {
  /** ISO time the claim runs out */
  expiresAt: string;
  leftMs: number;
  state: 'active' | 'warning' | 'expired';
}

export function clockOf(claim: Pick<Claim, 'at'>, link: Pick<Link, 'activity'>, nowMs: number): Clock {
  const taken = Date.parse(claim.at);
  const seen = link.activity === null ? Number.NEGATIVE_INFINITY : Date.parse(link.activity);
  const expires = Math.max(Number.isNaN(taken) ? 0 : taken, Number.isNaN(seen) ? Number.NEGATIVE_INFINITY : seen) + CLAIM_DAYS * DAY;
  const left = expires - nowMs;
  return { expiresAt: new Date(expires).toISOString(), leftMs: left, state: left <= 0 ? 'expired' : left <= CLAIM_WARN_HOURS * HOUR ? 'warning' : 'active' };
}

/** A claim still holds its task: not expired, and its work not finished. */
export function holds(claim: Claim, hub: Pick<HubData, 'feed' | 'gaps'>, nowMs: number): boolean {
  const link = linkOf(claim.item, hub);
  return progressOf(claim.item, link) !== 'done' && clockOf(claim, link, nowMs).state !== 'expired';
}
