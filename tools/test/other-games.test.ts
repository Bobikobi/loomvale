import { hash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { formatOtherGameIssue, inspectOtherGames } from '../src/other-games';

const title = 'Example Quest Online';
const file = 'docs/example.md';
const names = {
  ci: [hash('sha256', title.toLowerCase())],
  cs: [],
  firstWord: [hash('sha256', 'example')],
};
const scan = (source: string, baseline = {}, allow: { file: string; lineHash: string; reason: string }[] = []) =>
  inspectOtherGames([[file, source]], names, allow, baseline);

describe('the public repository name check', () => {
  test('reports a name with its file and line', () => {
    const { issues } = scan(`Opening\n${title.toUpperCase().replaceAll(' ', '   ')}\n`);
    expect(issues.map(formatOtherGameIssue)).toEqual([`! other-game name: ${file}:2`]);
    expect(issues[0]?.level).toBe('error');
  });

  test('finds a title at word boundaries within punctuation', () => {
    expect(scan(`/${title.replaceAll(' ', '-')}/`).issues).toHaveLength(1);
    expect(scan(`${title}wide`).issues).toEqual([]);
  });

  test('reads a new decision in decisions/ as it reads the log', () => {
    for (const path of ['DECISIONS.md', 'decisions/2026-12-22-a.md']) {
      expect(inspectOtherGames([[path, 'We tried Example Quest Online.']], names, [], {}).issues, path).toHaveLength(1);
    }
  });

  test('preserves case for short names', () => {
    const shortName = 'EQO';
    const shortNames = { ci: [], cs: [hash('sha256', shortName)], firstWord: [hash('sha256', 'eqo')] };
    expect(inspectOtherGames([[file, shortName]], shortNames, [], {}).issues).toHaveLength(1);
    expect(inspectOtherGames([[file, shortName.toLowerCase()]], shortNames, [], {}).issues).toEqual([]);
  });

  test('allows a credited line by file and exact text', () => {
    const line = `Credit for ${title}`;
    const allow = [{ file, lineHash: hash('sha256', line), reason: 'Asset credit' }];
    expect(scan(line, {}, allow).issues).toEqual([]);
    expect(scan(`${line} revised`, {}, allow).issues).toHaveLength(2);
    expect(scan(line, {}, [{ ...allow[0]!, reason: '' }]).issues).toHaveLength(2);
  });

  test('passes a clean file', () => {
    expect(scan('The valley opens at dawn.').issues).toEqual([]);
  });

  test('accepts a baseline count that stays level and rejects an increase or a fall', () => {
    const baseline = { [file]: 2 };
    expect(scan(`${title}\n${title}`, baseline).issues).toEqual([]);
    expect(scan(`${title}\n${title} and ${title}`, baseline).issues).toHaveLength(2);
    expect(scan(title, baseline).issues.map(formatOtherGameIssue))
      .toEqual([`! other-game baseline: ${file} is 1, lower the baseline to 1`]);
    expect(scan('Clean', baseline).issues.map(formatOtherGameIssue))
      .toEqual([`! other-game baseline: ${file} is 0, lower the baseline to 0`]);
  });

  test('a one-word common name fails only when capitalised away from a sentence start', () => {
    const commonNames = { ci: [], cs: [], common: [hash('sha256', 'gadwall')], firstWord: [hash('sha256', 'gadwall')] };
    const hits = (source: string) => inspectOtherGames([[file, source]], commonNames, [], {}).issues.length;
    expect(hits('The pond holds a gadwall.')).toBe(0);
    expect(hits('We saw the Gadwall there.')).toBe(1);
    expect(hits('We saw the GADWALL there.')).toBe(1);
    expect(hits('Gadwall is the first word.')).toBe(0);
    expect(hits('It ended. Gadwall begins here.')).toBe(0);
    expect(hits('It ended, Gadwall follows.')).toBe(1);
    expect(hits('Gadwall\nwraps and then a Gadwall')).toBe(1);
  });

  test('finds a name split by a line break and reports the line where it starts', () => {
    expect(scan('Opening line\nthe Example\nQuest Online is here\n').issues.map(formatOtherGameIssue))
      .toEqual([`! other-game name: ${file}:2`]);
    expect(scan('> the Example\n> Quest Online\n').issues).toHaveLength(1);
    expect(scan('- the Example\n- Quest Online\n').issues).toEqual([]);
    expect(scan('Example\n\nQuest Online').issues).toEqual([]);
    expect(scan('<b>Example</b>&nbsp;Quest Online').issues).toHaveLength(1);
    expect(inspectOtherGames([['tools/a.ts', '// Example\n// Quest Online']], names, [], {}).issues).toHaveLength(1);
  });

  test('rejects an allow-list entry whose file or line no longer exists', () => {
    const line = `Credit for ${title}`;
    const entry = { file, lineHash: hash('sha256', line), reason: 'Asset credit' };
    expect(scan(line, {}, [entry]).issues).toEqual([]);
    expect(scan('Clean', {}, [entry]).issues.map(formatOtherGameIssue))
      .toEqual([`! stale allow-list entry: no line of ${file} matches ${entry.lineHash.slice(0, 12)}`]);
    expect(scan('Clean', {}, [{ ...entry, file: 'docs/gone.md' }]).issues.map(formatOtherGameIssue))
      .toEqual(['! stale allow-list entry: docs/gone.md is not scanned']);
  });

  test('rejects a forbidden path even when its text is clean', () => {
    const paths = ['docs/design/GAP_EXAMPLE.md', 'docs/research/example.txt'];
    const { issues } = inspectOtherGames(paths.map((path) => [path, 'Clean']), names, [], {});
    expect(issues.map(formatOtherGameIssue)).toEqual(paths.map((path) => `! private research path: ${path}`));
  });
});
