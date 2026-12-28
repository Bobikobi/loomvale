/** The record guard: a new public row with somebody's words or a prompt is refused; the rows the base holds, numbers and specs are not. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../src/load';
import { recordIssues } from '../src/record-guard';

const LEDGER = 'docs/calls.jsonl';
/** The form of a real ledger row (its fields and nesting), with other words in it. */
const row = (id: string, words = 'keep it, but darker'): string => `${JSON.stringify({ id, at: '2026-12-01T10:00:00', source: 'chat', subject: 'other', verdict: 'liked', what: 'the oak', words, shown: [], tool: null })}\n`;

describe('the record guard', () => {
  let dir = '';
  const git = (...a: string[]): string => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, encoding: 'utf8' });
  const put = (file: string, text: string): void => { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), text); };
  const found = (): string[] => recordIssues('HEAD', dir).map((i) => `${i.file} ${i.where}: ${i.message.split(':')[0]}`);
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'record-guard-'));
    git('init', '-q');
    put(LEDGER, row('chat:old-1') + row('chat:old-2'));
    git('add', LEDGER);
    git('commit', '-qm', 'base');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('refuses a new ledger row by its id, and leaves the old rows alone, moved or not', () => {
    expect(found()).toEqual([]);
    put(LEDGER, row('chat:old-2') + row('chat:old-1'));
    expect(found()).toEqual([]);
    put(LEDGER, row('chat:old-1').replace('}', ',"score":3}') + row('chat:old-2')); // an old row that gains a number is no new record
    expect(found()).toEqual([]);
    put(LEDGER, row('chat:old-1') + row('chat:old-2') + row('chat:new'));
    expect(found()).toEqual([`${LEDGER} chat:new: a new row with words`]);
  });

  it('refuses a verdict that came with no words', () => {
    put(LEDGER, row('chat:old-1') + row('chat:old-2') + row('hub:silent', ''));
    expect(found()).toEqual([`${LEDGER} hub:silent: a new row with a verdict`]);
  });

  it('refuses it in a new file, untracked, whatever its name, and in a table of a .json', () => {
    put('docs/art/calls.jsonl', row('chat:a'));
    put('docs/art/calls.json', JSON.stringify({ rows: [{ id: 'b', words_en: 'yes' }] }));
    expect(found()).toEqual(['docs/art/calls.json b: a new row with words_en', 'docs/art/calls.jsonl chat:a: a new row with words']);
  });

  it('refuses a new record with a prompt, but not a spec', () => {
    const made = `${JSON.stringify({ id: 'p1', prompt: 'an old oak' })}\n`;
    put('docs/art/draws.jsonl', made);
    put('tools/kit-gen/oak.json', JSON.stringify({ items: [{ id: 'oak', prompt: 'an old oak' }] }));
    expect(found()).toEqual(['docs/art/draws.jsonl p1: a new row with prompt']);
  });

  it('refuses a new picks line that says how it was drawn, names the command, and leaves the old lines and the public part alone', () => {
    const file = 'tools/kit-gen/oak-picks.manifest.jsonl';
    const line = (name: string, more: object = {}): string => `${JSON.stringify({ name, picked: 'the owner, by eye', ...more })}\n`;
    put(file, line('old', { prompt: 'an old oak', seed: 3 }));
    git('add', file);
    git('commit', '-qm', 'picks');
    put(file, line('new') + line('old', { prompt: 'an old oak', seed: 3 }) + line('scripted', { seed: null, note: '' }));
    expect(found()).toEqual([]);
    put(file, line('old', { prompt: 'an old oak', seed: 3 }) + line('old', { round: 2, seed: 3, prompt: 'an old oak' }) + line('a', { seed: 0 }) + line('b', { prompt: 'p', note: 'n' }));
    expect(recordIssues('HEAD', dir).map((i) => [i.where, i.message.slice(0, i.message.indexOf('): '))])).toEqual([['old', 'a new row with prompt, seed (run `pnpm art:picks move`'], ['a', 'a new row with seed (run `pnpm art:picks move`'], ['b', 'a new row with prompt, note (run `pnpm art:picks move`']]);
  });

  it('takes no new row in the public drafts index, and names the command that moves them', () => {
    put('tools/kit-gen/drafts.jsonl', `${JSON.stringify({ id: 'a', prompt: null })}\n`);
    const [issue, ...rest] = recordIssues('HEAD', dir);
    expect(rest).toEqual([]);
    expect(issue?.message).toContain('1 new row: this file takes none any more, run `pnpm art:drafts move`');
  });

  it('passes numbers alone, an empty field, and the public standards as they stand', () => {
    put('tools/standards/grade.json', readFileSync(join(REPO_ROOT, 'tools/standards/grade.json'), 'utf8'));
    put('tools/standards/clip-gates.json', readFileSync(join(REPO_ROOT, 'tools/standards/clip-gates.json'), 'utf8'));
    put('docs/n.jsonl', `${JSON.stringify({ id: 'x', words: '', score: 3 })}\n`);
    expect(found()).toEqual([]);
  });

  it('refuses a moved file by its path, whatever it holds', () => {
    put('tools/standards/verdicts.jsonl', '');
    put('docs/art/wrong-draws/new.png', 'x');
    put('tools/standards/clip-numbers.json', '{}');
    put('tools/src/standards/pick-verdicts.json', '{}');
    expect(found().map((l) => l.split(' ')[0])).toEqual(['docs/art/wrong-draws/new.png', 'tools/src/standards/pick-verdicts.json', 'tools/standards/clip-numbers.json', 'tools/standards/verdicts.jsonl']);
  });

  it('refuses the other form a verdict table has, keyed notes with the words in English', () => {
    put('docs/notes.json', JSON.stringify({ notes: { '2026-11-10T20:18:51.923Z': { verdict: 'liked', subject: 'land-draw', what: 'a place', en: 'Good.' } } }));
    expect(found()).toEqual(['docs/notes.json : a new row with a verdict']);
  });

  it('refuses what it cannot read: a broken row with a private field, and a git that does not answer', () => {
    put(LEDGER, `${row('chat:old-1') + row('chat:old-2')}{"id": "x", "words": "cut in the mid`);
    expect(found()).toEqual([`${LEDGER} line 3: a new row with a private field that is not JSON`]);
    expect(recordIssues('HEAD', dir, () => null)[0]?.message).toContain('git could not list');
  });

  it('names five rows and counts the rest', () => {
    put(LEDGER, Array.from({ length: 8 }, (_, i) => row(`chat:n${i}`)).join(''));
    const issues = recordIssues('HEAD', dir);
    expect(issues).toHaveLength(6);
    expect(issues[5]?.message).toContain('and 3 more');
  });
});
