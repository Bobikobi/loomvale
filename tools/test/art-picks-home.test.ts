/** The private half of a picks line: moved out, read back, and found again by the id the line keeps. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { hintsFrom } from '../src/art/drafts.js';
import { appendPick, movePicks, readHeld } from '../src/art/picks-home.js';
import { awayText, describePick, pickPlan, readPicks } from '../src/kit/picks.js';

const FILE = 'tools/kit-gen/oak.manifest.jsonl';
const line = (name: string, more: object = {}): string => JSON.stringify({ name, drawer: 'kaggle', picked: 'the owner, by eye, 2026-12-01', ...more });

describe('the picks manifests', () => {
  let root = '';
  const path = (): string => join(root, FILE);
  const put = (...lines: string[]): void => writeFileSync(path(), `${lines.join('\n')}\n`);
  const lines = (): Record<string, unknown>[] => readFileSync(path(), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
  const ID = expect.stringMatching(/^[0-9a-f]{12}$/) as unknown;
  const git = (...a: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: root });
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'picks-home-')); mkdirSync(join(root, 'tools/kit-gen'), { recursive: true }); git('init', '-q'); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test('a move takes the three fields out, leaves the row\'s id, and every line reads as before', () => {
    put(line('a', { prompt: 'an oak', seed: 0, note: 'n', detail: 'tall' }), line('b', { seed: null }), line('c', { seed: 5 }), line('c', { seed: 6 }));
    const before = readPicks(path(), root);
    expect([...movePicks(root, null)]).toEqual([[FILE, 3]]);
    expect(lines()).toEqual([line('a', { detail: 'tall' }), line('b', { seed: null }), line('c'), line('c')].map((l, i) => ({ ...(JSON.parse(l) as object), ...(i === 1 ? {} : { record: ID }) })));
    expect(readPicks(path(), root).map((p) => ({ ...p, record: undefined }))).toEqual(before.map((p) => ({ ...p, record: undefined })));
    expect(movePicks(root, null).size).toBe(0);
    expect(readHeld(root)).toHaveLength(3);
  });

  test('without --all only the branch\'s own lines are taken', () => {
    put(line('old', { seed: 1 }));
    git('add', FILE); git('commit', '-qm', 'base');
    put(line('old', { seed: 1 }), line('new', { seed: 2 }));
    expect([...movePicks(root, 'HEAD')]).toEqual([[FILE, 1]]);
    expect(readFileSync(path(), 'utf8')).toContain(`${line('old', { seed: 1 })}\n`);
    expect(lines()[1]).toEqual({ ...(JSON.parse(line('new')) as object), record: ID });
  });

  test('two lines of one public text keep their own seeds through a merge, a blank line and an edit of the public text', () => {
    put(line('c', { seed: 5 }), line('c', { seed: 6 }));
    movePicks(root, null);
    const [five, six] = lines();
    put(line('first'), '', JSON.stringify({ ...five, picked: 'the measure' }), JSON.stringify(six));
    expect(readPicks(path(), root).map((p) => p.seed)).toEqual([undefined, 5, 6]);
  });

  test('a moved line that gets a new note keeps its row and its seed; back to the first note is fine too', () => {
    put(line('a', { seed: 1, note: 'A' }));
    movePicks(root, null);
    for (const note of ['B', 'A']) {
      put(JSON.stringify({ ...lines()[0], note }));
      movePicks(root, null);
      expect(readPicks(path(), root)[0]).toMatchObject({ seed: 1, note });
    }
    rmSync(join(root, '.scratch'), { recursive: true });
    put(JSON.stringify({ ...lines()[0], note: 'C' }));
    expect(() => movePicks(root, null)).toThrow(/names the row/);
  });

  test('a run on a copy writes nothing to a real record', () => {
    const record = join(root, 'record');
    mkdirSync(join(record, 'tools'), { recursive: true });
    writeFileSync(join(record, 'tools/save.sh'), '');
    put(line('a', { seed: 1 }));
    vi.stubEnv('LOOMVALE_RECORD_DIR', record);
    try { expect(() => movePicks(root, null)).toThrow(/is a copy/); } finally { vi.unstubAllEnvs(); }
    expect(existsSync(join(record, 'jobs'))).toBe(false);
    expect(lines()[0]).toHaveProperty('seed', 1);
  });

  test('art:drafts push --picks reads the seed back', () => {
    put(line('a', { seed: 7, at: '2026-12-01' }));
    movePicks(root, null);
    expect(hintsFrom(readFileSync(path(), 'utf8'), readHeld(root))[0]?.seed).toBe(7);
  });

  test('a pick is appended with its number, also after a file with no last newline', () => {
    writeFileSync(path(), line('a'));
    expect(appendPick(root, FILE, { name: 'b', seed: 9, model: undefined })).toBe(2);
    expect(readFileSync(path(), 'utf8')).toContain(`${line('a')}\n{"name":"b","record":`);
    expect(readPicks(path(), root)[1]?.seed).toBe(9);
  });

  test('without the private half kit:gen says the picture does not come back, and draws from a new seed', () => {
    put(line('oak', { model_key: 'qwen' }));
    expect(pickPlan('oak', readPicks(path(), root), { spec: 's', drawer: 'kaggle', env: {} })?.seedAway).toBeUndefined(); // never had one
    put(line('oak', { model_key: 'qwen', record: '0123456789ab' }));
    const plan = pickPlan('oak', readPicks(path(), root), { spec: 's', drawer: 'kaggle', env: {} });
    expect(plan).toEqual({ from: 'the owner, by eye, 2026-12-01', recipe: 'qwen', seedAway: true });
    expect(describePick('oak', plan!)).toContain('a new seed, recipe qwen');
    expect(awayText(['oak'])).toMatch(/^NEW SEED, not the picked picture again, for oak:/);
    expect(awayText([])).toBeNull();
  });
});
