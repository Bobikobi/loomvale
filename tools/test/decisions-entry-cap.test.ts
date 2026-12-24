import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_BODY_LINES, MAX_BODY_WORDS, REFUSED_OVER, checkDecisionsCap, overCap, readEntries } from '../src/decisions/entry-cap';

const head = (title: string) => `## 2026-12-17 ✅ ${title}`;
const entry = (title: string, body: string[]) => `${head(title)}\n\n${body.join('\n')}\n`;
const FILE = '# Decisions\n\nIntro line.\n\n';
const OLD = entry('An old entry', Array.from({ length: 20 }, (_, i) => `line ${i} ${'word '.repeat(30)}`));

describe('decisions-entry-cap', () => {
  it('reads entries by their headings and counts non-blank body lines', () => {
    const entries = readEntries(`${FILE}${entry('One', ['a b', 'c'])}\n${entry('Two', ['d'])}`);
    expect(entries.map((e) => [e.heading, e.lines.length])).toEqual([['2026-12-17 ✅ One', 2], ['2026-12-17 ✅ Two', 1]]);
  });

  it('does not take a "## " line inside a fenced block for a heading', () => {
    const entries = readEntries(`${FILE}${entry('One', ['```', '## not a heading', '```', 'x'])}`);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.lines).toHaveLength(4);
  });

  it('passes a new entry of 6 lines and 150 words', () => {
    const body = ['one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five'];
    const lines = [...body, ...body, ...body, ...body, ...body, ...body]; // 6 lines, 150 words
    expect(lines).toHaveLength(MAX_BODY_LINES);
    const text = `${FILE}${entry('New', lines)}`;
    expect(readEntries(text)[0]!.lines.join(' ').split(/\s+/)).toHaveLength(MAX_BODY_WORDS);
    expect(checkDecisionsCap(text, FILE)).toEqual([]);
  });

  it('gives a notice, not a failure, for a new entry of 7 body lines', () => {
    const issues = checkDecisionsCap(`${FILE}${entry('Seven', Array.from({ length: 7 }, (_, i) => `short ${i}`))}`, FILE);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: 'DECISIONS.md', level: 'warning' });
    expect(issues[0]!.message).toContain('7 body lines');
    expect(issues[0]!.message).toContain('a notice up to twice that');
  });

  it('gives a notice for a new entry of 151 words on one line', () => {
    const issues = checkDecisionsCap(`${FILE}${entry('Words', ['word '.repeat(MAX_BODY_WORDS + 1).trim()])}`, FILE);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ level: 'warning' });
    expect(issues[0]!.message).toContain('151 words');
  });

  it('holds twice the cap as the edge: 12 lines or 300 words is a notice, one more is refused', () => {
    const lines = (n: number) => checkDecisionsCap(`${FILE}${entry('Lines', Array.from({ length: n }, (_, i) => `short ${i}`))}`, FILE);
    const words = (n: number) => checkDecisionsCap(`${FILE}${entry('Words', ['word '.repeat(n).trim()])}`, FILE);
    expect(lines(MAX_BODY_LINES * REFUSED_OVER).map((i) => i.level)).toEqual(['warning']);
    expect(lines(MAX_BODY_LINES * REFUSED_OVER + 1).map((i) => i.level)).toEqual(['error']);
    expect(words(MAX_BODY_WORDS * REFUSED_OVER).map((i) => i.level)).toEqual(['warning']);
    expect(words(MAX_BODY_WORDS * REFUSED_OVER + 1).map((i) => i.level)).toEqual(['error']);
  });

  it('refuses a new entry of 320 words, and says where the line is', () => {
    const issues = checkDecisionsCap(`${FILE}${entry('Essay', ['word '.repeat(320).trim()])}`, FILE);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ file: 'DECISIONS.md', level: 'error' });
    expect(issues[0]!.message).toContain('320 words');
    expect(issues[0]!.message).toContain('over twice that (12 lines, 300 words) it is refused');
  });

  it('the kept case: a real entry of 4 lines and 174 words, which once failed a finished change, is a notice', () => {
    const text = readFileSync(join(import.meta.dirname, 'fixtures/decisions/2026-12-22-over-the-cap-174-words.md'), 'utf8');
    const over = overCap(readEntries(text)[0]!);
    expect(over?.level).toBe('warning');
    expect(over?.message).toContain('4 body lines and 174 words');
  });

  it('counts a blank line between paragraphs as nothing', () => {
    expect(checkDecisionsCap(`${FILE}${head('Gap')}\n\na\n\nb\n\nc\n`, FILE)).toEqual([]);
  });

  it('leaves an entry the base already holds alone, edited or not', () => {
    expect(checkDecisionsCap(`${FILE}${OLD}`, `${FILE}${OLD}`)).toEqual([]);
    expect(checkDecisionsCap(`${FILE}${OLD}extra line\n`, `${FILE}${OLD}`)).toEqual([]);
  });

  it('measures only the new entry when an old long one sits beside it', () => {
    const issues = checkDecisionsCap(`${FILE}${entry('New long', Array.from({ length: 8 }, () => 'x'))}${OLD}`, `${FILE}${OLD}`);
    expect(issues.map((i) => i.where)).toEqual(['2026-12-17 ✅ New long']);
  });

  it('runs nothing without a base or without the file', () => {
    expect(checkDecisionsCap(`${FILE}${OLD}`, null)).toEqual([]);
    expect(checkDecisionsCap(null, FILE)).toEqual([]);
  });

  it('keeps an old entry old when its status mark flips or its title is retitled', () => {
    const flipped = OLD.replace('✅', '⏸ superseded');
    expect(checkDecisionsCap(`${FILE}${flipped}`, `${FILE}${OLD}`)).toEqual([]);
    expect(checkDecisionsCap(`${FILE}${OLD.replace('An old entry', 'A fixed title')}`, `${FILE}${OLD}`)).toEqual([]);
  });

  it('measures a new entry under a heading the base already holds', () => {
    const issues = checkDecisionsCap(`${FILE}${OLD}${entry('An old entry', Array.from({ length: 9 }, () => 'new'))}`, `${FILE}${OLD}`);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('9 body lines');
  });

  it('closes a fence with a longer one, and does not count a table or a bullet mark as a word', () => {
    const text = `${FILE}${entry('One', ['````', '## inside', '```', '````', 'tail'])}${entry('Two', ['a'])}`;
    expect(readEntries(text).map((e) => e.heading)).toEqual(['2026-12-17 ✅ One', '2026-12-17 ✅ Two']);
    const bars = Array.from({ length: 6 }, () => `| ${'w | '.repeat(24)}-`);
    expect(checkDecisionsCap(`${FILE}${entry('Table', bars)}`, FILE)).toEqual([]);
  });
});
