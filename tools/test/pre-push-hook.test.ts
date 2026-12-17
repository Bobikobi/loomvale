/**
 * The shared pre-push hook keeps land-making code off the public repo. The hook lives in the main checkout's
 * `.git/hooks` and is not tracked, so this test runs the live copy (or the file in PRE_PUSH_HOOK) in a throwaway
 * repo: a push of a commit that touches `tools/src/gen/` is refused for every URL the public game goes by
 * (`Bobikobi/GAME`, `Bobikobi/loomvale`, `CeosIsrael/GAME`, each with and without `.git`) and passes for the private
 * remote. Where no hook is installed (CI) the cases are skipped. Red before the mend (15.12): `Bobikobi/loomvale`
 * and `CeosIsrael/GAME` were let through.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';


const HERE = dirname(fileURLToPath(import.meta.url));

function liveHook(): string {
  if (process.env.PRE_PUSH_HOOK) return process.env.PRE_PUSH_HOOK;
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: HERE, encoding: 'utf8' }).trim();
    return join(common, 'hooks', 'pre-push');
  } catch {
    return '';
  }
}

const hook = liveHook();
const zero = '0'.repeat(40);
let dir = '';
let sha = '';

const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();

beforeAll(() => {
  if (!hook || !existsSync(hook)) return;
  dir = mkdtempSync(join(tmpdir(), 'prepush-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(dir, 'a.txt'), 'a');
  git('add', 'a.txt');
  git('commit', '-q', '-m', 'base');
  git('update-ref', 'refs/remotes/origin/develop', git('rev-parse', 'HEAD'));
  mkdirSync(join(dir, 'tools/src/gen'), { recursive: true });
  writeFileSync(join(dir, 'tools/src/gen/x.ts'), 'export {};');
  git('add', 'tools/src/gen/x.ts');
  git('commit', '-q', '-m', 'land code');
  sha = git('rev-parse', 'HEAD');
});
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function push(url: string) {
  return spawnSync('bash', [hook, 'origin', url], { cwd: dir, input: `refs/heads/x ${sha} refs/heads/x ${zero}\n`, encoding: 'utf8' });
}

const runs = hook && existsSync(hook) ? it : it.skip;
const publicUrls = [
  'https://github.com/Bobikobi/GAME.git',
  'git@github.com:Bobikobi/GAME',
  'https://github.com/Bobikobi/loomvale.git',
  'git@github.com:Bobikobi/loomvale',
  'https://github.com/CeosIsrael/GAME.git',
  'https://github.com/CeosIsrael/GAME',
];

describe('pre-push hook, land-making code on a public remote', () => {
  for (const url of publicUrls) {
    runs(`refuses tools/src/gen to ${url}`, () => {
      const r = push(url);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('land-making code');
    });
  }
  runs('lets the private remote through', () => {
    expect(push('https://github.com/Bobikobi/GAME-worldgen.git').status).toBe(0);
  });
});
