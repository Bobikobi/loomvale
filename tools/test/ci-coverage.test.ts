import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

  describe('a push to develop is not run again when a pull request proved its tree', () => {
    const FULL = "${{ !cancelled() && needs.proven.outputs.pr == '' }}";
    const condition = (job: string): string | undefined => /^ {4}if: (.+)$/m.exec(jobs[job]!)?.[1];

    it('asks on a push to develop alone: main and pull requests never skip', () => {
      expect(condition('proven')).toBe("github.event_name == 'push' && github.ref == 'refs/heads/develop'");
      // the token stays the workflow's own: read of the contents, nothing asked for beside it
      expect(/^permissions:\n((?: {2}.+\n)+)/m.exec(workflow)?.[1]).toBe('  contents: read\n');
      expect(workflow.match(/^ *permissions:/gm)).toHaveLength(1);
    });

    it('skips every other job on its word, and runs them all when it gave none', () => {
      for (const job of ['checks', 'bundle', 'database', 'e2e-groups']) {
        expect(jobs[job], job).toMatch(/^ {4}needs: proven$/m);
        expect(condition(job), job).toBe(FULL);
      }
      // the skipped `proven` of a pull request must not skip what stands behind these: each says its own condition
      for (const job of ['unit', 'build']) expect(condition(job), job).toBe("${{ !cancelled() && needs.bundle.result == 'success' }}");
      expect(condition('e2e')).toContain("!cancelled() && needs.e2e-groups.result == 'success' && ");
    });

    // the step itself, with GitHub's answers read from files and the trees taken from a real repository
    const SCRIPT = /^ {8}run: \|\n((?: {10}.*\n)+)/m.exec(jobs['proven']!)![1]!;
    function world() {
      const dir = mkdtempSync(join(tmpdir(), 'ci-proven-'));
      onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
      const repo = join(dir, 'repo');
      mkdirSync(repo);
      const git = (...args: string[]): string => {
        const run = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' });
        expect(run.status, run.stderr).toBe(0);
        return run.stdout.trim();
      };
      const commit = (text: string): string => {
        writeFileSync(join(repo, 'a.txt'), text);
        git('add', 'a.txt');
        git('commit', '--quiet', '--no-verify', '--allow-empty', '-m', text);
        return git('rev-parse', 'HEAD');
      };
      git('init', '--quiet');
      const before = commit('before');
      const head = commit('the batch');
      const same = commit('the batch');
      const oneByte = commit('the batcH');
      writeFileSync(join(dir, 'gh'), `#!/bin/bash
f="${dir}/answers/$(sed 's/[^A-Za-z0-9]/_/g' <<<"$2")"
[ -f "$f" ] || { echo '{"message":"Not Found","status":"404"}'; exit 1; }
jq -r "$4" "$f"
`);
      writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n');
      for (const f of ['gh', 'sleep']) chmodSync(join(dir, f), 0o755);
      return { dir, before, head, same, oneByte, tree: (sha: string) => git('rev-parse', `${sha}^{tree}`) };
    }
    type World = ReturnType<typeof world>;
    const CHECK = 'check-runs?check_name=Check,%20test,%20build%20and%20play&per_page=100';
    const run = (at: string, conclusion: string | null, slug = 'github-actions') => ({ started_at: at, conclusion, app: { slug } });
    function answers(w: World, landed: string): Record<string, unknown> {
      return {
        [`commits/${landed}/pulls`]: [
          { number: 9, merged_at: null, merge_commit_sha: 'f'.repeat(40), base: { ref: 'develop' }, head: { sha: w.before } },
          { number: 7, merged_at: '2026-12-24T14:19:17Z', merge_commit_sha: landed, base: { ref: 'develop' }, head: { sha: w.head } },
        ],
        [`git/commits/${landed}`]: { tree: { sha: w.tree(landed) } },
        [`git/commits/${w.head}`]: { tree: { sha: w.tree(w.head) } },
        [`compare/${w.before}...${w.head}`]: { behind_by: 0 },
        [`commits/${w.head}/${CHECK}`]: { check_runs: [run('2026-12-24T14:17:00Z', 'success')] },
      };
    }
    function ask(w: World, landed: string, given: Record<string, unknown>): { pr: string; said: string } {
      rmSync(join(w.dir, 'answers'), { recursive: true, force: true });
      mkdirSync(join(w.dir, 'answers'));
      for (const [path, answer] of Object.entries(given)) {
        writeFileSync(join(w.dir, 'answers', `repos/o/r/${path}`.replace(/[^A-Za-z0-9]/g, '_')), JSON.stringify(answer));
      }
      const [out, summary] = [join(w.dir, 'out'), join(w.dir, 'summary')];
      for (const f of [out, summary]) writeFileSync(f, '');
      const done = spawnSync('bash', ['-eo', 'pipefail', '-c', SCRIPT], {
        encoding: 'utf8',
        env: { PATH: `${w.dir}:${process.env.PATH}`, SHA: landed, BEFORE: w.before, GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary },
      });
      expect(done.status, done.stderr).toBe(0);
      return { pr: readFileSync(out, 'utf8').trim(), said: readFileSync(summary, 'utf8').trim() };
    }

    it('names the pull request when the trees are equal and its required check is green', () => {
      const w = world();
      const { pr, said } = ask(w, w.same, answers(w, w.same));
      expect(pr).toBe('pr=7');
      expect(said).toContain('Proved by #7');
    });

    it('runs everything when the landed tree differs by one byte', () => {
      const w = world();
      const { pr, said } = ask(w, w.oneByte, answers(w, w.oneByte));
      expect(pr).toBe('');
      expect(said).toMatch(/^Full run: the tree of /);
    });

    it('runs everything on any other answer, and on each one that is missing', () => {
      const w = world();
      const good = answers(w, w.same);
      for (const path of Object.keys(good)) {
        const { [path]: _, ...rest } = good;
        expect(ask(w, w.same, rest), path).toMatchObject({ pr: '', said: expect.stringMatching(/^Full run: /) });
        expect(ask(w, w.same, { ...good, [path]: {} }), `${path} empty`).toMatchObject({ pr: '' });
      }
      const checks = (...runs: unknown[]) => ask(w, w.same, { ...good, [`commits/${w.head}/${CHECK}`]: { check_runs: runs } }).pr;
      expect(checks()).toBe('');
      expect(checks(run('2026-12-24T14:17:00Z', 'failure'))).toBe('');
      expect(checks(run('2026-12-24T14:17:00Z', 'cancelled'))).toBe('');
      // the newest run speaks, one still running included; a check of the same name from another app never does
      expect(checks(run('2026-12-24T14:30:00Z', null), run('2026-12-24T14:17:00Z', 'success'))).toBe('');
      expect(checks(run('2026-12-24T14:17:00Z', 'success'), run('2026-12-24T14:01:00Z', 'failure'))).toBe('pr=7');
      expect(checks(run('2026-12-24T14:17:00Z', 'success', 'another-app'))).toBe('');
      // the head lacks a commit of develop: its run may have played another tree
      expect(ask(w, w.same, { ...good, [`compare/${w.before}...${w.head}`]: { behind_by: 1 } }).pr).toBe('');
    });

    it('is accepted by the gate only when it answered and every other job was skipped', () => {
      const filter = /jq -e '\n([\s\S]+?)\n {10}'/.exec(jobs['verify']!)![1]!;
      const gate = (pr: string | undefined, asked: string, others: string, unit = others, e2e = others): boolean =>
        spawnSync('jq', ['-e', filter], {
          input: JSON.stringify({
            proven: { result: asked, outputs: pr === undefined ? {} : { pr } },
            'e2e-groups': { result: others, outputs: others === 'success' ? { docs_only: 'false', light: 'false' } : {} },
            unit: { result: unit, outputs: {} },
            e2e: { result: e2e, outputs: {} },
          }),
        }).status === 0;
      expect(gate('7', 'success', 'skipped')).toBe(true);
      expect(gate('7', 'success', 'skipped', 'failure')).toBe(false);
      expect(gate('7', 'success', 'skipped', 'cancelled')).toBe(false);
      expect(gate('7', 'failure', 'skipped')).toBe(false);
      expect(gate('no number', 'success', 'skipped')).toBe(false);
      // it named nobody, or never ran (a pull request, main), or its runner was lost: the full run decides alone
      for (const asked of ['success', 'skipped', 'failure', 'cancelled']) {
        for (const pr of ['', undefined]) {
          expect(gate(pr, asked, 'success')).toBe(true);
          expect(gate(pr, asked, 'skipped')).toBe(false);
          expect(gate(pr, asked, 'success', 'skipped')).toBe(false);
          expect(gate(pr, asked, 'success', 'success', 'skipped')).toBe(false);
        }
      }
    });
  });
});
