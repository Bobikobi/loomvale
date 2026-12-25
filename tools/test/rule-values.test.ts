import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ruleValueIssues } from '../src/decisions/rule-values';

describe('rules.values', () => {
  let repo: string;

  function write(file: string, text: string): void {
    const path = join(repo, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'rule-values-'));
  });

  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it('warns with the file and line for each current claim', () => {
    write('docs/build/scale.md', 'Use the figure 51 px tall.\nThe camera is about 35 degrees (DECISIONS 2026-11-04).');
    expect(ruleValueIssues(repo, undefined, { sources: false })).toEqual([
      {
        file: 'docs/build/scale.md', where: 'rules.values:1', level: 'warning',
        message: 'says "the figure 51 px tall" - current: 50 art px, a person\'s body at 50/67 of its native sheet (DECISIONS 2026-12-16)',
      },
      {
        file: 'docs/build/scale.md', where: 'rules.values:2', level: 'warning',
        message: 'says "about 35 degrees" - current: 30 degrees (range 24-36 degrees) (DECISIONS 2026-12-07)',
      },
    ]);
  });

  it('flags an undated legacy import and a removed field', () => {
    write('CONTRIBUTING.md', [
      '```sh',
      'pnpm kit:import assets/gen/maru_walk_2.png content/kit/core/chars/maru_walk_2.png 16 24',
      '```',
      'Give the human `bag_places`.',
    ].join('\n'));
    expect(ruleValueIssues(repo, undefined, { sources: false }).map((issue) => issue.where)).toEqual([
      'rules.values:2', 'rules.values:4',
    ]);
  });

  it('skips records, clean prose and excluded pages', () => {
    write('AGENTS.md', [
      'The camera was about 35 degrees in the trial (DECISIONS 2026-11-04).',
      'The camera used about 35 degrees in the trial (DECISIONS 2026-11-04).',
      'The human\'s bag trait migrates from `bag_places` to `bag_columns`.',
      'The Blender preset is 35 degrees, within the 24-36 degree range.',
      'The figure stands at 50 art px. The classic 64 by 64 pixel valley is a frozen test fixture.',
      'The trial used 16 px sprites (DECISIONS 2026-10-23). The trial commands follow.',
      '', '```sh',
      'pnpm kit:import assets/gen/maru_walk_2.png content/kit/core/chars/maru_walk_2.png 16 24',
      '```',
    ].join('\n'));
    write('docs/design/frames/README.md', 'Draw the figure 51 px tall.');
    write('docs/build/CHANGELOG.md', 'Draw the figure 51 px tall.');
    write('DECISIONS.md', 'Draw the figure 51 px tall.');
    write('decisions/2026-12-22-a.md', 'Draw the figure 51 px tall.');
    expect(ruleValueIssues(repo, undefined, { sources: false })).toEqual([]);
  });

  it('checks the current value against the configured JSON fields', () => {
    const rules = [{
      id: 'camera', value: '24-36 degrees', decision: '2026-12-07 The game\'s camera is 30 degrees',
      source: { file: 'range.json', format: '{lo}-{hi} degrees' }, stale: [],
    }];
    write('range.json', '{"lo":24,"hi":36}');
    expect(ruleValueIssues(repo, rules)).toEqual([]);
    write('range.json', '{"lo":24,"hi":38}');
    expect(ruleValueIssues(repo, rules)).toEqual([{
      file: 'range.json', where: 'rules.values:camera', level: 'warning',
      message: 'reads "24-38 degrees" - current: 24-36 degrees (DECISIONS 2026-12-07)',
    }]);
  });
});
