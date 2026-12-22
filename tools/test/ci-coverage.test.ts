import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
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
    const needs = /^ {4}needs: \[([^\]]+)\]$/m.exec(jobs['verify']!)?.[1]?.split(',').map((name) => name.trim());
    expect(needs?.sort()).toEqual(Object.keys(jobs).filter((name) => name !== 'verify').sort());
  });

  describe('a draft runs without the browser tests', () => {
    const REQUIRED = 'Check, test, build and play';
    const name = /^ {4}name: \$\{\{ (.+) && '([^']+)' \|\| '([^']+)' \}\}$/m.exec(jobs['verify']!)!;
    const light = /^ {6}light: \$\{\{ (.+) \}\}$/m.exec(jobs['e2e-groups']!)?.[1];

    it("never reports a draft's light run under the required check's name", () => {
      expect(name[3]).toBe(REQUIRED);
      expect(name[2]).not.toBe(REQUIRED);
      // what skips the groups and what renames the gate are one condition: a light run cannot carry the required name
      expect(light).toBe('steps.draft.outputs.light');
      expect(name[1]).toBe("needs.e2e-groups.outputs.light == 'true'");
      expect(jobs['e2e']).toContain("needs.e2e-groups.outputs.light != 'true'");
      // the required name belongs to one job of one workflow file (a second one would answer for it)
      const others = readdirSync(join(ROOT, '.github/workflows')).filter((f) => f !== 'ci.yml')
        .filter((f) => new RegExp(`^ +name: .*${REQUIRED}`, 'm').test(readFileSync(join(ROOT, '.github/workflows', f), 'utf8')));
      expect(others).toEqual([]);
    });

    it('asks what the pull request is now: a draft lifted since the event was sent gets the full run', () => {
      const step = jobs['e2e-groups']!.slice(jobs['e2e-groups']!.indexOf('- id: draft'));
      expect(/^ {10}DRAFT: \$\{\{ (.+) \}\}$/m.exec(step)?.[1]).toBe("github.event_name == 'pull_request' && github.event.pull_request.draft && !contains(github.event.pull_request.labels.*.name, 'full-ci')");
      const script = /^ {8}run: \|\n((?: {10}.*\n)+)/m.exec(step)![1]!;
      const dir = mkdtempSync(join(tmpdir(), 'ci-draft-'));
      onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
      const light = (event: string, now: string): string => {
        writeFileSync(join(dir, 'gh'), `#!/bin/sh\n${now}\n`);
        chmodSync(join(dir, 'gh'), 0o755);
        const run = spawnSync('bash', ['-eo', 'pipefail', '-c', script], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, DRAFT: event, PR: '7', GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: join(dir, 'out') } });
        expect(run.status, run.stderr).toBe(0);
        return run.stdout.trim();
      };
      expect(light('true', 'echo true')).toBe('light=true');
      expect(light('true', 'echo false')).toBe('light=false');
      // no answer leaves the event's word, and a run that is no draft's never asks
      expect(light('true', 'exit 1')).toBe('light=true');
      expect(light('false', 'echo true')).toBe('light=false');
    });

    it('starts the full run when the draft is lifted, and not on every label', () => {
      expect(/^ {4}types: \[(.+)\]$/m.exec(workflow)?.[1]).toBe('opened, synchronize, reopened, ready_for_review');
    });

    it('accepts exactly the skip each kind of run must have', () => {
      const filter = /jq -e '\n([\s\S]+?)\n {10}'/.exec(jobs['verify']!)![1]!;
      const gate = (docs: string, lightRun: string, e2e: string, unit = 'success'): boolean =>
        spawnSync('jq', ['-e', filter], {
          input: JSON.stringify({ 'e2e-groups': { result: 'success', outputs: { docs_only: docs, light: lightRun } }, unit: { result: unit, outputs: {} }, e2e: { result: e2e, outputs: {} } }),
        }).status === 0;
      expect(gate('false', 'false', 'success')).toBe(true);
      expect(gate('false', 'false', 'skipped')).toBe(false);
      expect(gate('false', 'true', 'skipped')).toBe(true);
      expect(gate('true', 'false', 'skipped')).toBe(true);
      expect(gate('true', 'true', 'skipped')).toBe(true);
      expect(gate('false', 'true', 'failure')).toBe(false);
      expect(gate('false', 'true', 'skipped', 'failure')).toBe(false);
      // an answer that is missing is no answer
      expect(gate('', 'false', 'skipped')).toBe(false);
      expect(gate('false', '', 'skipped')).toBe(false);
    });
  });
});
