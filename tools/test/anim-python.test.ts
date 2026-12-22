import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load';

const havePython = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('anim-python: python3 with numpy and Pillow is missing, so the animation tool tests are SKIPPED');

for (const folder of ['prod', 'routes']) {
  test.skipIf(!havePython)(`the animation ${folder} Python tests pass`, { timeout: 300_000 }, () => {
    const dir = join(REPO_ROOT, 'tools', 'anim', folder);
    const result = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', dir, '-p', 'test_*.py'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 290_000,
    });
    const output = result.stderr + result.stdout;
    expect(result.status, output || result.error?.message).toBe(0);
    expect(output).toMatch(/Ran [1-9]\d* tests?/);
    if (output.includes('skipped=')) console.warn(`anim-python (${folder}):\n${result.stderr}`);
  });
}
