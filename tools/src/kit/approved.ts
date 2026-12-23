/**
 * An approved picture stays the picture that was approved. `approved.lock.json` beside this file holds one row for each: the picture's place under
 * `content/kit/`, the hash of its pixels, and the id of the record that approved it (the record itself is in the private repo; no word of it stands here).
 * `pnpm check` refuses a picture whose pixels are no longer the row's, and a row that took new pixels without a new record. A picture that leaves the kit
 * takes its row with it, and that is left to the review.
 *
 * A picture enters the list when somebody laid the approved drawing beside the kit's file and saw one picture. Many approved looks have no row yet
 * (a scene's light, a pace, a picture whose file is about to change), so a missing row says nothing. The hash is of the pixels, not the file: a PNG packed again is the same picture.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PNG } from 'pngjs';
import { derivedOf, readPng } from '../pngcache';
import type { Issue } from '../load';

export const APPROVED_FILE = 'tools/src/kit/approved.lock.json';
/** `<door>:<the rest of the id>`, as the private record writes it */
const RECORD_ID = /^[a-z]+:[\w:-]+$/;
const TAG = '[approved-picture]';

export interface Approved {
  /** the first 16 hex of the SHA-256 of the picture's size and RGBA */
  pixels: string;
  /** the id of the record that approved it */
  record: string;
}
export type ApprovedList = Record<string, Approved>;

/** The hash of a picture's pixels. What a fully transparent pixel holds under its alpha is never seen, so it counts as nothing. */
export function pixelHash(png: PNG): string {
  return derivedOf(png, 'approved', () => {
    const seen = Buffer.from(png.data);
    for (let i = 3; i < seen.length; i += 4) if (seen[i] === 0) seen.fill(0, i - 3, i);
    return createHash('sha256').update(`${png.width}x${png.height}:`).update(seen).digest('hex').slice(0, 16);
  });
}

export const approvedPicture = (name: string): string => `content/kit/${name}.png`;

/** `head` and `base` are the list's text in the tree and at the base; null when the file is not there (or no base is read). */
export function approvedIssues(head: string | null, base: string | null, repo: string): Issue[] {
  const issues: Issue[] = [];
  const say = (where: string, message: string): void => { issues.push({ file: APPROVED_FILE, where, level: 'error', message: `${message} ${TAG}` }); };
  let list: ApprovedList;
  try {
    list = (head === null ? {} : JSON.parse(head)) as ApprovedList;
  } catch {
    say('', 'the list is not JSON (a merge left in it?), so no approved picture was checked');
    return issues;
  }
  const before = (base === null ? {} : JSON.parse(base)) as ApprovedList;
  for (const [name, row] of Object.entries(list)) {
    const file = approvedPicture(name);
    const was = before[name];
    if (!RECORD_ID.test(row.record ?? '')) say(name, 'the row names no record: write the id of the record that approved the picture (as in hub:<card>:<part>)');
    if (!existsSync(join(repo, file))) {
      say(name, `${file} was approved (${row.record}) and is gone: bring it back, or take its row off with the record that retires it named in the pull request`);
      continue;
    }
    const now = pixelHash(readPng(join(repo, file)));
    if (now !== row.pixels) say(name, `${file} is not the picture that was approved (${row.record}): its pixels are ${now}, the row says ${row.pixels}. Put the approved picture back; when the new one is approved, write its hash and its own record id in the row`);
    else if (was && was.pixels !== row.pixels && was.record === row.record) say(name, `the row took new pixels under the old record (${row.record}): name the record that approved the new picture`);
  }
  for (const [name, row] of Object.entries(before)) {
    if (!(name in list) && existsSync(join(repo, approvedPicture(name)))) say(name, `the row is gone and its picture (${row.record}) is still in the kit: put the row back`);
  }
  return issues;
}
