/**
 * What `pnpm check` says about the drafts store's order, as `!` lines (warnings, never errors):
 *
 * - the generated pages (`docs/art/ANIM_INDEX.md`/`.json`, `DRAFTS_SUMMARY.md`) are what the repo makes now, else "stale";
 * - a draft added to the index after the cutover (`tools/art/tags-cutover.json`) has its subject, verb and view known, else it
 *   is named: `art:drafts push` takes `--subject`, `--verb` and `--view`, and a spec entry of `kit:gen` carries the same three keys.
 *
 * Both are warnings first, so a lane that pushes drafts is told and never blocked; once the tagger runs inside `art:drafts push`
 * for every route they can become errors (see the pull request).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type Draft, DraftIndex, INDEX_PATH } from './drafts.js';
import { ROOT } from './queue.js';
import { ANIM_JSON, ANIM_MD, GAPS_MD, INVENTORY_JSON, type InventoryRow, SUMMARY_MD, buildAnimIndex, renderAnimJson, renderAnimMd, renderSummary } from './tags-pages.js';
import { UNKNOWN } from './tags.js';

export const CUTOVER_FILE = 'tools/art/tags-cutover.json';

export interface CheckIssue { file: string; where: string; message: string; level: 'warning' }

export function readInventoryRows(root = ROOT): InventoryRow[] {
  const file = join(root, INVENTORY_JSON);
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, 'utf8')) as { rows: InventoryRow[] }).rows;
}

export function readGaps(root = ROOT): string {
  const file = join(root, GAPS_MD);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

/** The pages as text, from the folded live drafts and the inventory's rows. */
export function renderPages(drafts: readonly Draft[], root = ROOT): Record<string, string> {
  const anim = buildAnimIndex(drafts, readInventoryRows(root), readGaps(root));
  return { [ANIM_MD]: renderAnimMd(anim), [ANIM_JSON]: renderAnimJson(anim), [SUMMARY_MD]: renderSummary(drafts) };
}

/** The pages that are not what the repo makes now (a missing file counts). */
export function stalePagesOf(live: readonly Draft[], root = ROOT): string[] {
  return Object.entries(renderPages(live, root)).filter(([file, text]) => !existsSync(join(root, file)) || readFileSync(join(root, file), 'utf8') !== text).map(([file]) => file);
}

export function stalePages(indexPath = INDEX_PATH, root = ROOT): string[] {
  return stalePagesOf(DraftIndex.open(indexPath).live(), root);
}

/** The number of drafts the index held at the cutover (first lines, not amendments); drafts after that many are new. */
export function readCutover(root = ROOT): number | null {
  const file = join(root, CUTOVER_FILE);
  if (!existsSync(file)) return null;
  const n = (JSON.parse(readFileSync(file, 'utf8')) as { drafts?: unknown }).drafts;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}

/** Live drafts added after the cutover that lack a tag, and which tags they lack. */
export function untaggedNewDrafts(index: DraftIndex, cutover: number): { draft: Draft; missing: string[] }[] {
  return [...index.drafts.values()].slice(cutover).filter((d) => d.removed === undefined).flatMap((draft) => {
    const missing = (['subject', 'verb', 'view'] as const).filter((k) => draft[k] === undefined || draft[k] === UNKNOWN);
    return missing.length === 0 ? [] : [{ draft, missing }];
  });
}

export function tagIssues(repo = ROOT, indexPath = join(repo, 'tools/kit-gen/drafts.jsonl')): CheckIssue[] {
  if (!existsSync(indexPath)) return [];
  const issues: CheckIssue[] = [];
  const index = DraftIndex.open(indexPath);
  const stale = stalePagesOf(index.live(), repo);
  for (const file of stale) issues.push({ file, where: 'generated page', message: 'stale: the drafts index or the valley inventory changed; run `pnpm art:drafts pages`', level: 'warning' });
  const cutover = readCutover(repo);
  if (cutover !== null) {
    const bare = untaggedNewDrafts(index, cutover);
    for (const { draft, missing } of bare.slice(0, 5)) {
      issues.push({ file: 'tools/kit-gen/drafts.jsonl', where: draft.id, message: `"${draft.name}" (${draft.sources[0]?.label ?? '?'}) was added after the tag cutover and has no ${missing.join(', ')}: push it with --subject, --verb, --view (or the same keys on the kit:gen spec entry)`, level: 'warning' });
    }
    if (bare.length > 5) issues.push({ file: 'tools/kit-gen/drafts.jsonl', where: 'tags', message: `${bare.length - 5} more drafts added after the tag cutover have no subject, verb or view`, level: 'warning' });
  }
  return issues;
}
