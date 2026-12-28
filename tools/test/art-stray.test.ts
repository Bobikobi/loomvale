import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { PNG } from 'pngjs';
import { afterAll, describe, expect, test } from 'vitest';

import { DraftIndex, type Gh, collectPictures, pushCollected } from '../src/art/drafts.js';
import { findStrays, indexedHashes, ownStrays, strayArt, strayIssue, strayText } from '../src/art/stray.js';

const scratch = mkdtempSync(join(tmpdir(), 'art-stray-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function png(seed: number): Buffer {
  const p = new PNG({ width: 4, height: 4 });
  for (let i = 0; i < 16; i += 1) {
    p.data[i * 4] = (seed * 37 + i * 11) % 256;
    p.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(p);
}

/** A `gh` that keeps the names of what was uploaded, so the push finds its assets in the release. */
function fakeGh(): Gh {
  const store = new Map<string, Set<string>>();
  return (args) => {
    const [, verb, tag = ''] = args;
    const ok = (stdout = ''): { status: number; stdout: string; stderr: string } => ({ status: 0, stdout, stderr: '' });
    if (verb === 'view') {
      const release = store.get(tag);
      return release === undefined ? { status: 1, stdout: '', stderr: 'release not found' } : ok(JSON.stringify({ assets: [...release].map((name) => ({ name })) }));
    }
    if (verb === 'create') store.set(tag, store.get(tag) ?? new Set());
    if (verb === 'upload') for (const file of args.slice(5)) store.get(tag)?.add(basename(file));
    return ok();
  };
}

function worktree(name: string): string {
  const dir = join(scratch, name);
  mkdirSync(join(dir, 'tools/kit-gen'), { recursive: true });
  mkdirSync(join(dir, '.scratch/study'), { recursive: true });
  return dir;
}

describe('the stray art check', () => {
  test('an mp4 under .scratch is not stray: recordings and renders are not drafts', () => {
    const wt = worktree('mp4');
    writeFileSync(join(wt, '.scratch/study/recording.mp4'), Buffer.from('not really a video'));
    expect(findStrays([wt], indexedHashes([wt]))).toEqual([]);
  });

  test('one unpushed PNG is named and counted, and after art:drafts push the worktree is clean', () => {
    const wt = worktree('one');
    const file = join(wt, '.scratch/study/well.png');
    writeFileSync(file, png(1));
    const before = findStrays([wt], indexedHashes([wt]));
    expect(before).toEqual([{ worktree: wt, folder: '.scratch/study', file: '.scratch/study/well.png' }]);
    expect(strayText(before)).toContain(`${wt}  .scratch/study: 1`);
    expect(strayIssue(before)[0]).toMatchObject({ where: 'art.stray', level: 'warning' });
    const index = DraftIndex.open(join(wt, 'tools/kit-gen/drafts.jsonl'));
    pushCollected(collectPictures([file], { label: 'stray-test' }), index, { gh: fakeGh() });
    const after = findStrays([wt], indexedHashes([wt]));
    expect(after).toEqual([]);
    expect(strayIssue(after)).toEqual([]);
    expect(strayText(after)).toContain('no stray art');
  });

  test('an index line in any worktree counts, and files that are not art or sit in the fetched cache are not read', () => {
    const a = worktree('a');
    const b = worktree('b');
    const shared = join(a, '.scratch/study/shared.png');
    writeFileSync(shared, png(2));
    writeFileSync(join(b, '.scratch/study/same-bytes.png'), png(2));
    writeFileSync(join(b, '.scratch/study/notes.txt'), 'not art');
    mkdirSync(join(b, '.scratch/art-drafts'), { recursive: true });
    writeFileSync(join(b, '.scratch/art-drafts/cached.png'), png(3));
    pushCollected(collectPictures([shared], { label: 'stray-test' }), DraftIndex.open(join(a, 'tools/kit-gen/drafts.jsonl')), { gh: fakeGh() });
    expect(findStrays([a, b], indexedHashes([a, b]))).toEqual([]);
    expect(findStrays([a, b], indexedHashes([b]))).toHaveLength(2);
  });

  test('the check looks in its own worktree only, and the full look still finds the others', () => {
    const git = (...args: string[]) => expect(spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).status).toBe(0);
    const repo = worktree('main');
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    const other = join(scratch, 'other');
    git('worktree', 'add', '-q', other);
    mkdirSync(join(other, '.scratch/study'), { recursive: true });
    writeFileSync(join(other, '.scratch/study/theirs.png'), png(20));
    expect(ownStrays(repo)).toEqual([]);
    writeFileSync(join(repo, '.scratch/study/mine.png'), png(21));
    expect(ownStrays(repo).map((s) => s.file)).toEqual(['.scratch/study/mine.png']);
    // the narrow look leaves the full look's cache alone
    expect(existsSync(join(repo, '.scratch/stray-cache.json'))).toBe(false);
    expect(strayArt(repo).map((s) => s.file).sort()).toEqual(['.scratch/study/mine.png', '.scratch/study/theirs.png']);
  });

  test('build output and captures are skipped by directory name, a draft beside them is still counted', () => {
    const wt = worktree('skip');
    for (const dir of ['signin-dist', 'dist', 'dist-3d', 'dist-after', 'dist-before-grade', 'e2e3d', 'shots-before', 'refs', 'ref-natural-joins', 'stills2', 'owner-page-3010', 'tint-pick']) {
      mkdirSync(join(wt, '.scratch', dir), { recursive: true });
      writeFileSync(join(wt, '.scratch', dir, 'out.png'), png(7));
    }
    mkdirSync(join(wt, '.scratch/nested/signin-dist'), { recursive: true });
    writeFileSync(join(wt, '.scratch/nested/signin-dist/out.png'), png(7));
    mkdirSync(join(wt, '.scratch/gates-engine/dist-after/fx'), { recursive: true });
    writeFileSync(join(wt, '.scratch/gates-engine/dist-after/fx/spark.png'), png(7));
    writeFileSync(join(wt, '.scratch/study/draft.png'), png(8));
    expect(findStrays([wt], indexedHashes([wt])).map((s) => s.file)).toEqual(['.scratch/study/draft.png']);
  });
});
