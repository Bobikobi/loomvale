/**
 * A generated page that nobody regenerated is a lie that looks like a fact: develop carried a stale VALLEY_INVENTORY and nothing caught it
 * (15.12). Each generated page is rebuilt here in memory from the content and compared with the committed file; a difference fails and names
 * the first rows that differ. Pages covered: VALLEY_INVENTORY (.md, .json), VALLEY_ANGLES (.md, .json), and ANIM_INDEX / DRAFTS_SUMMARY
 * through the drafts pages check (`pnpm art:drafts pages --check`, the same function). HUNT_LADDER has its own test.
 * Fix: run the command the page's first lines name (`pnpm valley:inventory`, `pnpm valley:angles`, `pnpm art:drafts pages`) and commit.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { buildAngles, JSON_PATH as ANGLES_JSON, MD_PATH as ANGLES_MD, renderJson as anglesJson, renderMarkdown as anglesMd } from '../src/angles/valley-angles';
import { INDEX_PATH } from '../src/art/drafts';
import { stalePages } from '../src/art/tags-check';
import { runCheck } from '../src/check';
import { REPO_ROOT } from '../src/load';
import { buildInventory, JSON_PATH as INV_JSON, MD_PATH as INV_MD, renderJson as invJson, renderMarkdown as invMd } from '../src/valley-inventory';

/** The first `max` lines where the committed text and the regenerated one differ, each as `line N: committed | regenerated`. */
function firstDiffs(committed: string, fresh: string, max = 5): string[] {
  const a = committed.split('\n');
  const b = fresh.split('\n');
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < max; i++) {
    if (a[i] !== b[i]) out.push(`line ${i + 1}: ${(a[i] ?? '(none)').slice(0, 140)} | ${(b[i] ?? '(none)').slice(0, 140)}`);
  }
  return out;
}

const stale = (file: string, fresh: string, command: string): string => {
  const diffs = firstDiffs(readFileSync(join(REPO_ROOT, file), 'utf8'), fresh);
  return diffs.length === 0 ? '' : `${file} is stale (run ${command} and commit it); first differences:\n${diffs.join('\n')}`;
};

describe('firstDiffs', () => {
  test('is empty for equal text and names the first differing rows otherwise', () => {
    expect(firstDiffs('a\nb\nc', 'a\nb\nc')).toEqual([]);
    expect(firstDiffs('a\nb\nc\nd', 'a\nX\nc\nY', 1)).toEqual(['line 2: b | X']);
    expect(firstDiffs('a\nb', 'a')).toEqual(['line 2: b | (none)']);
  });
});

describe('generated pages are fresh', () => {
  const result = runCheck();
  test('the content assembles', () => {
    expect(result.assembled.bundle).toBeTruthy();
  });

  test('VALLEY_INVENTORY', () => {
    const inv = buildInventory(result.assembled, { paintedBase: true });
    expect(stale(INV_MD, invMd(inv), 'pnpm valley:inventory')).toBe('');
    expect(stale(INV_JSON, invJson(inv), 'pnpm valley:inventory')).toBe('');
  });

  test('VALLEY_ANGLES', () => {
    const x = buildAngles(result.assembled);
    expect(stale(ANGLES_MD, anglesMd(x), 'pnpm valley:angles')).toBe('');
    expect(stale(ANGLES_JSON, anglesJson(x), 'pnpm valley:angles')).toBe('');
  });

  test('ANIM_INDEX and DRAFTS_SUMMARY', () => {
    if (!existsSync(INDEX_PATH)) return;
    expect(stalePages(INDEX_PATH)).toEqual([]);
  });
});
