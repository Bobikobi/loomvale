/** decisions-file, decisions-place and the fold: a new decision is a file of its own (tools/src/decisions/files.ts, fold.ts). */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitFolderTexts } from '../src/decisions/base';
import { LOG_APPEND_REFUSED_FROM, checkDecisionsPlace } from '../src/decisions/entry-cap';
import { checkDecisionFiles, decisionFileProblem, decisionFiles } from '../src/decisions/files';
import { fold, foldText } from '../src/decisions/fold';

const LOG = '# Decisions\n\n## 2026-12-01 ✅ Old\n\nold body\n';
const entry = (date: string, title: string, body = `about ${title}`): string => `## ${date} ✅ ${title}\n\n${body}\n`;

let dir = '';
const git = (...args: string[]): string => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const put = (file: string, text: string): void => writeFileSync(join(dir, file), text);
const read = (file: string): string => readFileSync(join(dir, file), 'utf8');
const commit = (...names: string[]): void => {
  git('add', '-A');
  git('commit', '-q', '-m', names.join(' ') || 'x');
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'decisions-files-'));
  git('init', '-q', '-b', 'develop');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.hooksPath', '/dev/null');
  mkdirSync(join(dir, 'decisions'));
  put('DECISIONS.md', LOG);
  commit('log');
}, 60_000);
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Merges a then b into develop, with no merge driver (the repository has no .gitattributes), as GitHub does. */
function mergeBoth(a: string, b: string): boolean {
  git('checkout', '-q', '-B', 'landing', 'develop');
  try {
    for (const branch of [a, b]) git('merge', '-q', '--no-ff', '-m', branch, branch);
    return true;
  } catch {
    git('merge', '--abort');
    return false;
  }
}

describe('two branches that each add an entry', () => {
  const branch = (name: string, write: () => void): void => {
    git('checkout', '-q', '-b', name, 'develop');
    mkdirSync(join(dir, 'decisions'), { recursive: true });
    write();
    commit(name);
  };

  it('merge in both orders when each entry is a file', () => {
    branch('a', () => put('decisions/2026-12-22-a.md', entry('2026-12-22', 'A')));
    branch('b', () => put('decisions/2026-12-22-b.md', entry('2026-12-22', 'B')));
    for (const [x, y] of [['a', 'b'], ['b', 'a']] as const) {
      expect(mergeBoth(x, y)).toBe(true);
      expect(decisionFiles(dir).map((f) => f.name)).toEqual(['2026-12-22-a.md', '2026-12-22-b.md']);
    }
  });

  it('conflict when both append to the log, which is why the folder exists', () => {
    branch('a', () => put('DECISIONS.md', `${LOG}\n${entry('2026-12-22', 'A')}`));
    branch('b', () => put('DECISIONS.md', `${LOG}\n${entry('2026-12-22', 'B')}`));
    expect(mergeBoth('a', 'b')).toBe(false);
    expect(mergeBoth('b', 'a')).toBe(false);
  });
});

describe('the fold', () => {
  it('goes by date, then first commit, byte for byte, and a second run changes nothing', () => {
    const z = entry('2026-12-22', 'Zed', 'two  spaces, a tab\there\n\n```\n## not a heading\n```');
    const a = entry('2026-12-22', 'A');
    const early = entry('2026-12-21', 'Early').trimEnd(); // no newline at its end
    put('decisions/2026-12-22-zed.md', z);
    commit('zed');
    put('decisions/2026-12-22-a.md', a);
    commit('a');
    put('decisions/2026-12-22-zed.md', z.replace('tab', 'Tab')); // an edit is not a first commit
    put('decisions/2026-12-21-early.md', early);
    commit('early');
    expect(fold(dir, 'HEAD')).toEqual(['2026-12-21-early.md', '2026-12-22-zed.md', '2026-12-22-a.md']);
    const folded = `${LOG}\n${early}\n\n${z.replace('tab', 'Tab')}\n${a}`;
    expect(read('DECISIONS.md')).toBe(folded);
    expect(existsSync(join(dir, 'decisions'))).toBe(false);
    expect(fold(dir, 'HEAD')).toEqual([]);
    expect(read('DECISIONS.md')).toBe(folded);
  });

  it('refuses an entry develop does not hold word for word, and writes nothing', () => {
    put('decisions/2026-12-22-a.md', entry('2026-12-22', 'A'));
    commit('a');
    put('decisions/2026-12-22-a.md', entry('2026-12-22', 'A', 'edited'));
    put('decisions/2026-12-22-own.md', entry('2026-12-22', 'Own'));
    commit('the prep branch');
    expect(() => fold(dir, 'HEAD^')).toThrow(/^decisions\/2026-12-22-a\.md: develop does not hold.*\ndecisions\/2026-12-22-own\.md: develop/);
    expect(read('DECISIONS.md')).toBe(LOG);
    expect(decisionFiles(dir)).toHaveLength(2);
  });

  it('does not add an entry twice after a fold that stopped before the files were removed', () => {
    const files = [{ name: '2026-12-22-a.md', text: entry('2026-12-22', 'A') }];
    const once = foldText(LOG, files);
    expect(foldText(once, files)).toBe(once);
  });

  it('refuses an entry over twice the cap and writes nothing', () => {
    put('decisions/2026-12-22-a.md', entry('2026-12-22', 'A'));
    put('decisions/2026-12-22-long.md', entry('2026-12-22', 'Long', 'x\n'.repeat(13)));
    commit('both');
    expect(() => fold(dir, 'HEAD')).toThrow(/^decisions\/2026-12-22-long\.md: a new entry has 13 body lines/);
    expect(read('DECISIONS.md')).toBe(LOG);
    expect(decisionFiles(dir)).toHaveLength(2);
  });

  it('folds an entry that is over the cap by less than twice: its size was a notice when it landed', () => {
    const long = entry('2026-12-22', 'Long', 'x\n'.repeat(7));
    put('decisions/2026-12-22-long.md', long);
    commit('long');
    expect(fold(dir, 'HEAD')).toEqual(['2026-12-22-long.md']);
    expect(read('DECISIONS.md')).toBe(`${LOG}\n${long}`);
  });
});

