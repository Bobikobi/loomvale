/** Which events take a runner in deploy.yml's `plan` job: its `if` may turn away only what the step's own script would answer with "No deploy". */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const plan = /^ {2}plan:\n([\s\S]+?)^ {2}deploy:$/m.exec(readFileSync(join(__dirname, '../../.github/workflows/deploy.yml'), 'utf8'))![1]!;
const condition = /^ {4}if: >-\n([\s\S]+?)^ {4}runs-on:/m.exec(plan)![1]!.replace(/\s+/g, ' ').trim();
const script = /^ {8}run: \|\n([\s\S]+)$/m.exec(plan)![1]!.replace(/^ {10}/gm, '');

const REPO = 'o/r';
interface Ev { event: 'workflow_run' | 'pull_request' | 'workflow_dispatch'; conclusion?: string; on?: string; branch?: string; from?: string; label?: string }

/** The `if`, read as the plain comparisons it is made of (GitHub's == over strings is JavaScript's here). */
function takesRunner(e: Ev): boolean {
  const github = {
    event_name: e.event,
    repository: REPO,
    event: { label: { name: e.label }, workflow_run: { conclusion: e.conclusion, head_repository: { full_name: e.from } } },
  };
  return new Function('github', `return ${condition};`)(github) as boolean;
}

const dir = mkdtempSync(join(tmpdir(), 'deploy-plan-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// GitHub answers yes to everything asked: the pull request is labelled, CI passed on the head
writeFileSync(join(dir, 'gh'), '#!/bin/sh\necho 1\n');
chmodSync(join(dir, 'gh'), 0o755);

/** The target the step's script picks, '' for none. */
function target(e: Ev): string {
  const out = join(dir, 'out');
  writeFileSync(out, '');
  const run = spawnSync('bash', ['-e', '-c', script], {
    encoding: 'utf8',
    env: {
      PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: out, SWITCH: '1', EVENT: e.event, REPO, RUN_CONCLUSION: e.conclusion ?? '', RUN_EVENT: e.on ?? '', RUN_BRANCH: e.branch ?? '',
      RUN_SHA: 'abc', RUN_REPO: e.from ?? '', LABEL: e.label ?? '', PR_NUMBER: '7', PR_SHA: 'abc', PR_REPO: e.from ?? '', ASKED: 'develop',
    },
  });
  expect(run.status, run.stderr).toBe(0);
  return /^target=(.*)$/m.exec(readFileSync(out, 'utf8'))?.[1] ?? '';
}

const events: Ev[] = [
  { event: 'workflow_dispatch' },
  ...['preview', 'land-ok', 'full-ci'].flatMap((label) => [REPO, 'fork/r'].map((from): Ev => ({ event: 'pull_request', label, from }))),
  ...['success', 'failure', 'cancelled', 'timed_out', 'skipped'].flatMap((conclusion) =>
    [REPO, 'fork/r'].flatMap((from) =>
      ([['push', 'main'], ['push', 'develop'], ['pull_request', 'feat/x']] as const).map(([on, branch]): Ev => ({ event: 'workflow_run', conclusion, from, on, branch })))),
];

describe("the deploy's plan job", () => {
  it('takes a runner for every event that would deploy', () => {
    const deploys = events.filter((e) => target(e) !== '');
    expect(deploys.map((e) => target(e)).sort()).toEqual(['develop', 'develop', 'preview', 'preview', 'production']);
    expect(deploys.filter((e) => !takesRunner(e))).toEqual([]);
  });

  it('takes none for a CI run that did not pass, a fork, or another label', () => {
    expect(takesRunner({ event: 'workflow_run', conclusion: 'cancelled', from: REPO, on: 'pull_request' })).toBe(false);
    expect(takesRunner({ event: 'workflow_run', conclusion: 'failure', from: REPO, on: 'push', branch: 'develop' })).toBe(false);
    expect(takesRunner({ event: 'workflow_run', conclusion: 'success', from: 'fork/r', on: 'pull_request' })).toBe(false);
    expect(takesRunner({ event: 'pull_request', label: 'land-ok', from: REPO })).toBe(false);
  });
});
