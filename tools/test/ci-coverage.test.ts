import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listGroups } from '../../game/e2e/run';

const ROOT = join(__dirname, '..', '..');
const workflow = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts as Record<string, string>;

// Read the job blocks and pnpm run steps in this workflow's indentation and scalar style.
const jobs = Object.fromEntries(workflow.split(/^jobs:\s*$/m)[1]!
  .split(/^ {2}([\w-]+):\s*$/m).slice(1)
  .flatMap((part, i, parts) => i % 2 === 0 ? [[part, parts[i + 1]!]] : []));

function commands(job: string): string[] {
  return [...job.matchAll(/^ {6,8}(?:- )?run: (pnpm [^\n]+)$/gm)]
    .flatMap(([, run]) => run!.split(' && '));
}

describe('CI coverage', () => {
  it('runs every verify:remaining command once across the verification jobs', () => {
    // Each browser matrix job has its own pre-existing build, with its own environment.
    const actual = Object.entries(jobs).filter(([name]) => name !== 'e2e').flatMap(([, job]) => commands(job));
    for (const part of scripts['verify:remaining']!.split(' && ')) {
      if (part === 'pnpm test --silent=false') continue; // The sharded invocation is checked below.
      expect(actual.filter((command) => command === part), part).toEqual([part]);
    }
    expect(actual).not.toContain('pnpm verify:remaining');
  });

  it('covers every root test through exactly one shard', () => {
    const rootRuns = Object.values(jobs).flatMap(commands).filter((command) => /^pnpm test(?: |$)/.test(command));
    const [shard] = commands(jobs['unit']!).filter((command) => command.startsWith('pnpm test '));
    const count = Number(/^pnpm test --silent=false --shard="\$SHARD\/(\d+)"$/.exec(shard ?? '')?.[1]);
    const matrix = /^ {8}shard: \[([\d, ]+)\]$/m.exec(jobs['unit']!)?.[1]?.split(',').map(Number);
    expect(rootRuns).toEqual([shard]);
    expect(count).toBeGreaterThan(1);
    expect(matrix).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    expect(jobs['unit']).toContain('SHARD: ${{ matrix.shard }}');
  });

  it('lists browser groups only if the runner covers each CI script', () => {
    const groups = listGroups();
    expect(groups).not.toHaveLength(0);
    // the shape the e2e-groups job feeds the browser matrix
    for (const g of groups) {
      expect(typeof g.group).toBe('string');
      expect(g.minutes).toBeGreaterThan(0);
      expect(typeof g.build3d).toBe('boolean');
    }
    expect(new Set(groups.map((g) => g.group)).size).toBe(groups.length);
  });

  it('requires every other job from the required gate', () => {
    expect(jobs['verify']).toMatch(/^ {4}name: Check, test, build and play$/m);
    const needs = /^ {4}needs: \[([^\]]+)\]$/m.exec(jobs['verify']!)?.[1]?.split(',').map((name) => name.trim());
    expect(needs?.sort()).toEqual(Object.keys(jobs).filter((name) => name !== 'verify').sort());
  });
});
