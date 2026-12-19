/** The DECISIONS_BASE expression in ci.yml: HEAD^1 on a pull request, skip on a push and on the release pull request (develop into main). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const line = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')
  .split('\n')
  .find((l) => l.trim().startsWith('DECISIONS_BASE:'));

/** Runs the workflow expression with a fake context: its operators (== && || !) and single-quoted strings read the same in JS. */
function decide(ctx: { event: string; base?: string; head?: string; headRepo?: string }): string {
  const expr = /\$\{\{(.*)\}\}/.exec(line ?? '')?.[1] ?? '';
  const js = expr
    .replace(/github\.event\.pull_request\.head\.repo\.full_name/g, 'c.headRepo')
    .replace(/github\.event_name/g, 'c.event')
    .replace(/github\.base_ref/g, 'c.base')
    .replace(/github\.head_ref/g, 'c.head')
    .replace(/github\.repository/g, 'c.repo')
    .replace(/==/g, '===');
  expect(js).not.toMatch(/github\./);
  return new Function('c', `return (${js});`)({ repo: 'owner/game', headRepo: 'owner/game', ...ctx }) as string;
}

describe('ci.yml DECISIONS_BASE', () => {
  it('is set on the checks job', () => expect(line).toBeDefined());
  it('a push has no base', () => expect(decide({ event: 'push' })).toBe('skip'));
  it('a pull request into develop compares with the tip of its base', () => {
    expect(decide({ event: 'pull_request', base: 'develop', head: 'feat/x' })).toBe('HEAD^1');
  });
  it('the release pull request (develop into main) has no base: every entry was judged on its way into develop', () => {
    expect(decide({ event: 'pull_request', base: 'main', head: 'develop' })).toBe('skip');
  });
  it('a hotfix into main keeps its base', () => {
    expect(decide({ event: 'pull_request', base: 'main', head: 'hotfix/x' })).toBe('HEAD^1');
  });
  it('a fork named develop into main keeps its base', () => {
    expect(decide({ event: 'pull_request', base: 'main', head: 'develop', headRepo: 'someone/game' })).toBe('HEAD^1');
  });
});
