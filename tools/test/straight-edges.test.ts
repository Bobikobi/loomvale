import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

// No built piece of a painted land keeps ground at a straight cut, on any of its four sides (tools/art/straight_edges.py): the owner's order of 13.12 for a systematic check, so a
// re-cut or a new land cannot bring the residue back. The tool's unit tests run here (with house 403 as it was cut before #1357 and the lake hut before #1804, refused), and the check
// runs on the valley the build fetched.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const valley = join(root, 'game', 'public', 'painted', 'valley-v1');
const tool = join(root, 'tools', 'art', 'straight_edges.py');

const havePython = spawnSync('python3', ['-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;
if (!havePython) console.warn('straight-edges: python3 with numpy and Pillow is missing here, so the checks are SKIPPED');
// CI bundles before it tests, so the valley is there: a missing one fails the check there instead of skipping it
const haveValley = existsSync(join(valley, 'tiles', 'objects-0-0.webp'));
if (!haveValley) console.warn('straight-edges: the painted valley is not fetched here (pnpm bundle), so the check of the real valley is SKIPPED');

describe('straight cuts at the sides of built pieces', () => {
  test.skipIf(!havePython)('the tool refuses a cut and house 403 as it was before the mend (python unit tests)', { timeout: 300_000 }, () => {
    const r = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', join(root, 'tools', 'art'), '-p', 'test_straight_*.py'], { encoding: 'utf8', cwd: root });
    expect(r.stderr + r.stdout).toMatch(/OK/);
    expect(r.status).toBe(0);
  });

  test.skipIf(!havePython || (!haveValley && !process.env.CI))("the valley's built pieces have none but the manager's calls", { timeout: 300_000 }, () => {
    const r = spawnSync('python3', [tool, '--scene', valley, '--pieces', join(root, 'game', 'painted', 'valley-v1.pieces.json'), '--check'], { encoding: 'utf8', cwd: root });
    expect(r.stdout + r.stderr).toContain('0 straight cut(s) over ground');
    expect(r.stdout + r.stderr).toContain('0 unused exception(s)');
    expect(r.status).toBe(0);
  });
});
