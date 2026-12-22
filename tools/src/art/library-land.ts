/**
 * pnpm art:library:land [--out DIR] [--apply]
 *
 * Carries the owner's hand sort (the page's `reviews.jsonl`, see `library-reviews.ts`) into the drafts index as amendment
 * lines `{"id", "amend": true, "review", "review_by": "owner", "review_note"}`. Without a flag it counts what would be written.
 * The rows go to the private index (`drafts-home.ts`), so there is no branch and no pull request.
 *
 * Idempotent: a choice the index already holds is not written again, and the last choice for an id wins.
 */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { DraftIndex, INDEX_PATH, isRemoved } from './drafts.js';
import { type Choice, REVIEWS_FILE, readReviews } from './library-reviews.js';

export interface LandReport { written: string[]; same: number }

/** Append the choices that the index does not hold yet. Pure over a `DraftIndex`. */
export function landChoices(index: Pick<DraftIndex, 'drafts' | 'amend'>, choices: ReadonlyMap<string, Choice>): LandReport {
  const report: LandReport = { written: [], same: 0 };
  for (const choice of choices.values()) {
    const have = index.drafts.get(choice.id);
    if (have === undefined || isRemoved(have)) continue;
    const haveNote = have.review_note ?? '';
    // choosing "unreviewed" on a draft nobody sorted says nothing
    if (choice.review === 'unreviewed' && have.review === 'unreviewed' && choice.note === '' && haveNote === '') { report.same += 1; continue; }
    // his note replaces an agent's, so an empty note is written when there is something to clear
    const wrote = index.amend({
      id: choice.id, amend: true, review: choice.review, review_by: 'owner',
      ...(choice.note !== '' || haveNote !== '' ? { review_note: choice.note } : {}),
    });
    if (wrote) report.written.push(choice.id);
    else report.same += 1;
  }
  return report;
}

export interface LandOptions { reviewsFile: string; apply: boolean; indexPath?: string }
export interface LandResult extends LandReport { skipped: number }

/** The choices the index does not hold yet; with `apply` they are written, else they are counted on the folded view alone. */
export function landReviews(opts: LandOptions): LandResult {
  const index = DraftIndex.open(opts.indexPath ?? INDEX_PATH);
  const { choices, skipped } = readReviews(opts.reviewsFile, new Set(index.drafts.keys()));
  return { ...landChoices(opts.apply ? index : { drafts: index.drafts, amend: (patch) => index.wouldAmend(patch) }, choices), skipped };
}

function flag(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

export function main(args: readonly string[]): number {
  const odd = args.find((a, i) => a !== '--apply' && a !== '--out' && args[i - 1] !== '--out');
  if (odd !== undefined) throw new Error(`Usage: art:library:land [--apply] [--out DIR]; ${odd} is not one of them (the rows go to the private index, with no pull request)`);
  const out = resolve(flag(args, '--out') ?? process.env.ART_LIBRARY_OUT ?? join(homedir(), 'Projects/GAME/.scratch/art-library'));
  const apply = args.includes('--apply');
  const result = landReviews({ reviewsFile: join(out, REVIEWS_FILE), apply });
  process.stdout.write(`${result.written.length} choices ${apply ? 'written' : 'to write (--apply writes them)'}, ${result.same} already in the index, ${result.skipped} lines of ${REVIEWS_FILE} skipped\n`);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}
