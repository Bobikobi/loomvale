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
    expect(scan(`${line} revised`, {}, allow).issues).toHaveLength(1);
    expect(scan(line, {}, [{ ...allow[0]!, reason: '' }]).issues).toHaveLength(2);
  });

  test('passes a clean file', () => {
    expect(scan('The valley opens at dawn.').issues).toEqual([]);
  });

  test('accepts a baseline count that stays level or falls and rejects an increase', () => {
    const baseline = { [file]: 2 };
    expect(scan(title, baseline).issues).toEqual([]);
    expect(scan(`${title}\n${title}`, baseline).issues).toEqual([]);
    expect(scan(`${title}\n${title} and ${title}`, baseline).issues).toHaveLength(2);
  });

  test('rejects a forbidden path even when its text is clean', () => {
    const paths = ['docs/design/GAP_EXAMPLE.md', 'docs/research/example.txt'];
    const { issues } = inspectOtherGames(paths.map((path) => [path, 'Clean']), names, [], { [paths[0]!]: 1 });
    expect(issues.map(formatOtherGameIssue)).toEqual(paths.map((path) => `! private research path: ${path}`));
  });
});