describe('decisions-file', () => {
  const ok = entry('2026-12-22', 'A');
  it('takes an entry of today', () => {
    expect(decisionFileProblem({ name: '2026-12-22-a-b2.md', text: ok })).toBeNull();
  });

  it.each([
    ['a heading without a date', '2026-12-22-a.md', '## ✅ A\n\nx\n', 'the first line is not'],
    ['a heading without a sign', '2026-12-22-a.md', '## 2026-12-22 A choice\n\nx\n', 'the first line is not'],
    ['a line before the heading', '2026-12-22-a.md', `\n${ok}`, 'the first line is not'],
    ['another date than the name', '2026-12-21-a.md', ok, 'the heading says 2026-12-22 and the name says 2026-12-21'],
    ['a name without a date', 'a.md', ok, 'the name is not'],
    ['a name with a day that does not exist', '2026-02-30-a.md', ok, 'the name is not'],
    ['a name with capitals', '2026-12-22-A.md', ok, 'the name is not'],
    ['a folder', '2026-12-22-a/', '', 'the name is not'],
    ['two entries', '2026-12-22-a.md', ok + ok, 'the file holds 2'],
    ['an open fence', '2026-12-22-a.md', `${ok}\`\`\`\n`, 'a code fence is not closed'],
  ])('refuses %s with one plain line', (_, name, text, message) => {
    const issues = checkDecisionFiles([{ name, text }]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: `decisions/${name}`, level: 'error' });
    expect(issues[0]!.message).toContain(message);
    expect(issues[0]!.message).not.toContain('\n');
  });

  it('gives a notice for a file whose only fault is its size, up to twice the cap, and refuses it beyond', () => {
    const kept = readFileSync(join(import.meta.dirname, 'fixtures/decisions/2026-12-22-over-the-cap-174-words.md'), 'utf8');
    const notice = checkDecisionFiles([{ name: '2026-12-22-over-the-cap-174-words.md', text: kept }]);
    expect(notice).toHaveLength(1);
    expect(notice[0]).toMatchObject({ file: 'decisions/2026-12-22-over-the-cap-174-words.md', level: 'warning' });
    expect(notice[0]!.message).toContain('4 body lines and 174 words');
    const essay = checkDecisionFiles([{ name: '2026-12-22-essay.md', text: entry('2026-12-22', 'Essay', 'word '.repeat(320).trim()) }]);
    expect(essay.map((i) => i.level)).toEqual(['error']);
    expect(essay[0]!.message).toContain('320 words');
  });

  it('keeps a broken name red even when the entry is also over the cap', () => {
    const issues = checkDecisionFiles([{ name: 'long.md', text: entry('2026-12-22', 'Long', 'x\n'.repeat(7)) }]);
    expect(issues.map((i) => i.level)).toEqual(['error']);
  });
});

describe('decisions-place', () => {
  const day = Date.parse(`${LOG_APPEND_REFUSED_FROM}T00:00:00Z`);
  const head = `${LOG}\n${entry('2026-12-22', 'A')}`;

  it('warns about a new entry in the log and names the folder, then refuses it from the date on', () => {
    const before = checkDecisionsPlace(head, LOG, [], new Date(day - 1));
    expect(before).toMatchObject([{ file: 'DECISIONS.md', where: '2026-12-22 ✅ A', level: 'warning' }]);
    expect(before[0]!.message).toContain('decisions/YYYY-MM-DD-<slug>.md');
    expect(checkDecisionsPlace(head, LOG, [], new Date(day))).toMatchObject([{ level: 'error' }]);
  });

  it('says nothing about an old entry whose status flips, or without a base', () => {
    expect(checkDecisionsPlace(LOG.replace('✅', '⏸'), LOG, [], new Date(day))).toEqual([]);
    expect(checkDecisionsPlace(head, null, [], new Date(day))).toEqual([]);
  });

  it('lets the release fold in what the base holds in decisions/, and nothing beside it', () => {
    put('decisions/2026-12-22-a.md', entry('2026-12-22', 'A'));
    commit('a');
    const base = gitFolderTexts('HEAD', 'decisions', dir);
    fold(dir, 'HEAD');
    expect(checkDecisionsPlace(read('DECISIONS.md'), LOG, base, new Date(day))).toEqual([]);
    const more = `${read('DECISIONS.md')}\n${entry('2026-12-22', 'B')}`;
    expect(checkDecisionsPlace(more, LOG, base, new Date(day)).map((i) => i.where)).toEqual(['2026-12-22 ✅ B']);
  });
});
