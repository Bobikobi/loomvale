/** The run's own temp folder (tools/test/setup/run-tmp.ts): what a test leaves behind goes with the run, and a killed run's folder goes with the next. */
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { NAMESPACE, openRunTmp, sweepDeadRuns } from './setup/run-tmp';

const base = mkdtempSync(join(tmpdir(), 'run-tmp-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('the temp folder of a test run', () => {
  test('this very run works in one, and so does what it starts', () => {
    expect(basename(tmpdir())).toMatch(/^loomvale-run-\d+-\d+-/);
    const child = spawnSync(process.execPath, ['-p', 'require("node:os").tmpdir()'], { encoding: 'utf8' });
    expect(child.stdout.trim()).toBe(tmpdir());
  });

  test('closing it removes all that was left in it, puts TMPDIR back and keeps the tsx cache', () => {
    const was = process.env.TMPDIR;
    const { dir, close } = openRunTmp(base);
    try {
      expect(tmpdir()).toBe(dir);
      writeFileSync(join(mkdtempSync(join(tmpdir(), 'left-')), 'x'), 'x');
      const cache = readdirSync(dir).find((f) => f.startsWith('tsx-'))!;
      expect(lstatSync(join(dir, cache)).isSymbolicLink()).toBe(true);
      writeFileSync(join(dir, cache, 'kept'), 'x');
      close();
      expect(existsSync(dir)).toBe(false);
      expect(existsSync(join(base, cache, 'kept'))).toBe(true);
    } finally { close(); }
    expect(process.env.TMPDIR).toBe(was);
  });

  test("a dead run's folder is swept; a living run's, a sandbox's of today and anybody else's stay", () => {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    const names = [`loomvale-run-${NAMESPACE}-${dead}-a`, `loomvale-run-1-${dead}-old`, `loomvale-run-${NAMESPACE}-${process.pid}-b`, `loomvale-run-1-${dead}-new`, 'ink-c'];
    for (const n of names) mkdirSync(join(base, n));
    const longAgo = Date.now() / 1000 - 2 * 86_400;
    utimesSync(join(base, names[1]!), longAgo, longAgo);
    expect(sweepDeadRuns(base).sort()).toEqual([names[0], names[1]].sort());
    expect(names.map((n) => existsSync(join(base, n)))).toEqual([false, false, true, true, true]);
  });
});
