/**
 * The clip numbers table is kept: a rebuild adds and updates from the `clip.json` files it finds and never drops an entry whose source folder is gone
 * (15.12: the verdict wire read a machine whose lane folders were retired and deleted 883 lines of tools/standards). Only `prune` drops.
 */
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';

import type { ClipEntry, ClipTable } from '../src/standards/adapters';
import { buildClipTable, laneClipFiles, mergeClipTable } from '../src/standards/clip-table';

const root = mkdtempSync(join(tmpdir(), 'cliptable-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const failing = { a_spread_after: 9, a_bob_px: 1, b_identity_max: 1, c_upright_dev_max: 1 };
const entry = (n: object): ClipEntry => ({ ...(failing as object), ...n, from: 'clip.json' }) as ClipEntry;

function lanes(): string {
  const dir = mkdtempSync(join(root, 'lanes-'));
  mkdirSync(join(dir, 'lane-b/.scratch/x'), { recursive: true });
  writeFileSync(join(dir, 'lane-b/.scratch/x/clip.json'), JSON.stringify({ ...failing, a_spread_after: 7 }));
  return dir;
}
function animSet(): string {
  const dir = mkdtempSync(join(root, 'anim-'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ rows: [] }));
  return dir;
}

const base: ClipTable = {
  clips: { 'elf-walk-front': entry({ from: 'animation set manifest' }) },
  gate_fails: { 'lane-a/old': entry({ a_spread_after: 8 }) },
  eye_fails: { 'elf/walk': { ...entry({ a_spread_after: 1 }), why: 'the eye refused it' } },
};

describe('the committed clip table is the base of a rebuild', () => {
  test('an entry with no source file survives (red before: the rebuild replaced the table)', () => {
    const t = buildClipTable({ animSet: animSet(), lanes: lanes(), base });
    expect(Object.keys(t.gate_fails).sort()).toEqual(['lane-a/old', 'lane-b/x']);
    expect(Object.keys(t.clips)).toEqual(['elf-walk-front']);
    expect(Object.keys(t.eye_fails)).toEqual(['elf/walk']);
    expect(t.stats.kept).toBe(3);
  });

  test('a found source updates its entry', () => {
    const t = mergeClipTable(base, { clips: {}, gate_fails: { 'lane-a/old': entry({ a_spread_after: 5 }) }, eye_fails: {} });
    expect(t.gate_fails['lane-a/old']!.a_spread_after).toBe(5);
  });

  test('numbers already held under another key are not added twice', () => {
    const t = mergeClipTable(base, { clips: {}, gate_fails: { 'lane-c/copy': entry({ a_spread_after: 8 }) }, eye_fails: {} });
    expect(Object.keys(t.gate_fails)).toEqual(['lane-a/old']);
  });

  test('numbers of an entry a found source replaced are free again: another key may then hold them', () => {
    const t = mergeClipTable(base, { clips: {}, gate_fails: { 'lane-a/old': entry({ a_spread_after: 5 }), 'lane-c/copy': entry({ a_spread_after: 8 }) }, eye_fails: {} });
    expect(Object.keys(t.gate_fails).sort()).toEqual(['lane-a/old', 'lane-c/copy']);
    expect(t.gate_fails['lane-a/old']!.a_spread_after).toBe(5);
  });

  test('only prune drops what no source supports', () => {
    const t = buildClipTable({ animSet: animSet(), lanes: lanes(), base, prune: true });
    expect(Object.keys(t.gate_fails)).toEqual(['lane-b/x']);
    expect(t.clips).toEqual({});
  });

  test('with no base the table is what was found', () => {
    expect(Object.keys(buildClipTable({ animSet: animSet(), lanes: lanes() }).gate_fails)).toEqual(['lane-b/x']);
  });
});

describe('a lane folder that is retired while its clips are listed', () => {
  /** A `find` that prints one file, says `complaint` and ends with 1, first on the PATH for the length of `run`. */
  const withFind = <T>(complaint: string, run: () => T): T => {
    const bin = mkdtempSync(join(root, 'bin-'));
    writeFileSync(join(bin, 'find'), `#!/bin/sh\necho "$1/lane-b/.scratch/x/clip.json"\necho "${complaint}" >&2\nexit 1\n`);
    chmodSync(join(bin, 'find'), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try { return run(); } finally { process.env.PATH = path; }
  };

  test('the clips that are there are read (red before: the verdict wire died on 22.12 and an answer got no row)', () => {
    const dir = lanes();
    const t = withFind("find: '/lanes/gone': No such file or directory", () => buildClipTable({ animSet: animSet(), lanes: dir, base }));
    expect(Object.keys(t.gate_fails)).toContain('lane-b/x');
  });

  test('any other complaint, and a missing lanes folder, still stop the run', () => {
    expect(() => withFind("find: '/lanes/shut': Permission denied", () => laneClipFiles(lanes()))).toThrow(/Permission denied/);
    expect(() => laneClipFiles(join(root, 'nowhere'))).toThrow(/No such file/);
  });
});
