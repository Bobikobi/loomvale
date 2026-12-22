/** The private half of a picks line: moved out, read back, and found again after a merge gave the line another number. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { appendPick, movePicks, readHeld } from '../src/art/picks-home.js';
import { awayText, describePick, pickPlan, readPicks } from '../src/kit/picks.js';

const FILE = 'tools/kit-gen/oak.manifest.jsonl';
const line = (name: string, more: object = {}): string => JSON.stringify({ name, drawer: 'kaggle', picked: 'the owner, by eye, 2026-12-01', ...more });

describe('the picks manifests', () => {
  let root = '';
  const path = (): string => join(root, FILE);
  const put = (...lines: string[]): void => writeFileSync(path(), `${lines.join('\n')}\n`);
  const git = (...a: string[]): void => void execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: root });
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'picks-home-')); mkdirSync(join(root, 'tools/kit-gen'), { recursive: true }); git('init', '-q'); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  test('a move takes the three fields out, changes nothing else, and every line reads as before', () => {
    put(line('a', { prompt: 'an oak', seed: 0, note: 'n', detail: 'tall' }), line('b', { seed: null }), line('c', { seed: 5, candidate: 1 }), line('c', { seed: 6, candidate: 1 }));
    const before = readPicks(path(), root);
    expect([...movePicks(root, null)]).toEqual([[FILE, 3]]);
    const text = readFileSync(path(), 'utf8');
    expect(text.split('\n')).toEqual([line('a', { detail: 'tall' }), line('b', { seed: null }), line('c', { candidate: 1 }), line('c', { candidate: 1 }), '']);
    expect(readPicks(path(), root)).toEqual(before);
    expect(movePicks(root, null).size).toBe(0);
    expect(readHeld(root)).toHaveLength(3);
  });

  test('without --all only the branch\'s own lines are taken', () => {
    put(line('old', { seed: 1 }));
    git('add', FILE); git('commit', '-qm', 'base');
    put(line('old', { seed: 1 }), line('new', { seed: 2 }));
    expect([...movePicks(root, 'HEAD')]).toEqual([[FILE, 1]]);
    expect(readFileSync(path(), 'utf8')).toBe(`${line('old', { seed: 1 })}\n${line('new')}\n`);
  });

  test('a line that got another number in a merge keeps its seed; two of the same public text on new numbers are not guessed', () => {
    put(line('a', { seed: 1 }), line('c', { seed: 5 }), line('c', { seed: 6 }));
    movePicks(root, null);
    put(line('first'), line('second'), line('third'), line('a'), line('c'), line('c'));
    expect(readPicks(path(), root).map((p) => p.seed)).toEqual([undefined, undefined, undefined, 1, undefined, undefined]);
  });

  test('a pick is appended with its number, also after a file with no last newline', () => {
    writeFileSync(path(), line('a'));
    expect(appendPick(root, FILE, { name: 'b', seed: 9, model: undefined })).toBe(2);
    expect(readFileSync(path(), 'utf8')).toBe(`${line('a')}\n{"name":"b"}\n`);
    expect(readPicks(path(), root)[1]?.seed).toBe(9);
  });

  test('without the private half kit:gen says the picture does not come back, and draws from a new seed', () => {
    put(line('oak', { model_key: 'qwen' }));
    const plan = pickPlan('oak', readPicks(path(), root), { spec: 's', drawer: 'kaggle', env: {} });
    expect(plan).toEqual({ from: 'the owner, by eye, 2026-12-01', recipe: 'qwen', seedAway: true });
    expect(describePick('oak', plan!)).toContain('a new seed, recipe qwen');
    expect(awayText(['oak'])).toMatch(/^NEW SEED, not the picked picture again, for oak:/);
    expect(awayText([])).toBeNull();
  });
});
