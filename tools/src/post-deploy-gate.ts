/**
 * The painted gate after a production deploy (public #1048, #1013 PR 5): .github/workflows/post-deploy-gate.yml runs these two steps.
 *
 *   tsx tools/src/post-deploy-gate.ts plan JOBS.json     the deployed commit when the Deploy run deployed production, else nothing
 *   tsx tools/src/post-deploy-gate.ts run TARGET OUT     `pnpm painted:gate TARGET --out OUT`, then its numbers as a table in the run summary
 *
 * `plan` reads the Deploy run's jobs (`gh api repos/R/actions/runs/ID/jobs`): deploy.yml names its job "Deploy <target> (<sha>)", so a
 * production deploy that went through is the job named "Deploy production (<40 hex>)" with the conclusion success. A skipped deploy, a develop
 * or preview one, and a failed one give no answer, and the workflow ends green there with nothing to check. When NO job is named that way (deploy.yml
 * changed), `plan` exits 3 and the run is red: a trigger that went quiet is the failure this exists to end. The check runs on that rule,
 * not on the Deploy run's own conclusion, because a Deploy run that planned no deploy is green too.
 *
 * `run` exits with the gate's own code: 0 every still passed, 1 a still failed (the page the players get is wrong), 2 the run itself broke
 * or ran out of time (a slow runner, a page that never settled). Both 1 and 2 are red, and the summary says which, so "could not run"
 * never reads as a pass. The numbers go to $GITHUB_STEP_SUMMARY (stdout when it is not set).
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GateRow } from './painted-gate';

export type Job = { name?: string; conclusion?: string | null };

/** True when some job is named the way deploy.yml names its deploy job, a skipped one ("Deploy  ()") included: the rename this reads is in place. */
export function namesDeployJob(jobs: Job[]): boolean {
  return jobs.some((j) => /^Deploy .*\(.*\)$/.test(j.name ?? ''));
}

/** The deployed commit when these jobs hold a successful production deploy; '' otherwise. */
export function productionSha(jobs: Job[]): string {
  for (const j of jobs) {
    const m = /^Deploy production \(([0-9a-f]{40})\)$/.exec(j.name ?? '');
    if (m && j.conclusion === 'success') return m[1]!;
  }
  return '';
}

/** `minLead` is the old file's one bar (before 14.12.2026: a lead of 0.15 on every still); the new file carries the two bars and the mean it measured */
export type GateFile = { target: string; renderer: string; minMatch: number; minLead?: number; minLeadEach?: number; minLeadMean?: number; meanLead?: number; rows: GateRow[]; pageErrors?: string[]; pass: boolean };

/** The run summary: a verdict line, then one table row per still. `code` is the gate's exit code, `gate` its gate.json when it wrote one. */
export function summarize(code: number, gate: GateFile | null, target: string, sha = ''): string {
  const at = sha ? ` at ${sha.slice(0, 9)}` : '';
  const head =
    code === 0
      ? `## Painted gate: PASS${at}\nThe valley players get at ${target} matches the painted ground in every still.`
      : code === 1
        ? `## Painted gate: FAIL${at}\n**The valley players get at ${target} is not the valley that was shipped.** A still must match the painted ground at ${gate?.minMatch ?? '?'} or more and lead the turned-over one, and the stills together by ${gate?.minLeadMean ?? gate?.minLead ?? '?'} or more (the mean lead was ${gate?.meanLead?.toFixed(2) ?? '?'}).`
        : `## Painted gate: COULD NOT RUN (this is not a pass)${at}\nThe gate broke or ran out of time before it could judge ${target}: nobody has checked this deploy. Read the log, and run \`pnpm painted:gate ${target}\` by hand.`;
  if (!gate) return `${head}\n`;
  const lines = [head, '', `Renderer: ${gate.renderer}`, '', '| still | units | as painted | turned over | verdict |', '|---|---|---|---|---|'];
  for (const r of gate.rows) lines.push(`| ${r.still} | ${r.units.join(' ')} | ${r.painted.toFixed(2)} | ${r.turned.toFixed(2)} | ${r.pass ? 'pass' : '**FAIL**'} |`);
  if (gate.pageErrors?.length) lines.push('', `Page errors (first ${gate.pageErrors.length}):`, ...gate.pageErrors.map((e) => `- ${e}`));
  return `${lines.join('\n')}\n`;
}

function emit(text: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${text}\n`);
  else console.log(text);
}

function main(argv: string[]): number {
  const [cmd, a, b] = argv;
  if (cmd === 'plan' && a) {
    const parsed = JSON.parse(readFileSync(a, 'utf8')) as { jobs?: Job[] } | Job[];
    const jobs = Array.isArray(parsed) ? parsed : (parsed.jobs ?? []);
    if (!namesDeployJob(jobs)) {
      console.error('::error::no job of the Deploy run is named "Deploy <target> (<sha>)": deploy.yml was renamed or changed, and this check can no longer tell a production deploy; fix tools/src/post-deploy-gate.ts');
      return 3;
    }
    console.log(productionSha(jobs));
    return 0;
  }
  if (cmd === 'run' && a && b) {
    // a time limit under the job's 30 minutes, so a runner that is too slow ends here as "could not run" with its summary written, not as a killed job with none
    const run = spawnSync('pnpm', ['painted:gate', a, '--out', b], { stdio: 'inherit', timeout: 26 * 60_000, killSignal: 'SIGKILL' });
    // a gate killed by a signal or never started has no code: that is "could not run", never a pass
    const code = run.status === 0 || run.status === 1 ? run.status : 2;
    const file = join(b, 'gate.json');
    // a gate.json left by an earlier run in the same folder must not stand for this one: only a finished run (0 or 1) wrote it
    const gate = code !== 2 && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as GateFile) : null;
    const text = summarize(code, gate, a, process.env.DEPLOYED_SHA ?? '');
    emit(text);
    return code;
  }
  console.error('usage: post-deploy-gate.ts plan JOBS.json | run TARGET OUT');
  return 2;
}

if (process.argv[1]?.endsWith('post-deploy-gate.ts')) process.exit(main(process.argv.slice(2)));
