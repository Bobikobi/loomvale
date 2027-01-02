/**
 * An item shows its own picture (the owner, 08.12: "no item shows another item's picture"). In the bag, the shop and on the ground a cloak that wears the
 * branch's picture reads as a branch.
 *
 * Two items on one picture: the item the picture is named after (`items/branch` is `core/branch`'s) wears its own, every other one BORROWS it. The way out:
 *   - `SHOWS`: the picture shows each of the items named there (raw meat is raw meat, a hare's or a wolf's), each row with its decision;
 *   - `WAITING_FILE`: today's borrowers, by item, each with the reason it waits. A listed item that borrows no more fails, and the list is a registered
 *     ratchet (decisions/ratchets.ts), so a new borrower cannot be written into it.
 * A new borrower of the core is an error. A creator's own item is told in a warning: the guide lets it start on a core picture (docs/creators/README.md).
 *
 * Not covered, said so the silence is not read as clean: an item alone on a picture named after something else, and one picture kept twice under two names.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import type { Issue } from './load';

export const WAITING_FILE = 'tools/src/borrowed-pictures-waiting.json';
const BASE = 'core/base-kit:items/';

/** One picture that shows each of several items. A new name here says that somebody looked. */
export const SHOWS: Readonly<Record<string, { items: readonly string[]; why: string }>> = {
  [`${BASE}torch`]: { items: ['core/torch', 'core/burning-branch'], why: 'a branch held as a torch (decisions/2027-01-01-a-flame-from-any-fire.md)' },
  [`${BASE}raw-meat`]: { items: ['core/hare-meat', 'core/roe-meat', 'core/wolf-meat'], why: 'raw meat on the bone (DECISIONS 2026-12-19, wave 1)' },
  [`${BASE}hare-hide`]: { items: ['core/hare-hide', 'core/roe-hide', 'core/wolf-hide', 'core/hare-fur'], why: "a hide with its fur, for the hides and the fur of the three animals (DECISIONS 2026-12-19, wave 1)" },
  [`${BASE}long-bone`]: { items: ['core/hare-bone', 'core/roe-bone'], why: 'a long bone (DECISIONS 2026-12-19, wave 2)' },
  [`${BASE}tanned-leather`]: { items: ['core/hare-leather', 'core/roe-leather'], why: 'a folded piece of tanned leather (DECISIONS 2026-12-19, wave 2)' },
  [`${BASE}old-coin`]: { items: ['core/old-coin', 'core/maru-coin'], why: 'an old coin (DECISIONS 2026-12-20, wave 5)' },
  [`${BASE}stew-scrap`]: { items: ['core/stew-scrap', 'core/reed-coat-scrap'], why: 'a written page (DECISIONS 2026-12-19, wave 1)' },
};

/** An item and the picture it shows; `file` is the content file that holds it. */
export interface Shown {
  id: string;
  sprite: string;
  file?: string;
}

export interface Borrowed extends Shown {
  /** whose picture it is; every other item on it when it is named after none of them */
  others: string[];
}

const tail = (ref: string): string => ref.slice(ref.lastIndexOf('/') + 1);
const creatorOf = (ref: string): string => ref.slice(0, ref.indexOf('/'));

/** Every item that shows a picture of another, in the order of the ids. */
export function borrowedOf(items: readonly Shown[], shows: typeof SHOWS = SHOWS): Borrowed[] {
  const byPicture = new Map<string, Shown[]>();
  for (const it of items) byPicture.set(it.sprite, [...(byPicture.get(it.sprite) ?? []), it]);
  const out: Borrowed[] = [];
  for (const [sprite, group] of byPicture) {
    // the picture's own item has its name and its creator: a creator's `maru/raw-meat` does not own the core's raw meat
    const owner = group.find((it) => tail(it.id) === tail(sprite) && creatorOf(it.id) === creatorOf(sprite));
    for (const it of group) {
      if (group.length === 1 || it === owner || shows[sprite]?.items.includes(it.id)) continue;
      out.push({ ...it, others: owner ? [owner.id] : group.filter((o) => o !== it).map((o) => o.id).sort() });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** The rule over a set of items: a borrower off the list, a line that waits for nothing, a line with no reason, a `SHOWS` row the content left. */
export function checkBorrowed(items: readonly Shown[], waiting: Readonly<Record<string, string>>, shows: typeof SHOWS = SHOWS): Issue[] {
  const issues: Issue[] = [];
  const borrowed = borrowedOf(items, shows);
  const now = new Set(borrowed.map((b) => b.id));
  for (const b of borrowed) {
    if (Object.hasOwn(waiting, b.id)) continue;
    const core = b.id.startsWith('core/');
    issues.push({
      file: b.file ?? 'content',
      where: `${b.id}.sprite`,
      level: core ? 'error' : 'warning',
      message: `${b.id} shows the picture of ${b.others.join(', ')} (${b.sprite}): ${core ? 'give it a picture of its own, or, when the picture truly shows both, add it to SHOWS in tools/src/borrowed-pictures.ts' : 'it works, and a player reads it as that thing until it has a picture of its own'}`,
    });
  }
  for (const [id, reason] of Object.entries(waiting)) {
    if (!now.has(id)) issues.push({ file: WAITING_FILE, where: id, level: 'error', message: 'this item borrows no picture any more: take its line off the list, which only shrinks' });
    else if (reason.trim() === '') issues.push({ file: WAITING_FILE, where: id, level: 'error', message: 'the line does not say why the item waits' });
  }
  const pictureOf = new Map(items.map((it) => [it.id, it.sprite]));
  for (const [sprite, row] of Object.entries(shows)) {
    for (const id of row.items) if (pictureOf.get(id) !== sprite) issues.push({ file: 'tools/src/borrowed-pictures.ts', where: id, level: 'error', message: `SHOWS says ${id} is shown by ${sprite}, and it is not: take the name off` });
  }
  return issues;
}

/** The list as the repo holds it; empty when the file is not there, so every borrower then fails by name. */
export function readBorrowedWaiting(repo: string): Record<string, string> {
  const path = join(repo, WAITING_FILE);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  } catch (err) {
    throw new Error(`${WAITING_FILE} cannot be read (a merge conflict left in it?): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
}

export const shownItems = (b: Bundle, origin: Readonly<Record<string, string>> = {}): Shown[] =>
  Object.values(b.items).map((it) => ({ id: it.id, sprite: it.sprite, file: origin[it.id] }));

/** The check's own entry, over the repo's list. */
export function borrowedIssues(b: Bundle, origin: Readonly<Record<string, string>>, repo: string): Issue[] {
  return checkBorrowed(shownItems(b, origin), readBorrowedWaiting(repo));
}

/** One info line for `pnpm check`: the items that still wait, by name. */
export function borrowedLine(waiting: Readonly<Record<string, string>>): string {
  const ids = Object.keys(waiting);
  return ids.length === 0 ? 'item pictures: every item shows its own' : `item pictures: ${ids.length} items still show another item's picture (${WAITING_FILE}): ${ids.map(tail).join(', ')}`;
}
